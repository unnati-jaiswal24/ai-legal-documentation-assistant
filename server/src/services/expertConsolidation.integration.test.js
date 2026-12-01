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
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {expertDirectory} from './expertDirectoryService.js';
import {createConsultationRouter} from '../routes/consultationRoutes.js';
import {createAuthMiddleware,signToken} from '../middlewares/authMiddleware.js';
import {cloneTemplate,submitTemplate,reviewTemplate} from './studio/studioService.js';
import {generateDocumentVersion} from './documentExportService.js';
import {saveDraftAnswers} from './fieldProvenanceService.js';
import {updateReview} from './reviewWorkflowService.js';

test('role consolidation preserves history and unifies directories, reviews, consultations and approvals',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async t=>{
 const schema=`experts_test_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db;
 try{
  await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);
  await promisify(execFile)(process.execPath,['src/scripts/setupDb.js'],{env:{...process.env,DATABASE_URL:url.toString()},cwd:new URL('../../',import.meta.url),timeout:30000});
  db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
  const admin=await db.user.findUnique({where:{email:'admin@saraldocs.in'}}),owner=await db.user.findUnique({where:{email:'aarav.mehta@example.in'}});
  const original=await db.expert.findFirst();const legacy=await db.role.create({data:{roleName:'LAW_STUDENT'}});const accounts=[];
  for(let i=0;i<3;i++)accounts.push(await db.user.create({data:{fullName:`Synthetic Legacy ${i}`,email:`legacy${i}@synthetic.invalid`,passwordHash:owner.passwordHash,userRoles:{create:{roleId:legacy.roleId}},...(i<2?{studentProfile:{create:{university:'Synthetic University',degree:'LLB',academicYear:3,verificationStatus:i===0?'VERIFIED':'PENDING'}}}:{})},include:{studentProfile:true}}));
  const draft=await db.draft.create({data:{userId:owner.userId,templateId:1}}),fields=await db.templateField.findMany({where:{templateId:1}});
  const vals={effective_date:'2026-11-19',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',fee_amount:'80000',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
  await saveDraftAnswers(draft.draftId,owner.userId,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});
  await generateDocumentVersion(draft.draftId,owner.userId,{db});const version=await db.documentVersion.findFirst({where:{draftId:draft.draftId}});
  const review=await db.reviewRequest.create({data:{clientId:owner.userId,studentId:accounts[0].studentProfile.studentId,draftId:draft.draftId,documentVersionId:version.versionId,contentHash:version.contentHash,documentTitle:'Synthetic historical version',description:'Review before role consolidation.'}});
  await db.draft.update({where:{draftId:draft.draftId},data:{status:'REVIEW_PENDING'}});
  // Replay the historical migration against its pre-single-role schema, then
  // restore the current invariant once legacy memberships have been replaced.
  const oldToken=signToken(accounts[0]);await sql.query(`SET search_path TO "${schema}"`);await sql.query(`DROP INDEX "${schema}".user_roles_user_id_key`);
  const migration=await readFile(new URL('../../prisma/migrations/202611190015_unify_experts/migration.sql',import.meta.url),'utf8');await sql.query(migration);
  await sql.query(await readFile(new URL('../../prisma/migrations/202612010019_single_user_role/migration.sql',import.meta.url),'utf8'));
  await t.test('legacy roles become EXPERT without changing credentials, reviewer UUIDs, expert IDs or snapshots',async()=>{
   assert.deepEqual((await db.role.findMany()).map(r=>r.roleName).sort(),['ADMIN','CLIENT','EXPERT']);
   const merged=await db.user.findUnique({where:{userId:accounts[0].userId},include:{expert:true,studentProfile:true,userRoles:{include:{role:true}}}});
   assert.deepEqual(merged.userRoles.map(r=>r.role.roleName),['EXPERT']);assert.equal(merged.passwordHash,accounts[0].passwordHash);assert.equal(merged.sessionVersion,1);
   assert.equal(merged.expert.barCouncilId,null);assert.equal(merged.studentProfile.studentId,accounts[0].studentProfile.studentId);assert.equal(merged.studentProfile.university,'Synthetic University');
   assert.equal((await db.expert.findUnique({where:{expertId:original.expertId}})).userId,original.userId);
   assert.equal((await db.documentVersion.findUnique({where:{versionId:version.versionId}})).contentHash,version.contentHash);
   assert.equal((await db.reviewRequest.findUnique({where:{requestId:review.requestId}})).studentId,merged.studentProfile.studentId);
   assert.equal((await db.user.findUnique({where:{userId:accounts[2].userId},include:{studentProfile:true}})).studentProfile.university,null);
   await updateReview(review.requestId,{status:'accepted'},{id:merged.userId,roles:['EXPERT']},{db});
   const app=express();app.use(cookieParser());app.get('/me',createAuthMiddleware({db}),(_req,res)=>res.json({ok:true}));
   assert.equal((await request(app).get('/me').set('Cookie',`saraldocs_token=${oldToken}`)).status,401);
   await sql.query(migration);assert.equal((await db.user.findUnique({where:{userId:merged.userId}})).sessionVersion,1);
  });
  const actors={owner:{id:owner.userId,roles:['CLIENT']},expert:{id:accounts[0].userId,roles:['EXPERT']},admin:{id:admin.userId,roles:['ADMIN']}};
  const app=express();app.use(express.json());app.use('/api',createConsultationRouter({db,authenticate:(req,res,next)=>{req.user=actors[req.get('X-Actor')];return req.user?next():res.sendStatus(401);}}));
  const api=(method,path,body,actor='owner')=>{const q=request(app)[method](`/api${path}`).set('X-Actor',actor);return body?q.send(body):q;};
  await t.test('former students and original experts share one database directory and can exchange consultation messages',async()=>{
   const list=await expertDirectory({db});assert.ok(list.some(e=>e.userId===original.userId));const merged=list.find(e=>e.userId===accounts[0].userId);assert.ok(merged);assert.ok(merged.reviewerId);assert.equal(merged.barCouncilId,null);
   assert.ok(!list.some(e=>e.userId===accounts[1].userId));assert.deepEqual((await api('get','/experts')).body.map(e=>e.id),list.map(e=>e.id));
   const pending=await db.expert.findUnique({where:{userId:accounts[1].userId}});
   assert.equal((await api('post','/consultations',{draftId:draft.draftId,expertId:pending.expertId,query:'Synthetic question about payment.'})).status,409);
   const created=await api('post','/consultations',{draftId:draft.draftId,expertId:merged.id,query:'Synthetic question about payment.'});assert.equal(created.status,201,created.text);
   const inbox=await api('get','/consultations',null,'expert');assert.equal(inbox.body.length,1);assert.equal(inbox.body[0].canReply,true);
   assert.equal((await api('post',`/consultations/${created.body.id}/messages`,{messageText:'Unauthorized reply.'},'admin')).status,404);
   assert.equal((await api('post',`/consultations/${created.body.id}/messages`,{messageText:'Synthetic expert answer.'},'expert')).status,201);
   const thread=(await api('get','/consultations')).body[0];assert.equal(thread.collaboration.status,'ACTIVE');assert.equal(thread.messages.at(-1).text,'Synthetic expert answer.');
  });
  await t.test('a verified former student can approve templates while unverified experts cannot',async()=>{
   const template=await cloneTemplate(1,null,admin.userId,db);await submitTemplate(template.templateId,admin.userId,db);
   const policy={enabled:true,role:'EXPERT',id:'verified-expert-v1'};
   await assert.rejects(reviewTemplate(template.templateId,{outcome:'APPROVED',comments:'Synthetic review'},accounts[1].userId,db,policy),{status:403});
   await reviewTemplate(template.templateId,{outcome:'APPROVED',comments:'Synthetic verified expert review'},accounts[0].userId,db,policy);
   assert.equal((await db.template.findUnique({where:{templateId:template.templateId}})).reviewStatus,'APPROVED');
  });
 }finally{if(db)await db.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();}
});
