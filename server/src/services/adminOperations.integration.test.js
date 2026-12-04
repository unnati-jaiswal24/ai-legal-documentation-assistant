import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import pg from 'pg';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import express from 'express';
import request from 'supertest';
import {createDashboardRouter} from '../routes/dashboardRoutes.js';
import {createStudioRouter} from '../routes/studioRoutes.js';
import {createDraftRouter} from '../routes/draftRoutes.js';
import {createReviewRouter} from '../routes/reviewRoutes.js';
import {getAdminOperations} from './adminOperationsService.js';
import {saveDraftAnswers} from './fieldProvenanceService.js';
import {generateDocumentVersion} from './documentExportService.js';
import {createReviewRequest,updateReview} from './reviewWorkflowService.js';

test('admin oversight connects operational records and preserves private workflow boundaries',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async t=>{
 const schema=`admin_ops_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db;
 try{
  await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);
  await promisify(execFile)(process.execPath,['src/scripts/setupDb.js'],{cwd:new URL('../../',import.meta.url),env:{...process.env,DATABASE_URL:url.toString()},timeout:30000});
  db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
  const owner=await db.user.findUnique({where:{email:'aarav.mehta@example.in'}}),admin=await db.user.findUnique({where:{email:'admin@saraldocs.in'}}),role=await db.role.findUnique({where:{roleName:'EXPERT'}});
  const expert=await db.user.create({data:{fullName:'Synthetic Operations Expert',email:'ops@synthetic.invalid',passwordHash:'fixture',userRoles:{create:{roleId:role.roleId}},expert:{create:{verificationStatus:'VERIFIED'}},studentProfile:{create:{verificationStatus:'VERIFIED'}}},include:{studentProfile:true,expert:true}});
  const actors={admin:{id:admin.userId,roles:['ADMIN']},client:{id:owner.userId,roles:['CLIENT']},expert:{id:expert.userId,roles:['EXPERT']}};
  const authenticate=(req,res,next)=>{req.user=actors[req.get('X-Actor')];return req.user?next():res.sendStatus(401);};
  const app=express();app.use(express.json());app.use('/api/admin',createStudioRouter({db,authenticate}));app.use('/api/drafts',createDraftRouter({db,authenticate}));app.use('/api',createDashboardRouter({db,authenticate}),createReviewRouter({db,authenticate}));
  const api=(path,actor='admin')=>request(app).get(`/api${path}`).set('X-Actor',actor);
  const draft=await db.draft.create({data:{userId:owner.userId,templateId:1}}),id=draft.draftId;
  const fields=await db.templateField.findMany({where:{templateId:1}}),vals={effective_date:'2026-11-20',client_name:'PRIVATE_SNAPSHOT_MARKER',freelancer_name:'Synthetic Freelancer',fee_amount:'45000',payment_days:'15',notice_days:'14',scope_description:'Synthetic scope',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
  await saveDraftAnswers(id,owner.userId,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});
  const version=await generateDocumentVersion(id,owner.userId,{db});
  const review=await createReviewRequest({draftId:id,versionNo:1,studentId:expert.studentProfile.studentId,description:'PRIVATE_REQUEST_MARKER'},actors.client,{db});
  const saved=await db.reviewRequest.findUnique({where:{requestId:review.id}}),connectionId=saved.collaborationId;
  await db.documentCollaboration.update({where:{collaborationId:connectionId},data:{handoverNote:'PRIVATE_HANDOVER_MARKER'}});
  await db.reviewMessage.create({data:{requestId:review.id,senderUserId:owner.userId,clientMessageId:randomUUID(),body:'PRIVATE_CHAT_MARKER'}});
  await t.test('auth, validation, not-found, cache control and private workflow isolation',async()=>{
   for(const path of ['/admin/operations',`/admin/operations/documents/${id}`,`/admin/operations/reviews/${review.id}`]){
    assert.equal((await api(path,'missing')).status,401);assert.equal((await api(path,'client')).status,403);assert.equal((await api(path,'expert')).status,403);
    const result=await api(path);assert.equal(result.status,200,result.text);assert.match(result.headers['cache-control'],/no-store/);
   }
   assert.equal((await api('/admin/operations/documents/invalid')).status,400);assert.equal((await api(`/admin/operations/reviews/${randomUUID()}`)).status,404);
   await assert.rejects(getAdminOperations(actors.client,{db}),{status:403});
   assert.equal((await api(`/drafts/${id}`)).status,404);assert.equal((await api(`/review-requests/${review.id}`)).status,404);
  });
  await t.test('owners, expert, versions, rounds and audit history without private text',async()=>{
   const listing=await api('/admin/operations');assert.equal(listing.status,200,listing.text);const d=listing.body.documents.find(row=>row.id===id),r=listing.body.reviews.find(row=>row.id===review.id);
   assert.equal(d.client.email,owner.email);assert.equal(d.connection.expert.name,expert.fullName);assert.equal(d.latestVersionNo,1);assert.equal(d.activeReviewId,review.id);assert.equal(d.nextAction.owner,'Expert');
   assert.equal(r.roundNo,1);assert.equal(r.version.contentHash,version.contentHash);assert.equal(r.counts.messages,1);assert.deepEqual(r.attention,[]);
   const detail=await api(`/admin/operations/documents/${id}`);assert.equal(detail.status,200,detail.text);assert.equal(detail.body.versions[0].contentHash,version.contentHash);assert.equal(detail.body.reviews[0].id,review.id);assert.ok(detail.body.events.some(event=>event.action==='DOCUMENT_GENERATED'));
   const round=await api(`/admin/operations/reviews/${review.id}`);assert.equal(round.body.document.id,id);assert.equal(round.body.review.client.id,owner.userId);
   for(const payload of [listing.body,detail.body,round.body])assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_\w+_MARKER|contentText|contentJson|passwordHash|handoverNote|"description"|"summary"|"body"/);
  });
  await t.test('real deadlines, pause responsibility, availability and completed outcomes',async()=>{
   await db.expert.update({where:{expertId:expert.expert.expertId},data:{isAvailable:false}});
   let result=await getAdminOperations(actors.admin,{db});assert.deepEqual(result.reviews.find(r=>r.id===review.id).attention,[]);
   await db.reviewRequest.update({where:{requestId:review.id},data:{requestedCompletionAt:new Date('2020-01-01')}});
   await db.documentCollaboration.update({where:{collaborationId:connectionId},data:{status:'PAUSED',pausedByUserId:owner.userId}});
   result=await getAdminOperations(actors.admin,{db});let r=result.reviews.find(r=>r.id===review.id);assert.deepEqual(r.attention.map(a=>a.code),['overdue','paused']);assert.equal(r.nextAction.owner,'Client');
   await db.documentCollaboration.update({where:{collaborationId:connectionId},data:{status:'PENDING',pausedByUserId:null}});
   await updateReview(review.id,{status:'accepted'},actors.expert,{db});result=await getAdminOperations(actors.admin,{db});assert.equal(result.reviews.find(r=>r.id===review.id).nextAction.label,'Finish the review and submit its outcome.');
   await updateReview(review.id,{status:'completed',outcome:'CHANGES_REQUESTED',summary:'PRIVATE_SUMMARY_MARKER'},actors.expert,{db});
   result=await getAdminOperations(actors.admin,{db});r=result.reviews.find(r=>r.id===review.id);assert.deepEqual(r.attention,[]);assert.equal(r.outcome,'CHANGES_REQUESTED');assert.ok(r.completedAt);assert.equal(result.documents.find(d=>d.id===id).nextAction.owner,'Client');assert.doesNotMatch(JSON.stringify(result),/PRIVATE_SUMMARY_MARKER/);
  });
  await t.test('replacement, terminal and orphan states, deleted accounts, legacy records and read immutability',async()=>{
   await db.documentCollaboration.update({where:{collaborationId:connectionId},data:{status:'NEEDS_REPLACEMENT',endedAt:new Date(),endReason:'EXPERT_LEFT'}});
   let result=await getAdminOperations(actors.admin,{db});assert.ok(result.documents.find(d=>d.id===id).attention.some(a=>a.code==='replacement'));
   await db.draft.update({where:{draftId:id},data:{status:'FINALIZED'}});result=await getAdminOperations(actors.admin,{db});assert.deepEqual(result.documents.find(d=>d.id===id).attention,[]);
   await db.draft.update({where:{draftId:id},data:{status:'UNDER_REVIEW'}});result=await getAdminOperations(actors.admin,{db});assert.ok(result.documents.find(d=>d.id===id).attention.some(a=>a.code==='missing_review'));
   const legacy=await db.reviewRequest.create({data:{clientId:owner.userId,documentTitle:'Synthetic legacy',description:'PRIVATE_LEGACY_MARKER'}});
   const detail=await api(`/admin/operations/reviews/${legacy.requestId}`);assert.equal(detail.status,200,detail.text);assert.equal(detail.body.document,null);assert.deepEqual(detail.body.review.attention.map(a=>a.code),['legacy','unassigned']);assert.equal(detail.body.review.nextAction.owner,'Client');
   await db.user.update({where:{userId:expert.userId},data:{deletedAt:new Date()}});result=await getAdminOperations(actors.admin,{db});assert.equal(result.documents.find(d=>d.id===id).connection.expert.email,null);
   const count=await db.auditLog.count(),hash=(await db.documentVersion.findFirst({where:{draftId:id}})).contentHash;
   await api('/admin/operations');await api(`/admin/operations/documents/${id}`);await api(`/admin/operations/reviews/${review.id}`);
   assert.equal(await db.auditLog.count(),count);assert.equal((await db.documentVersion.findFirst({where:{draftId:id}})).contentHash,hash);assert.equal((await db.draft.findUnique({where:{draftId:id}})).status,'UNDER_REVIEW');
  });
 }finally{if(db)await db.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();}
});
