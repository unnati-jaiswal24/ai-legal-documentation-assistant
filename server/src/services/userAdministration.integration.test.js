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
import { createDashboardRouter } from '../routes/dashboardRoutes.js';
import { createAuthRouter } from '../routes/authRoutes.js';
import { createAuthMiddleware, signToken } from '../middlewares/authMiddleware.js';
import { generateDocumentVersion } from './documentExportService.js';
import { saveDraftAnswers } from './fieldProvenanceService.js';
import { createReviewRequest, updateReview } from './reviewWorkflowService.js';

test('user promotion and account deletion enforce confirmation, authorization, session revocation and history retention', { skip: process.env.RUN_DATABASE_TESTS !== 'true' && 'Enable RUN_DATABASE_TESTS' }, async t => {
  const schema = `user_admin_test_${randomUUID().replaceAll('-', '')}`;
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect(); let db;
  try {
    await sql.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL); url.searchParams.set('schema', schema);
    await promisify(execFile)(process.execPath, ['src/scripts/setupDb.js'], { env: { ...process.env, DATABASE_URL: url.toString() }, cwd: new URL('../../', import.meta.url), timeout: 30000 });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, { schema }) });
    const admin = await db.user.findUnique({ where: { email: 'admin@saraldocs.in' } });
    const owner = await db.user.findUnique({ where: { email: 'aarav.mehta@example.in' } });
    const candidate = await db.user.create({ data: { fullName: 'Synthetic Candidate', email: 'candidate@synthetic.invalid', passwordHash: owner.passwordHash } });
    const actors = { admin: { id: admin.userId, roles: ['ADMIN'] }, client: { id: owner.userId, roles: ['CLIENT'] } };
    const app = express(); app.use(express.json(), cookieParser());
    app.get('/session', createAuthMiddleware({ db }), (_req, res) => res.json({ ok: true }));
    app.use('/auth', createAuthRouter({ db }));
    app.use('/api', createDashboardRouter({ db, authenticate: (req, res, next) => { req.user = actors[req.get('X-Actor')]; return req.user ? next() : res.sendStatus(401); } }));
    const api = (method, path, body, actor = 'admin') => request(app)[method](`/api${path}`).set('X-Actor', actor).send(body);
    const rolePath = `/admin/users/${candidate.userId}/roles`;
    await t.test('privileged writes reject clients, missing confirmation, unknown roles and incomplete law profiles', async () => {
      assert.equal((await api('post', rolePath, { role: 'ADMIN', confirmEmail: candidate.email }, 'client')).status, 403);
      assert.equal((await api('delete', `/admin/users/${candidate.userId}`, { confirmEmail: candidate.email }, 'client')).status, 403);
      assert.equal((await api('post', rolePath, { role: 'ADMIN' })).status, 400);
      assert.equal((await api('post', rolePath, { role: 'LAW_STUDENT', confirmEmail: candidate.email })).status, 400);
      assert.equal((await api('post', rolePath, { role: 'ADMIN', confirmEmail: 'wrong@synthetic.invalid' })).status, 400);
      assert.equal((await api('post', rolePath, { role: 'EXPERT', confirmEmail: candidate.email, profile:{academicYear:7} })).status, 400);
      assert.equal(await db.userRole.count({ where: { userId: candidate.userId } }), 0);
    });
    await t.test('role changes replace access, preserve profiles, revoke sessions and reject a second database membership', async () => {
      const cookie = `saraldocs_token=${signToken(candidate)}`;
      assert.equal((await request(app).get('/session').set('Cookie', cookie)).status, 200);
      const promotion = await api('post', rolePath, { role: 'EXPERT', confirmEmail: candidate.email, profile: { university: 'Synthetic University', degree: 'LLB', academicYear: 3 } });
      assert.equal(promotion.status, 200, promotion.text);
      assert.equal((await db.studentProfile.findUnique({ where: { userId: candidate.userId } })).verificationStatus, 'VERIFIED');
      assert.equal((await request(app).get('/session').set('Cookie', cookie)).status, 401);
      assert.equal((await api('post', rolePath, { role: 'ADMIN', confirmEmail: candidate.email })).status, 200);
      const roles = await db.userRole.findMany({ where: { userId: candidate.userId }, include: { role: true } });
      assert.deepEqual(roles.map(r => r.role.roleName), ['ADMIN']);
      assert.equal((await db.expert.findUnique({where:{userId:candidate.userId}})).isAvailable, false);
      assert.ok((await db.studentProfile.findUnique({where:{userId:candidate.userId}})).studentId);
      assert.equal((await api('post', rolePath, { role: 'ADMIN', confirmEmail: candidate.email })).status, 409);
      const expertRole = await db.role.findUnique({where:{roleName:'EXPERT'}});
      await assert.rejects(db.userRole.create({data:{userId:candidate.userId,roleId:expertRole.roleId}}),{code:'P2002'});
      assert.equal((await api('post', rolePath, {role:'CLIENT',confirmEmail:candidate.email})).status,200);
      assert.deepEqual((await db.userRole.findMany({where:{userId:candidate.userId},include:{role:true}})).map(row=>row.role.roleName),['CLIENT']);
      assert.equal((await api('post', rolePath, {role:'EXPERT',confirmEmail:candidate.email})).status,200);
      assert.equal((await db.expert.findUnique({where:{userId:candidate.userId}})).isAvailable, true);
      assert.equal((await api('post',`/admin/users/${admin.userId}/roles`,{role:'EXPERT',confirmEmail:admin.email})).status,409);
      const listed = await api('get','/dashboard');
      assert.ok(listed.body.users.every(user=>user.roles.length<=1));
    });
    await t.test('an audit failure rolls back role replacement, availability and session revocation', async () => {
      const before = await db.user.findUnique({where:{userId:candidate.userId}});
      await sql.query(`CREATE FUNCTION "${schema}".fail_role_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='USER_ROLE_CHANGED_ADMIN' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
      await sql.query(`CREATE TRIGGER fail_role_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_role_audit()`);
      try {
        assert.equal((await api('post',rolePath,{role:'ADMIN',confirmEmail:candidate.email})).status,500);
        assert.deepEqual((await db.userRole.findMany({where:{userId:candidate.userId},include:{role:true}})).map(row=>row.role.roleName),['EXPERT']);
        assert.equal((await db.user.findUnique({where:{userId:candidate.userId}})).sessionVersion,before.sessionVersion);
        assert.equal((await db.expert.findUnique({where:{userId:candidate.userId}})).isAvailable,true);
      } finally {await sql.query(`DROP TRIGGER fail_role_audit ON "${schema}".audit_logs`);}
    });
    const draft = await db.draft.create({ data: { userId: owner.userId, templateId: 1 } });
    const fields = await db.templateField.findMany({ where: { templateId: 1 } });
    const vals = { effective_date: '2026-11-18', client_name: 'Synthetic Client', freelancer_name: 'Synthetic Freelancer', fee_amount: '80000', payment_days: '30', notice_days: '14', scope_description: 'Synthetic project', deliverables: 'Synthetic output', governing_law: 'Maharashtra', arbitration_city: 'Pune' };
    await saveDraftAnswers(draft.draftId, owner.userId, { values: fields.filter(f => Object.hasOwn(vals, f.fieldKey)).map(f => ({ fieldId: f.fieldId, value: vals[f.fieldKey] })) }, { db });
    const snapshot = await generateDocumentVersion(draft.draftId, owner.userId, { db });
    const student = await db.studentProfile.findUnique({ where: { userId: candidate.userId } });
    const review = await createReviewRequest({ draftId: draft.draftId, versionNo: 1, studentId: student.studentId, description: 'Synthetic deletion cancellation check.' }, actors.client, { db });
    await updateReview(review.id, { status: 'accepted' }, { id: candidate.userId, roles: ['EXPERT'] }, { db });
    await t.test('active reviews and connections prevent role changes that would strand work',async()=>{
      const result=await api('post',rolePath,{role:'ADMIN',confirmEmail:candidate.email});
      assert.equal(result.status,409);assert.match(result.body.error,/active reviews and expert connections/);
      assert.deepEqual((await db.userRole.findMany({where:{userId:candidate.userId},include:{role:true}})).map(row=>row.role.roleName),['EXPERT']);
      assert.equal((await db.reviewRequest.findUnique({where:{requestId:review.id}})).status,'accepted');
    });
    await t.test('deletion revokes sessions and cancels assignments without stranding the draft or deleting its snapshot', async () => {
      const cookie = `saraldocs_token=${signToken(await db.user.findUnique({ where: { userId: candidate.userId } }))}`;
      assert.equal((await api('delete', `/admin/users/${admin.userId}`, { confirmEmail: admin.email })).status, 409);
      assert.equal((await api('delete', `/admin/users/${candidate.userId}`, { confirmEmail: 'wrong@synthetic.invalid' })).status, 400);
      await sql.query(`CREATE FUNCTION "${schema}".fail_account_deletion_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='USER_ACCOUNT_DELETED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
      await sql.query(`CREATE TRIGGER fail_account_deletion_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_account_deletion_audit()`);
      try {
        assert.equal((await api('delete', `/admin/users/${candidate.userId}`, { confirmEmail: candidate.email })).status, 500);
        assert.equal((await db.user.findUnique({ where: { userId: candidate.userId } })).deletedAt, null);
        assert.equal((await db.reviewRequest.findUnique({ where: { requestId: review.id } })).status, 'accepted');
        assert.equal((await db.draft.findUnique({ where: { draftId: draft.draftId } })).status, 'UNDER_REVIEW');
        assert.equal(await db.userRole.count({ where: { userId: candidate.userId } }), 1);
      } finally { await sql.query(`DROP TRIGGER fail_account_deletion_audit ON "${schema}".audit_logs`); }
      const deletion = await api('delete', `/admin/users/${candidate.userId}`, { confirmEmail: candidate.email });
      assert.equal(deletion.status, 200, deletion.text);
      assert.equal((await request(app).get('/session').set('Cookie', cookie)).status, 401);
      const deleted = await db.user.findUnique({ where: { userId: candidate.userId } });
      assert.ok(deleted.deletedAt); assert.equal(deleted.fullName, 'Deleted user'); assert.notEqual(deleted.email, candidate.email);
      assert.equal(await db.userRole.count({ where: { userId: candidate.userId } }), 0);
      assert.equal((await db.reviewRequest.findUnique({ where: { requestId: review.id } })).status, 'interrupted');
      assert.equal((await db.draft.findUnique({ where: { draftId: draft.draftId } })).status, 'GENERATED');
      assert.equal((await db.documentVersion.findFirst({ where: { draftId: draft.draftId } })).contentHash, snapshot.contentHash);
      assert.equal((await request(app).post('/auth/login').send({ email: candidate.email, password: 'password123' })).status, 401);
      assert.equal((await request(app).post('/auth/login').send({ email: deleted.email, password: 'password123' })).status, 401);
      assert.equal((await api('post', rolePath, { role: 'ADMIN', confirmEmail: deleted.email })).status, 404);
      const dashboard = await api('get', '/dashboard');
      assert.ok(!dashboard.body.users.some(u => u.id === candidate.userId));
      assert.ok(!dashboard.body.students.some(s => s.id === student.studentId));
      assert.equal(await db.auditLog.count({ where: { action: 'USER_ACCOUNT_DELETED', entityId: candidate.userId } }), 1);
    });
    await t.test('an owner with immutable history can also be deleted while saved versions remain unchanged', async () => {
      const result = await api('delete', `/admin/users/${owner.userId}`, { confirmEmail: owner.email });
      assert.equal(result.status, 200, result.text);
      assert.equal((await db.documentVersion.findFirst({ where: { draftId: draft.draftId } })).contentHash, snapshot.contentHash);
      assert.equal(await db.auditLog.count({ where: { action: 'USER_ACCOUNT_DELETED' } }), 2);
      actors.deleted = { id: candidate.userId, roles: ['ADMIN'] };
      assert.equal((await api('post', `/admin/users/${admin.userId}/roles`, { role: 'EXPERT', confirmEmail: admin.email }, 'deleted')).status, 403);
    });
  } finally { if (db) await db.$disconnect(); await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await sql.end(); }
});
