import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { serializable } from './draftStateService.js';

const fail = (message, status) => { throw Object.assign(new Error(message), { status }); };
const selection = { theme: true, reduceMotion: true, showNotificationBadge: true };
const preferencesSchema = z.object({ theme: z.enum(['light', 'dark', 'system']).optional(), reduceMotion: z.boolean().optional(), showNotificationBadge: z.boolean().optional() }).strict().refine(value => Object.keys(value).length > 0, 'Choose a setting to update.');
const passwordSchema = z.object({ currentPassword: z.string().min(1).refine(value => Buffer.byteLength(value, 'utf8') <= 72), newPassword: z.string().min(12, 'Use at least 12 characters for your new password.').refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes.') }).strict();
function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) fail(result.error.issues[0].message, 400);
  return result.data;
}
export async function getAccountSettings(userId, { db = prisma } = {}) {
  const settings = await db.user.findFirst({ where: { userId, deletedAt: null }, select: selection });
  if (!settings) fail('Account not found.', 404);
  return settings;
}
export async function updateAccountSettings(userId, body, { db = prisma } = {}) {
  const data = parse(preferencesSchema, body);
  return serializable(db, async tx => {
    const user = await tx.user.findFirst({ where: { userId, deletedAt: null }, select: { userId: true } });
    if (!user) fail('Account not found.', 404);
    const settings = await tx.user.update({ where: { userId }, data, select: selection });
    await tx.auditLog.create({ data: { userId, action: 'ACCOUNT_SETTINGS_UPDATED', entityType: 'User', entityId: userId } });
    return settings;
  });
}
export async function changeAccountPassword(userId, body, { db = prisma } = {}) {
  const input = parse(passwordSchema, body);
  const candidate = await db.user.findFirst({ where: { userId, deletedAt: null } });
  if (!candidate || !await bcrypt.compare(input.currentPassword, candidate.passwordHash)) fail('Current password is incorrect.', 400);
  if (input.currentPassword === input.newPassword) fail('Choose a different new password.', 400);
  const passwordHash = await bcrypt.hash(input.newPassword, 12);
  await serializable(db, async tx => {
    const current = await tx.user.findFirst({ where: { userId, deletedAt: null } });
    if (!current || current.passwordHash !== candidate.passwordHash || current.sessionVersion !== candidate.sessionVersion) fail('Your account changed. Sign in again before changing your password.', 409);
    await tx.user.update({ where: { userId }, data: { passwordHash, sessionVersion: { increment: 1 } } });
    await tx.passwordResetToken.deleteMany({ where: { userId } });
    await tx.auditLog.create({ data: { userId, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: userId } });
  });
  return { ok: true, message: 'Password updated. Sign in again with your new password.' };
}
