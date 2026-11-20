import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import test from 'node:test';import assert from 'node:assert/strict';import{randomUUID}from'node:crypto';import{execFile}from'node:child_process';import{promisify}from'node:util';
import pg from'pg';import{PrismaClient}from'@prisma/client';import{PrismaPg}from'@prisma/adapter-pg';import express from'express';import request from'supertest';
import {createConsultationRouter} from '../routes/consultationRoutes.js';
import{createReviewRouter}from'../routes/reviewRoutes.js';import{generateDocumentVersion}from'./documentExportService.js';import{saveDraftAnswers}from'./fieldProvenanceService.js';import{assertDraftTransition}from'./draftStateService.js';
const run=promisify(execFile),owner='00000000-0000-0000-0000-000000000003',other='00000000-0000-0000-0000-000000000002';
test('draft state machine prevents bypassing review or changing finalized content',()=>{for(const pair of [['IN_PROGRESS','REVIEWED'],['REVIEW_PENDING','GENERATED'],['UNDER_REVIEW','FINALIZED'],['FINALIZED','GENERATED']]){if(pair[0]==='REVIEW_PENDING')assert.doesNotThrow(()=>assertDraftTransition(...pair));else assert.throws(()=>assertDraftTransition(...pair));}});
test('human review is version-bound, authorized, atomic and isolated from legal knowledge',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async t=>{
 const schema=`review_test_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db;
 try{await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);await run(process.execPath,['src/scripts/setupDb.js'],{cwd:new URL('../../',import.meta.url),env:{...process.env,DATABASE_URL:url.toString()},timeout:30000});db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
 const role=await db.role.upsert({where:{roleName:'EXPERT'},update:{},create:{roleName:'EXPERT'}});const students=[];
 for(let i=0;i<3;i++){const u=await db.user.create({data:{fullName:`Synthetic Reviewer ${i}`,email:`reviewer${i}@synthetic.invalid`,passwordHash:'not-a-password',userRoles:{create:{roleId:role.roleId}},expert:{create:{verificationStatus:i===2?'PENDING':'VERIFIED'}},studentProfile:{create:{university:'Synthetic University',degree:'LLB',academicYear:3,verificationStatus:i===2?'PENDING':'VERIFIED'}}},include:{studentProfile:true}});students.push(u);}
 const users={[owner]:{id:owner,roles:['CLIENT']},[other]:{id:other,roles:['CLIENT']},...Object.fromEntries(students.map(s=>[s.userId,{id:s.userId,roles:['EXPERT']}]))};
 const app=express();app.use(express.json());app.use('/api',createReviewRouter({db,authenticate:(req,res,next)=>{req.user=users[req.get('X-User')];return req.user?next():res.sendStatus(401);}}));
 app.use('/api',createConsultationRouter({db,authenticate:(req,res,next)=>{req.user=users[req.get('X-User')];return req.user?next():res.sendStatus(401);}}));
 const api=(method,path,body,user=owner)=>{const q=request(app)[method](`/api${path}`).set('X-User',user);return body?q.send(body):q;};
 const d=await db.draft.create({data:{userId:owner,templateId:1}});const fields=await db.templateField.findMany({where:{templateId:1}});const vals={effective_date:'2026-11-18',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',fee_amount:'80000',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
 await saveDraftAnswers(d.draftId,owner,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});const v=await generateDocumentVersion(d.draftId,owner,{db});let id;
 await t.test('migration upgrades legacy draft status constraints while retaining archived records',async()=>{
 await sql.query(`SET search_path TO "${schema}"`);
 await sql.query("ALTER TABLE drafts DROP CONSTRAINT drafts_status_check; ALTER TABLE drafts ADD CONSTRAINT drafts_status_check CHECK(status IN ('IN_PROGRESS','GENERATED','ARCHIVED'))");
 await assert.rejects(db.draft.update({where:{draftId:d.draftId},data:{status:'REVIEW_PENDING'}}),error=>error.meta?.driverAdapterError?.cause?.originalCode==='23514');
 assert.equal((await db.draft.findUnique({where:{draftId:d.draftId}})).status,'GENERATED');
 const archived=await db.draft.create({data:{userId:owner,templateId:1,status:'ARCHIVED'}});
 await sql.query(await readFile(new URL('../../prisma/migrations/202611190016_review_workflow_statuses/migration.sql',import.meta.url),'utf8'));
 assert.equal((await db.draft.findUnique({where:{draftId:archived.draftId}})).status,'ARCHIVED');
 for(const status of ['REVIEW_PENDING','UNDER_REVIEW','CHANGES_REQUESTED','REVIEWED','FINALIZED','GENERATED'])await db.draft.update({where:{draftId:d.draftId},data:{status}});
 await assert.rejects(db.draft.update({where:{draftId:d.draftId},data:{status:'INVENTED'}}));
 assert.equal((await db.documentVersion.findUnique({where:{versionId:v.id}})).contentHash,v.contentHash);
 });
 await t.test('ownership, explicit saved-version selection and reviewer verification precede creation',async()=>{
 assert.equal((await request(app).get('/api/students')).status,401);const directory=await api('get','/students');assert.equal(directory.status,200);assert.ok(directory.body.every(s=>!Object.hasOwn(s,'email')));
 assert.equal((await api('post','/review-requests',{draftId:d.draftId,description:'Review this version'})).status,400);
 assert.equal((await api('post','/review-requests',{draftId:d.draftId,versionNo:1,description:'Review this version'},other)).status,404);
 assert.equal((await api('post','/review-requests',{draftId:d.draftId,versionNo:1,description:'Review this version',studentId:students[2].studentProfile.studentId})).status,400);
 assert.equal(await db.reviewRequest.count(),0);
 const response=await api('post','/review-requests',{draftId:d.draftId,versionNo:1,description:'Review this saved version'});assert.equal(response.status,201,response.text);id=response.body.id;assert.equal(response.body.contentHash,v.contentHash);assert.equal((await db.draft.findUnique({where:{draftId:d.draftId}})).status,'REVIEW_PENDING');
 assert.equal((await api('post','/review-requests',{draftId:d.draftId,versionNo:1,description:'Duplicate request'})).status,409);
 });
 await t.test('unassigned candidates see metadata only; unauthorized and unverified users cannot read/act',async()=>{
 assert.equal((await api('get',`/review-requests/${id}`,null,other)).status,404);
 assert.equal((await api('get',`/review-requests/${id}`,null,students[0].userId)).status,404);
 const rows=await api('get','/review-requests',null,students[0].userId);assert.equal(rows.status,200);assert.equal(rows.body[0].available,true);assert.equal(rows.body[0].clientName,undefined);assert.equal(rows.body[0].description,undefined);assert.equal(rows.body[0].contentHash,undefined);
 assert.equal((await api('put',`/review-requests/${id}`,{status:'accepted'},owner)).status,404);assert.equal((await api('put',`/review-requests/${id}`,{status:'accepted'},students[2].userId)).status,404);
 await assert.rejects(generateDocumentVersion(d.draftId,owner,{db}),{code:'invalid_draft_transition'});await assert.rejects(saveDraftAnswers(d.draftId,owner,{values:[]},{db}),{code:'draft_locked'});
 });
 let reviewer;
 await t.test('concurrent acceptance assigns exactly one verified reviewer',async()=>{const results=await Promise.all(students.slice(0,2).map(s=>api('put',`/review-requests/${id}`,{status:'accepted'},s.userId)));assert.equal(results.filter(r=>r.status===200).length,1);reviewer=students[results[0].status===200?0:1];assert.equal((await db.draft.findUnique({where:{draftId:d.draftId}})).status,'UNDER_REVIEW');});
 await t.test('annotations and durable AI feedback cannot mutate snapshots or approved knowledge',async()=>{
 const detail=await api('get',`/review-requests/${id}`,null,reviewer.userId);assert.equal(detail.status,200,detail.text);assert.equal(detail.body.clientName,(await db.user.findUnique({where:{userId:owner}})).fullName);assert.equal(detail.body.client?.email,undefined);assert.equal(detail.body.version.contentHash,v.contentHash);const clause=detail.body.version.contentJson.clauses[0];
 assert.equal((await api('post',`/review-requests/${id}/annotations`,{clauseId:9999,annotationType:'COMMENT',comment:'invented'},reviewer.userId)).status,400);
 const body={clauseId:clause.id,annotationType:'SUGGESTED_CHANGE',comment:'Review the project wording.',suggestedText:'Synthetic suggested wording.'};assert.equal((await api('post',`/review-requests/${id}/annotations`,body,owner)).status,404);assert.equal((await api('post',`/review-requests/${id}/annotations`,body,reviewer.userId)).status,201);
 const ar=await db.aiRun.create({data:{feature:'pre-review',provider:'ollama',modelName:'fixture',promptVersion:'pre-review:v1',schemaVersion:'v1',status:'SUCCEEDED',inputHash:'test',userId:owner,draftId:d.draftId,documentVersionId:v.id,documentContentHash:v.contentHash}});await db.preReviewResult.create({data:{runId:ar.runId,documentVersionId:v.id,resultJson:{findings:[{id:'finding-1'}]}}});
 const feedback={aiRunId:ar.runId,findingId:'finding-1',decision:'EDITED',correctedData:'Synthetic correction.'};assert.equal((await api('post',`/review-requests/${id}/feedback`,{...feedback,findingId:'invented'},reviewer.userId)).status,400);assert.equal((await api('post',`/review-requests/${id}/feedback`,{...feedback,approvedForEvaluation:true},reviewer.userId)).status,400);
 assert.equal((await api('post',`/review-requests/${id}/feedback`,feedback,reviewer.userId)).status,200);assert.equal((await db.aiFeedback.findFirst()).approvedForEvaluation,false);assert.equal((await db.documentVersion.findUnique({where:{versionId:v.id}})).contentHash,v.contentHash);
 await assert.rejects(db.reviewRequest.update({where:{requestId:id},data:{contentHash:'forged'}}),/immutable/);
 });
 await t.test('audit failure rolls back review completion and draft state',async()=>{
 await db.$executeRawUnsafe(`CREATE FUNCTION "${schema}".fail_review_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='REVIEW_COMPLETED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
 await db.$executeRawUnsafe(`CREATE TRIGGER fail_review_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_review_audit()`);
 try{assert.equal((await api('put',`/review-requests/${id}`,{status:'completed',summary:'Must roll back this completion',outcome:'REVIEWED'},reviewer.userId)).status,500);assert.equal(await db.review.count(),0);assert.equal((await db.draft.findUnique({where:{draftId:d.draftId}})).status,'UNDER_REVIEW');}finally{await db.$executeRawUnsafe(`DROP TRIGGER fail_review_audit ON "${schema}".audit_logs`);}
 });
 await t.test('completion requires summary/outcome and closes annotations; finalization requires review',async()=>{
 assert.equal((await api('post',`/drafts/${d.draftId}/finalize`,{versionNo:1})).status,409);
 assert.equal((await api('put',`/review-requests/${id}`,{status:'completed'},reviewer.userId)).status,400);
 const response=await api('put',`/review-requests/${id}`,{status:'completed',summary:'Educational review completed; verify details with counsel.',outcome:'REVIEWED'},reviewer.userId);assert.equal(response.status,200,response.text);
 assert.equal((await api('put',`/review-requests/${id}`,{status:'completed',summary:'A duplicate completion',outcome:'REVIEWED'},reviewer.userId)).status,409);assert.equal(await db.review.count(),1);assert.equal((await db.studentProfile.findUnique({where:{studentId:reviewer.studentProfile.studentId}})).completedReviews,1);
 assert.equal((await api('post',`/drafts/${d.draftId}/finalize`,{versionNo:1})).status,200);await assert.rejects(generateDocumentVersion(d.draftId,owner,{db}),{code:'invalid_draft_transition'});await assert.rejects(saveDraftAnswers(d.draftId,owner,{values:[]},{db}),{code:'draft_locked'});
 });
 await t.test('saved working edits require a new version before review and preserve the original snapshot',async()=>{
 const edited=await db.draft.create({data:{userId:owner,templateId:1}});
 await saveDraftAnswers(edited.draftId,owner,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});
 const first=await generateDocumentVersion(edited.draftId,owner,{db});
 await saveDraftAnswers(edited.draftId,owner,{values:[{fieldId:fields.find(f=>f.fieldKey==='fee_amount').fieldId,value:'95000'}]},{db});
 const blocked=await api('post','/review-requests',{draftId:edited.draftId,versionNo:1,description:'Review my latest edited agreement'});
 assert.equal(blocked.status,409);assert.equal(blocked.body.code,'new_version_required');assert.match(blocked.body.error,/Generate an updated version/);
 assert.equal(await db.reviewRequest.count({where:{draftId:edited.draftId}}),0);assert.equal((await db.documentVersion.findUnique({where:{versionId:first.id}})).contentHash,first.contentHash);
 assert.equal((await db.draft.findUnique({where:{draftId:edited.draftId}})).status,'IN_PROGRESS');
 const second=await generateDocumentVersion(edited.draftId,owner,{db});
 const requested=await api('post','/review-requests',{draftId:edited.draftId,versionNo:2,description:'Review my latest edited agreement'});
 assert.equal(requested.status,201,requested.text);assert.equal(requested.body.contentHash,second.contentHash);assert.equal(requested.body.versionNo,2);
 });
 await t.test('review lifecycle creates targeted notifications and client replies notify the assigned expert',async()=>{
 const changed=await db.draft.create({data:{userId:owner,templateId:1}});
 await saveDraftAnswers(changed.draftId,owner,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});const snapshot=await generateDocumentVersion(changed.draftId,owner,{db});
 const created=await api('post','/review-requests',{draftId:changed.draftId,versionNo:1,reviewerId:reviewer.studentProfile.studentId,description:'Check my synthetic agreement'});assert.equal(created.status,201,created.text);const reviewId=created.body.id;
 const invitation=await db.notification.findFirst({where:{eventKey:`review:${reviewId}:requested`}});assert.equal(invitation.userId,reviewer.userId);assert.equal(invitation.href,`/reviews/${reviewId}`);
 assert.equal(await db.notification.count({where:{eventKey:`review:${reviewId}:requested`,userId:owner}}),0);
 assert.equal((await api('put',`/review-requests/${reviewId}`,{status:'accepted'},reviewer.userId)).status,200);
 assert.equal((await db.notification.findFirst({where:{eventKey:`review:${reviewId}:accepted`}})).userId,owner);
 assert.equal((await api('put',`/review-requests/${reviewId}`,{status:'completed',outcome:'CHANGES_REQUESTED',summary:'Clarify the synthetic project scope.'},reviewer.userId)).status,200);
 const notice=await db.notification.findFirst({where:{eventKey:`review:${reviewId}:completed`}});assert.equal(notice.type,'REVIEW_CHANGES_REQUESTED');assert.equal(notice.userId,owner);
 const body={message:'I updated the scope; please clarify the remaining point.',clientMessageId:randomUUID()};
 const reply=await api('post',`/review-requests/${reviewId}/messages`,body);assert.equal(reply.status,201,reply.text);
 assert.equal((await api('post',`/review-requests/${reviewId}/messages`,body)).body.messageId,reply.body.messageId);
 assert.equal(await db.reviewMessage.count({where:{requestId:reviewId}}),1);
 const replied=await db.notification.findMany({where:{eventKey:`review-message:${reply.body.messageId}`}});assert.equal(replied.length,1);assert.equal(replied[0].userId,reviewer.userId);assert.equal(replied[0].type,'REVIEW_CLIENT_REPLY');assert.ok(!replied[0].message.includes(body.message));
 assert.equal((await api('post',`/review-requests/${reviewId}/messages`,{...body,message:'Changed payload'})).status,409);
 assert.equal((await api('post',`/review-requests/${reviewId}/messages`,{message:'Not my review',clientMessageId:randomUUID()},other)).status,404);
 assert.equal((await api('post',`/review-requests/${reviewId}/messages`,{message:'Expert clarification.',clientMessageId:randomUUID()},reviewer.userId)).status,201);
 const detail=await api('get',`/review-requests/${reviewId}`);assert.equal(detail.body.messages.length,2);assert.equal(detail.body.canMessage,false);assert.ok(detail.body.collaboration.chatId);
 assert.equal((await db.draft.findUnique({where:{draftId:changed.draftId}})).status,'CHANGES_REQUESTED');assert.equal((await db.documentVersion.findUnique({where:{versionId:snapshot.id}})).contentHash,snapshot.contentHash);
 await saveDraftAnswers(changed.draftId,owner,{values:[{fieldId:fields.find(f=>f.fieldKey==='fee_amount').fieldId,value:'96000'}]},{db});await generateDocumentVersion(changed.draftId,owner,{db});
 const resubmitted=await api('post','/review-requests',{draftId:changed.draftId,versionNo:2,reviewerId:reviewer.studentProfile.studentId,description:'Review the updated synthetic version'});assert.equal(resubmitted.status,201,resubmitted.text);assert.equal((await db.notification.findFirst({where:{eventKey:`review:${resubmitted.body.id}:requested`}})).type,'REVIEW_RESUBMITTED');
 await db.$executeRawUnsafe(`CREATE FUNCTION "${schema}".fail_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.type IN ('REVIEW_CLIENT_REPLY','CONSULTATION_EXPERT_REPLY') THEN RAISE EXCEPTION 'Synthetic notification failure'; END IF; RETURN NEW; END $$`);
 await db.$executeRawUnsafe(`CREATE TRIGGER fail_notification BEFORE INSERT ON "${schema}".notifications FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_notification()`);
 try{const count=await db.reviewMessage.count();assert.equal((await api('post',`/review-requests/${reviewId}/messages`,{message:'This reply must roll back.',clientMessageId:randomUUID()})).status,500);assert.equal(await db.reviewMessage.count(),count);}finally{await db.$executeRawUnsafe(`DROP TRIGGER fail_notification ON "${schema}".notifications`);}
 });
 await t.test('consultation messages notify only the other participant and notification reads are private and paginated',async()=>{
 const expert=await db.expert.findUnique({where:{userId:reviewer.userId}});
 const result=await api('post','/consultations',{draftId:d.draftId,expertId:expert.expertId,query:'Please explain my saved agreement.'});assert.equal(result.status,201,result.text);const consultationId=result.body.id;
 assert.equal((await db.notification.findFirst({where:{eventKey:`consultation-message:${result.body.messages[0].id}`}})).userId,reviewer.userId);
 const response=await api('post',`/consultations/${consultationId}/messages`,{messageText:'Here is my expert reply.'},reviewer.userId);assert.equal(response.status,201,response.text);
 const expertReply=await db.notification.findFirst({where:{eventKey:`consultation-message:${response.body.id}`}});assert.equal(expertReply.userId,owner);assert.equal(expertReply.href,`/consultations?chat=${consultationId}`);
 const clientReply=await api('post',`/consultations/${consultationId}/messages`,{messageText:'Client follow-up.'});assert.equal(clientReply.status,201);assert.equal((await db.notification.findFirst({where:{eventKey:`consultation-message:${clientReply.body.id}`}})).userId,reviewer.userId);
 const before=await db.consultationMessage.count();assert.equal((await api('post',`/consultations/${consultationId}/messages`,{messageText:'Not a participant'},other)).status,404);assert.equal(await db.consultationMessage.count(),before);
 await db.$executeRawUnsafe(`CREATE TRIGGER fail_notification BEFORE INSERT ON "${schema}".notifications FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_notification()`);
 try{assert.equal((await api('post',`/consultations/${consultationId}/messages`,{messageText:'Must roll back.'},reviewer.userId)).status,500);assert.equal(await db.consultationMessage.count(),before);}finally{await db.$executeRawUnsafe(`DROP TRIGGER fail_notification ON "${schema}".notifications`);}
 await db.notification.createMany({data:Array.from({length:35},(_,i)=>({userId:owner,title:`Synthetic ${i}`,message:'Synthetic inbox pagination.'}))});
 const first=await api('get','/notifications?limit=2');assert.equal(first.status,200);assert.equal(first.body.items.length,2);assert.ok(first.body.unreadCount>30);assert.ok(first.body.nextCursor);
 const second=await api('get',`/notifications?limit=2&cursor=${first.body.nextCursor}`);assert.ok(second.body.items.every(item=>!first.body.items.some(old=>old.id===item.id)));assert.ok(second.body.items.every(item=>item.userId===owner));
 assert.equal((await api('get',`/notifications?limit=2&cursor=${first.body.nextCursor}`,null,other)).status,404);
 assert.equal((await api('put',`/notifications/${expertReply.notificationId}/read`,{},other)).status,404);
 const marked=await api('put',`/notifications/${expertReply.notificationId}/read`,{});assert.equal(marked.status,200);assert.equal((await db.notification.findUnique({where:{notificationId:expertReply.notificationId}})).read,true);
 const expertUnread=await db.notification.count({where:{userId:reviewer.userId,read:false}});await api('put','/notifications/read-all',{});
 assert.equal((await api('get','/notifications?limit=2')).body.unreadCount,0);assert.equal(await db.notification.count({where:{userId:reviewer.userId,read:false}}),expertUnread);
 assert.equal((await api('put','/notifications/not-a-uuid/read',{})).status,400);
 });
 await t.test('recent-activity backfill is repeatable and preserves read state',async()=>{
 const source=await readFile(new URL('../../prisma/migrations/202611190017_workflow_notifications/migration.sql',import.meta.url),'utf8');
 const backfill=source.slice(source.indexOf('-- Seed actionable'),source.lastIndexOf('COMMIT;'));
 await sql.query(backfill);const before=await db.notification.count();await sql.query(backfill);assert.equal(await db.notification.count(),before);
 const existing=await db.notification.findFirst({where:{eventKey:`review:${id}:completed`}});assert.ok(existing);await db.notification.delete({where:{notificationId:existing.notificationId}});
 await sql.query(backfill);const restored=await db.notification.findFirst({where:{eventKey:existing.eventKey,userId:existing.userId}});assert.ok(restored);assert.equal(restored.type,'REVIEW_COMPLETED');
 await db.notification.update({where:{notificationId:restored.notificationId},data:{read:true}});await sql.query(backfill);
 assert.equal(await db.notification.count(),before);assert.equal((await db.notification.findUnique({where:{notificationId:restored.notificationId}})).read,true);
 });
 }finally{if(db)await db.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();}
});
