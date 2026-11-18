import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../lib/db.js';
import { requireAuth, clearAuthCookie } from '../middlewares/authMiddleware.js';
import { getAccountSettings, updateAccountSettings, changeAccountPassword } from '../services/accountSettingsService.js';

export function createSettingsRouter({ db = prisma, authenticate = requireAuth } = {}) {
  const router = Router();
  router.use(authenticate);
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
  const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, keyGenerator: req => req.user.id, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many password change attempts. Try again in 15 minutes.' } });
  const endpoint = fn => async (req, res) => {
    try { return await fn(req, res); } catch (error) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not save your account settings. Please retry.' }); }
  };
  router.get('/', endpoint(async (req, res) => res.json(await getAccountSettings(req.user.id, { db }))));
  router.put('/', endpoint(async (req, res) => res.json(await updateAccountSettings(req.user.id, req.body, { db }))));
  router.post('/password', passwordLimiter, endpoint(async (req, res) => {
    const result = await changeAccountPassword(req.user.id, req.body, { db });
    clearAuthCookie(res);
    return res.json(result);
  }));
  return router;
}
