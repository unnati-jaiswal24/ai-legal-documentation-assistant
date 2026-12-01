import {endCollaborationsForUser} from './collaborationService.js';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { serializable, transitionDraft } from './draftStateService.js';

const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
const profileSchema = z.object({ university: z.string().trim().max(200).nullable().optional(), degree: z.string().trim().max(150).nullable().optional(), academicYear: z.number().int().min(1).max(6).nullable().optional(), expertise: z.array(z.string().trim().min(1).max(100)).max(30).default([]) }).strict();
const roleChangeSchema = z.object({ role: z.enum(['CLIENT', 'ADMIN', 'EXPERT']), confirmEmail: z.string().trim().email(), profile: profileSchema.optional() }).strict();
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

export async function changeUserRole(actorId, targetId, body, { db = prisma } = {}) {
  const input = parse(roleChangeSchema, body);
  return serializable(db, async tx => {
    await participants(tx, actorId, targetId, input.confirmEmail);
    const existing = await tx.userRole.findFirst({ where: { userId: targetId }, include: { role: true } });
    if (existing?.role.roleName === input.role) fail('This user already has that role.');
    if (actorId === targetId) fail('You cannot change your own signed-in administrator role.');
    if (input.role !== 'EXPERT' && input.profile) fail('Profile fields apply only to experts.', 400);
    const [reviews, connections] = await Promise.all([
      tx.reviewRequest.count({where:{status:{in:['pending','accepted']},OR:[{clientId:targetId},{student:{userId:targetId}}]}}),
      tx.documentCollaboration.count({where:{status:{in:['PENDING','ACTIVE','PAUSED']},OR:[{clientId:targetId},{expert:{userId:targetId}}]}}),
    ]);
    if (reviews || connections) fail('Complete or close active reviews and expert connections before changing this user\'s role.');
    if (input.role === 'EXPERT') {
      const profile = await tx.studentProfile.findUnique({ where: { userId: targetId } });
      const details = input.profile || { university: profile?.university || null, degree: profile?.degree || null, academicYear: profile?.academicYear || null, expertise: profile?.expertise || [] };
      await tx.expert.upsert({where:{userId:targetId},create:{userId:targetId,verificationStatus:'VERIFIED'},update:{verificationStatus:'VERIFIED',isAvailable:true}});
      await tx.studentProfile.upsert({ where: { userId: targetId }, create: { ...details, userId: targetId, verificationStatus: 'VERIFIED', rating: null }, update: { ...details, verificationStatus: 'VERIFIED' } });
    }
    const role = await tx.role.upsert({ where: { roleName: input.role }, update: {}, create: { roleName: input.role } });
    if (existing?.role.roleName === 'EXPERT') await tx.expert.updateMany({where:{userId:targetId},data:{isAvailable:false}});
    await tx.userRole.deleteMany({ where: { userId: targetId } });
    await tx.userRole.create({ data: { userId: targetId, roleId: role.roleId } });
    // Replace access atomically and revoke every session for the former role.
    await tx.user.update({ where: { userId: targetId }, data: { sessionVersion: { increment: 1 } } });
    await tx.auditLog.create({ data: { userId: actorId, action: `USER_ROLE_CHANGED_${input.role}`, entityType: 'User', entityId: targetId } });
    return { id: targetId, role: input.role };
  });
}

export async function deleteUserAccount(actorId, targetId, body, { db = prisma } = {}) {
  const input = parse(deletionSchema, body);
  if (actorId === targetId) fail('You cannot delete your own signed-in administrator account.');
  return serializable(db, async tx => {
    await participants(tx, actorId, targetId, input.confirmEmail);
    await endCollaborationsForUser(tx,targetId,{actorId,reason:'ACCOUNT_DELETED',clientDeleted:true});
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
