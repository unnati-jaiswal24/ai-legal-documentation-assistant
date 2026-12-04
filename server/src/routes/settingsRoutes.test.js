import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createSettingsRouter } from './settingsRoutes.js';
import { createAuthMiddleware, signToken } from '../middlewares/authMiddleware.js';
import { requestSecurity } from '../security/requestSecurity.js';

test('settings require authentication', async () => {
  const app = express(); app.use('/settings', createSettingsRouter());
  for (const method of ['get', 'put', 'post']) assert.equal((await request(app)[method](method === 'post' ? '/settings/password' : '/settings')).status, 401);
});

test('account preferences persist per user and password changes require current credentials and revoke all sessions', { skip: process.env.RUN_DATABASE_TESTS !== 'true' && 'Enable RUN_DATABASE_TESTS' }, async t => {
  const schema = `settings_test_${randomUUID().replaceAll('-', '')}`;
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect(); let db;
  try {
    await sql.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL); url.searchParams.set('schema', schema);
    await promisify(execFile)(process.execPath, ['src/scripts/setupDb.js'], { env: { ...process.env, DATABASE_URL: url.toString() }, cwd: new URL('../../', import.meta.url), timeout: 30000 });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema }) });
    const user = await db.user.findUnique({ where: { email: 'aarav.mehta@example.in' } });
    const other = await db.user.findUnique({ where: { email: 'admin@saraldocs.in' } });
    const token = signToken(user), cookie = `saraldocs_token=${token}`;
    const app = express(); app.use(express.json(), cookieParser()); app.use('/api', requestSecurity());
    app.use('/api/settings', createSettingsRouter({ db, authenticate: createAuthMiddleware({ db }) }));
    const api = (method, path = '', body, authCookie = cookie) => { const query = request(app)[method](`/api/settings${path}`).set('Cookie', authCookie).set('Origin', 'http://localhost:5173'); return body ? query.send(body) : query; };
    await t.test('defaults, strict input, origin checks and user isolation', async () => {
      assert.deepEqual((await api('get')).body, { theme: 'system', reduceMotion: false, showNotificationBadge: true });
      assert.equal((await request(app).put('/api/settings').set('Cookie', cookie).send({ theme: 'dark' })).status, 403);
      assert.equal((await request(app).put('/api/settings').set('Cookie', cookie).set('Origin', 'https://untrusted.invalid').send({ theme: 'dark' })).status, 403);
      assert.equal((await api('put', '', { theme: 'invalid' })).status, 400);
      assert.equal((await api('put', '', { theme: 'dark', userId: other.userId })).status, 400);
      assert.equal((await api('put', '', {})).status, 400);
      const saved = await api('put', '', { theme: 'dark', reduceMotion: true, showNotificationBadge: false });
      assert.equal(saved.status, 200, saved.text);
      assert.deepEqual((await api('get')).body, saved.body);
      assert.deepEqual((await api('get', '', null, `saraldocs_token=${signToken(other)}`)).body, { theme: 'system', reduceMotion: false, showNotificationBadge: true });
      assert.equal((await api('put', '', { theme: 'system' })).body.reduceMotion, true);
      assert.equal(await db.auditLog.count({ where: { action: 'ACCOUNT_SETTINGS_UPDATED', userId: user.userId } }), 2);
    });
    const newPassword = 'Updated-synthetic-password-123';
    await t.test('wrong current passwords, short new passwords and oversized UTF-8 values are rejected', async () => {
      assert.equal((await api('post', '/password', { currentPassword: 'wrong', newPassword })).status, 400);
      assert.equal((await api('post', '/password', { currentPassword: 'password123', newPassword: 'short' })).status, 400);
      assert.equal((await api('post', '/password', { currentPassword: 'password123', newPassword: '😀'.repeat(20) })).status, 400);
      assert.equal((await db.user.findUnique({ where: { userId: user.userId } })).passwordHash, user.passwordHash);
    });
    await t.test('audit failure rolls back a password change and its session/reset invalidation', async () => {
      await db.passwordResetToken.create({ data: { userId: user.userId, tokenHash: 'f'.repeat(64), sessionVersion: user.sessionVersion, expiresAt: new Date(Date.now() + 60000), encryptedPayload: 'synthetic encrypted placeholder' } });
      await sql.query(`CREATE FUNCTION "${schema}".fail_password_change_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='PASSWORD_CHANGED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
      await sql.query(`CREATE TRIGGER fail_password_change_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_password_change_audit()`);
      try {
        assert.equal((await api('post', '/password', { currentPassword: 'password123', newPassword })).status, 500);
        const unchanged = await db.user.findUnique({ where: { userId: user.userId } });
        assert.equal(unchanged.passwordHash, user.passwordHash); assert.equal(unchanged.sessionVersion, user.sessionVersion);
        assert.equal(await db.passwordResetToken.count({ where: { userId: user.userId } }), 1);
      } finally { await sql.query(`DROP TRIGGER fail_password_change_audit ON "${schema}".audit_logs`); }
    });
    await t.test('successful change clears the cookie, revokes all old sessions and tokens, and stores a bcrypt hash', async () => {
      const changed = await api('post', '/password', { currentPassword: 'password123', newPassword });
      assert.equal(changed.status, 200, changed.text);
      assert.match(changed.headers['set-cookie'].join(';'), /Expires=Thu, 01 Jan 1970/);
      const updated = await db.user.findUnique({ where: { userId: user.userId } });
      assert.equal(updated.sessionVersion, user.sessionVersion + 1);
      assert.ok(await bcrypt.compare(newPassword, updated.passwordHash)); assert.ok(!await bcrypt.compare('password123', updated.passwordHash));
      assert.equal(await db.passwordResetToken.count({ where: { userId: user.userId } }), 0);
      assert.equal((await api('get')).status, 401);
      assert.equal((await api('get', '', null, `saraldocs_token=${signToken(updated)}`)).status, 200);
      assert.equal(await db.auditLog.count({ where: { action: 'PASSWORD_CHANGED' } }), 1);
      assert.doesNotMatch(JSON.stringify(await db.auditLog.findMany()), new RegExp(newPassword));
    });
    await t.test('password attempts are rate limited per account', async () => {
      const otherCookie = `saraldocs_token=${signToken(other)}`;
      for (let i = 0; i < 5; i++) assert.equal((await api('post', '/password', { currentPassword: 'wrong', newPassword }, otherCookie)).status, 400);
      assert.equal((await api('post', '/password', { currentPassword: 'password123', newPassword }, otherCookie)).status, 429);
    });
  } finally { if (db) await db.$disconnect(); await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await sql.end(); }
});
