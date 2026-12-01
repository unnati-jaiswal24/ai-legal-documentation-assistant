import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import pg from 'pg';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';

test('single-role migration preserves accounts, keeps the highest existing role, revokes changed sessions and enforces concurrent writes', {skip: process.env.RUN_DATABASE_TESTS !== 'true' && 'Enable RUN_DATABASE_TESTS'}, async () => {
  const schema = `single_role_test_${randomUUID().replaceAll('-', '')}`;
  const sql = new pg.Client({connectionString: process.env.DATABASE_URL}); await sql.connect(); let db;
  try {
    await sql.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL); url.searchParams.set('schema', schema);
    await promisify(execFile)(process.execPath, ['src/scripts/setupDb.js'], {env: {...process.env, DATABASE_URL: url.toString()}, cwd: new URL('../../', import.meta.url), timeout: 30000});
    db = new PrismaClient({adapter: new PrismaPg({connectionString: process.env.DATABASE_URL}, {schema})});
    await sql.query(`SET search_path TO "${schema}"`);
    await sql.query(`DROP INDEX "${schema}".user_roles_user_id_key`);
    const roles = Object.fromEntries((await db.role.findMany()).map(role => [role.roleName, role.roleId]));
    const scenarios = [['ADMIN', 'CLIENT'], ['EXPERT', 'CLIENT'], ['CLIENT', 'EXPERT', 'ADMIN'], ['CLIENT']];
    const accounts = [];
    for (const [index, names] of scenarios.entries()) {
      accounts.push(await db.user.create({data: {fullName: `Synthetic Role ${index}`, email: `role-${index}@synthetic.invalid`, passwordHash: 'synthetic-hash',
        userRoles: {create: names.map(role => ({roleId: roles[role]}))},
      }}));
    }
    const profile = await db.expert.create({data:{userId:accounts[2].userId,verificationStatus:'VERIFIED'}});
    const draft = await db.draft.create({data:{userId:accounts[0].userId,templateId:1}});
    const migration = await readFile(new URL('../../prisma/migrations/202612010019_single_user_role/migration.sql', import.meta.url), 'utf8');
    await sql.query(migration);
    for (const [index, role] of ['ADMIN', 'EXPERT', 'ADMIN', 'CLIENT'].entries()) {
      const user = await db.user.findUnique({where:{userId:accounts[index].userId},include:{userRoles:{include:{role:true}}}});
      assert.deepEqual(user.userRoles.map(row => row.role.roleName), [role]);
      assert.equal(user.passwordHash, 'synthetic-hash');
      assert.equal(user.sessionVersion, index === 3 ? 0 : 1);
    }
    assert.equal((await db.expert.findUnique({where:{userId:accounts[2].userId}})).expertId,profile.expertId);
    assert.equal((await db.draft.findUnique({where:{draftId:draft.draftId}})).userId,accounts[0].userId);
    assert.equal(await db.auditLog.count({where:{action:{startsWith:'USER_ROLES_CONSOLIDATED_'}}}),3);
    await sql.query(migration);
    assert.equal(await db.auditLog.count({where:{action:{startsWith:'USER_ROLES_CONSOLIDATED_'}}}),3);
    assert.equal((await db.user.findUnique({where:{userId:accounts[0].userId}})).sessionVersion,1);
    await assert.rejects(db.userRole.create({data:{userId:accounts[0].userId,roleId:roles.EXPERT}}),{code:'P2002'});
    const empty = await db.user.create({data:{fullName:'Synthetic Concurrent Roles',email:'role-concurrency@synthetic.invalid',passwordHash:'synthetic-hash'}});
    const writes = await Promise.allSettled(['CLIENT','ADMIN'].map(role => db.userRole.create({data:{userId:empty.userId,roleId:roles[role]}})));
    assert.equal(writes.filter(write => write.status === 'fulfilled').length,1);
    assert.equal(await db.userRole.count({where:{userId:empty.userId}}),1);
  } finally {
    if (db) await db.$disconnect();
    await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await sql.end();
  }
});
