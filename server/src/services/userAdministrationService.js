import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { serializable, transitionDraft } from './draftStateService.js';

const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
const profileSchema = z.object({ university: z.string().trim().min(1).max(200), degree: z.string().trim().min(1).max(150), academicYear: z.number().int().min(1).max(6), expertise: z.array(z.string().trim().min(1).max(100)).max(30).default([]) }).strict();
const promotionSchema = z.object({ role: z.enum(['ADMIN', 'LAW_STUDENT']), confirmEmail: z.string().trim().email(), profile: profileSchema.optional() }).strict();
const deletionSchema = z.object({ confirmEmail: z.string().trim().email() }).strict();
function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) fail(result.error.issues[0].message, 400);
  return result.data;
}
async function participants(tx, actorId, targetId, confirmEmail) {
  // Recheck the acting admin inside the transaction, including concurrent deletion.
  const actor = await tx.user.findFirst({ where: { userId: actorId, deletedAt: null, userRoles: { some: { role: { roleName: 'ADMIN' } } } } });
  if (!actor) fail('Administrator access is required.', 403);
  const target = await tx.user.findFirst({ where: { userId: targetId, deletedAt: null } });
  if (!target) fail('User not found.', 404);
  if (target.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) fail('The confirmation email does not match this account.', 400);
  return target;
}

export async function promoteUser(actorId, targetId, body, { db = prisma } = {}) {
  const input = parse(promotionSchema, body);
  return serializable(db, async tx => {
    await participants(tx, actorId, targetId, input.confirmEmail);
    const existing = await tx.userRole.findFirst({ where: { userId: targetId, role: { roleName: input.role } } });
    if (existing) fail('This user already has that role.');
    if (input.role === 'ADMIN' && input.profile) fail('Academic profile fields apply only to law students.', 400);
    if (input.role === 'LAW_STUDENT') {
      const profile = await tx.studentProfile.findUnique({ where: { userId: targetId } });
      if (!profile && !input.profile) fail('Provide the university, degree and academic year for this reviewer.', 400);
      const details = input.profile || { university: profile.university, degree: profile.degree, academicYear: profile.academicYear, expertise: profile.expertise };
      await tx.studentProfile.upsert({ where: { userId: targetId }, create: { ...details, userId: targetId, verificationStatus: 'VERIFIED', rating: null }, update: { ...details, verificationStatus: 'VERIFIED' } });
    }
    const role = await tx.role.upsert({ where: { roleName: input.role }, update: {}, create: { roleName: input.role } });
    await tx.userRole.create({ data: { userId: targetId, roleId: role.roleId } });
    // Reauthentication makes the newly granted workspace visible on the next login.
    await tx.user.update({ where: { userId: targetId }, data: { sessionVersion: { increment: 1 } } });
    await tx.auditLog.create({ data: { userId: actorId, action: `USER_PROMOTED_${input.role}`, entityType: 'User', entityId: targetId } });
    return { id: targetId, role: input.role };
  });
}

export async function deleteUserAccount(actorId, targetId, body, { db = prisma } = {}) {
  const input = parse(deletionSchema, body);
  if (actorId === targetId) fail('You cannot delete your own signed-in administrator account.');
  return serializable(db, async tx => {
    await participants(tx, actorId, targetId, input.confirmEmail);
    const active = await tx.reviewRequest.findMany({ where: { status: { in: ['pending', 'accepted'] }, OR: [{ clientId: targetId }, { student: { userId: targetId } }] } });
    for (const review of active) {
      if (review.draftId) {
        const draft = await tx.draft.findUnique({ where: { draftId: review.draftId } });
        if (draft && ['REVIEW_PENDING', 'UNDER_REVIEW'].includes(draft.status)) await transitionDraft(tx, draft, 'GENERATED');
      }
      await tx.reviewRequest.update({ where: { requestId: review.requestId }, data: { status: 'cancelled' } });
      const recipient = review.clientId === targetId ? (review.studentId ? (await tx.studentProfile.findUnique({ where: { studentId: review.studentId } }))?.userId : null) : review.clientId;
      if (recipient && recipient !== targetId) await tx.notification.create({ data: { userId: recipient, title: 'Review cancelled', message: 'An administrator deleted an account involved in this review. The saved document is preserved and its owner can request a new review.' } });
    }
    await tx.studentProfile.updateMany({ where: { userId: targetId }, data: { verificationStatus: 'REVOKED', university: '', degree: '', academicYear: 0, expertise: [], rating: null } });
    await tx.expert.updateMany({ where: { userId: targetId }, data: { verificationStatus: 'REVOKED', isAvailable: false, barCouncilId: `deleted:${targetId}` } });
    await tx.passwordResetToken.deleteMany({ where: { userId: targetId } });
    await tx.notification.deleteMany({ where: { userId: targetId } });
    await tx.userRole.deleteMany({ where: { userId: targetId } });
    await tx.user.update({ where: { userId: targetId }, data: { deletedAt: new Date(), fullName: 'Deleted user', email: `deleted-${targetId}@accounts.invalid`, passwordHash: 'DELETED', sessionVersion: { increment: 1 } } });
    await tx.auditLog.create({ data: { userId: actorId, action: 'USER_ACCOUNT_DELETED', entityType: 'User', entityId: targetId } });
    return { id: targetId, deleted: true, retainedHistory: true };
  });
}
