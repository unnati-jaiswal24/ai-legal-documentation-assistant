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
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createDashboardRouter } from './dashboardRoutes.js';
import { dashboardAnalytics } from '../services/dashboardService.js';

test('dashboard routes require authentication and restrict onboarding to admins', async () => {
  const app = express();
  app.use('/api', createDashboardRouter());
  assert.equal((await request(app).get('/api/dashboard')).status, 401);
  const client = express(); client.use(express.json());
  client.use('/api', createDashboardRouter({ db: {}, authenticate: (req, _res, next) => { req.user = { id: 'client', roles: ['CLIENT'] }; next(); } }));
  assert.equal((await request(client).post('/api/admin/students').send({})).status, 403);
  assert.equal((await request(client).get('/api/dashboard?range=invalid')).status, 400);
});

test('analytics uses database counts and actual timestamps, including zero and overdue reviews', () => {
  const now = new Date('2026-11-18T12:00:00Z');
  const empty = dashboardAnalytics([], [], [], [], '30d', now);
  assert.equal(empty.summary.totalUsers, 0);
  assert.equal(empty.summary.averageTurnaroundHours, null);
  const users = [{ roles: ['CLIENT', 'ADMIN'], createdAt: '2026-11-17T00:00:00Z' }];
  const requests = [{ status: 'completed', requestedAt: '2026-11-17T00:00:00Z', review: { completedAt: '2026-11-18T00:00:00Z', turnaroundHours: 999 } }, { status: 'pending', requestedAt: '2026-11-17T00:00:00Z' }];
  const data = dashboardAnalytics(users, [], [], requests, '30d', now);
  assert.equal(data.summary.totalUsers, 1); assert.equal(data.summary.totalClients, 1);
  assert.equal(data.summary.averageTurnaroundHours, 24); assert.equal(data.summary.reviewCompletionRate, 50);
  assert.equal(data.registrations.reduce((sum, row) => sum + row.clients, 0), 1);
});

test('database dashboards and student writes are real, scoped, audited and persistent', { skip: process.env.RUN_DATABASE_TESTS !== 'true' && 'Enable RUN_DATABASE_TESTS' }, async () => {
  const schema = `dashboard_test_${randomUUID().replaceAll('-', '')}`;
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await sql.connect(); let db;
  try {
    await sql.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL); url.searchParams.set('schema', schema);
    await promisify(execFile)(process.execPath, ['src/scripts/setupDb.js'], { cwd: new URL('../../', import.meta.url), env: { ...process.env, DATABASE_URL: url.toString() }, timeout: 30000 });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema }) });
    const admin = await db.user.findFirst({ where: { userRoles: { some: { role: { roleName: 'ADMIN' } } } } });
    const client = await db.user.findFirst({ where: { userRoles: { some: { role: { roleName: 'CLIENT' } } } } });
    const actors = { admin: { id: admin.userId, roles: ['ADMIN'] }, client: { id: client.userId, roles: ['CLIENT'] } };
    const app = express(); app.use(express.json()); app.use('/api', createDashboardRouter({ db, authenticate: (req, res, next) => { req.user = actors[req.get('X-Actor')]; return req.user ? next() : res.sendStatus(401); } }));
    const api = (method, path, body, actor = 'admin') => { const query = request(app)[method](`/api${path}`).set('X-Actor', actor); return body ? query.send(body) : query; };
    const before = await api('get', '/dashboard');
    assert.equal(before.status, 200, before.text);
    assert.equal(before.body.analytics.summary.totalUsers, await db.user.count());
    assert.doesNotMatch(JSON.stringify(before.body), /passwordHash|sessionVersion|password_hash/);
    const body = { fullName: 'Synthetic Database Reviewer', email: 'dashboard-reviewer@synthetic.invalid', password: 'Synthetic-password-123', university: 'Synthetic University', degree: 'LLB', academicYear: 2, expertise: ['Contract law'] };
    const onboard = await api('post', '/admin/students', body);
    assert.equal(onboard.status, 201, onboard.text);
    const id = onboard.body.studentId;
    const saved = await db.user.findUnique({ where: { userId: onboard.body.userId }, include: { studentProfile: true } });
    assert.ok(await bcrypt.compare(body.password, saved.passwordHash));
    assert.equal(saved.studentProfile.verificationStatus, 'PENDING');
    assert.equal((await api('post', '/admin/students', body)).status, 409);
    actors.student = { id: saved.userId, roles: ['LAW_STUDENT'] };
    const own = await api('get', '/dashboard', null, 'student');
    assert.equal(own.status, 200, own.text); assert.equal(own.body.users.length, 1);
    assert.equal(own.body.users[0].id, saved.userId); assert.equal(own.body.students.length, 1);
    assert.equal(own.body.analytics, null); assert.deepEqual(own.body.documents, []); assert.deepEqual(own.body.requestRows, []);
    assert.equal((await api('put', `/students/${id}/profile`, { verificationStatus: 'VERIFIED' }, 'student')).status, 403);
    assert.equal((await api('put', `/students/${id}/profile`, { completedReviews: 100 }, 'student')).status, 400);
    assert.equal((await api('put', `/students/${randomUUID()}/profile`, { degree: 'LLM' }, 'student')).status, 404);
    assert.equal((await api('put', `/students/${id}/profile`, { degree: 'LLM', academicYear: 3, expertise: ['Privacy'] }, 'student')).status, 200);
    assert.equal((await api('put', `/students/${id}/profile`, { verificationStatus: 'VERIFIED' })).status, 200);
    const restored = await api('get', '/dashboard', null, 'student');
    assert.equal(restored.body.students[0].degree, 'LLM'); assert.equal(restored.body.students[0].verificationStatus, 'verified');
    assert.deepEqual(restored.body.students[0].expertiseIds, ['Privacy']);
    assert.equal(restored.body.students[0].completedReviews, 0); assert.equal(restored.body.students[0].rating, null);
    const after = await api('get', '/dashboard');
    assert.equal(after.body.analytics.summary.totalUsers, before.body.analytics.summary.totalUsers + 1);
    assert.equal(await db.auditLog.count({ where: { action: 'STUDENT_ONBOARDED' } }), 1);
    const outsider = await api('get', '/dashboard', null, 'client');
    assert.equal(outsider.body.users.length, 1); assert.equal(outsider.body.analytics, null);
  } finally {
    if (db) await db.$disconnect();
    await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await sql.end();
  }
});
