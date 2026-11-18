import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { requireRole } from '../middlewares/roleMiddleware.js';
import { getDashboard } from '../services/dashboardService.js';
import { promoteUser, deleteUserAccount } from '../services/userAdministrationService.js';

const profileFields = { university: z.string().trim().min(1).max(200), degree: z.string().trim().min(1).max(150), academicYear: z.number().int().min(1).max(6), expertise: z.array(z.string().trim().min(1).max(100)).max(30) };
const profileSchema = z.object({ ...Object.fromEntries(Object.entries(profileFields).map(([k, v]) => [k, v.optional()])), verificationStatus: z.enum(['VERIFIED', 'PENDING', 'REJECTED']).optional() }).strict();
const onboardSchema = z.object({ fullName: z.string().trim().min(2).max(150), email: z.string().trim().email().transform(s => s.toLowerCase()), password: z.string().min(process.env.NODE_ENV === 'production' ? 12 : 6).refine(s => Buffer.byteLength(s) <= 72), ...profileFields, verificationStatus: z.enum(['VERIFIED', 'PENDING']).default('PENDING') }).strict();

export function createDashboardRouter({ db = prisma, authenticate = requireAuth } = {}) {
  const router = Router();
  router.use(authenticate);
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
  const endpoint = fn => async (req, res) => {
    try { await fn(req, res); } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      return res.status(error.code === 'P2002' ? 409 : 500).json({ error: error.code === 'P2002' ? 'An account with this email already exists.' : 'The database operation failed.' });
    }
  };
  router.get('/dashboard', endpoint(async (req, res) => {
    const range = z.enum(['30d', '90d', '6m', '12m']).safeParse(req.query.range || '6m');
    if (!range.success) return res.status(400).json({ error: 'Choose a supported analytics date range.' });
    return res.json(await getDashboard(req.user, { db, range: range.data }));
  }));
  router.post('/admin/users/:id/roles', requireRole('ADMIN'), endpoint(async (req, res) => {
    if (!z.guid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid user ID.' });
    return res.json(await promoteUser(req.user.id, req.params.id, req.body, { db }));
  }));
  router.delete('/admin/users/:id', requireRole('ADMIN'), endpoint(async (req, res) => {
    if (!z.guid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid user ID.' });
    return res.json(await deleteUserAccount(req.user.id, req.params.id, req.body, { db }));
  }));
  router.post('/admin/students', requireRole('ADMIN'), endpoint(async (req, res) => {
    const parsed = onboardSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const { fullName, email, password, ...profile } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await db.$transaction(async tx => {
      const role = await tx.role.upsert({ where: { roleName: 'LAW_STUDENT' }, update: {}, create: { roleName: 'LAW_STUDENT' } });
      const user = await tx.user.create({ data: { fullName, email, passwordHash, userRoles: { create: { roleId: role.roleId } }, studentProfile: { create: { ...profile, rating: null } } }, select: { userId: true, studentProfile: { select: { studentId: true } } } });
      await tx.auditLog.create({ data: { userId: req.user.id, action: 'STUDENT_ONBOARDED', entityType: 'User', entityId: user.userId } });
      return { userId: user.userId, studentId: user.studentProfile.studentId };
    });
    return res.status(201).json(result);
  }));
  router.put('/students/:id/profile', endpoint(async (req, res) => {
    if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid student ID.' });
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const admin = req.user.roles.includes('ADMIN');
    if (!admin && !req.user.roles.includes('LAW_STUDENT')) return res.status(403).json({ error: 'Reviewer access is required.' });
    if (!admin && parsed.data.verificationStatus !== undefined) return res.status(403).json({ error: 'Only administrators can change verification.' });
    const result = await db.$transaction(async tx => {
      const existing = await tx.studentProfile.findFirst({ where: { studentId: req.params.id, user: { deletedAt: null }, ...(!admin ? { userId: req.user.id } : {}) } });
      if (!existing) return null;
      const profile = await tx.studentProfile.update({ where: { studentId: existing.studentId }, data: parsed.data });
      await tx.auditLog.create({ data: { userId: req.user.id, action: parsed.data.verificationStatus ? 'STUDENT_VERIFICATION_UPDATED' : 'STUDENT_PROFILE_UPDATED', entityType: 'StudentProfile', entityId: profile.studentId } });
      return profile;
    });
    return result ? res.json({ id: result.studentId, ...result }) : res.status(404).json({ error: 'Student profile not found.' });
  }));
  return router;
}
