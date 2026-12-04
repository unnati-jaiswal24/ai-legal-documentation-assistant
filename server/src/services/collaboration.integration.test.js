import 'dotenv/config';
import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {readFile} from 'node:fs/promises';
import pg from 'pg';import {PrismaClient} from '@prisma/client';import {PrismaPg} from '@prisma/adapter-pg';import express from 'express';import request from 'supertest';
import {createReviewRouter} from '../routes/reviewRoutes.js';import {createConsultationRouter} from '../routes/consultationRoutes.js';import {saveDraftAnswers} from './fieldProvenanceService.js';import {generateDocumentVersion} from './documentExportService.js';import {deleteUserAccount} from './userAdministrationService.js';
const run=promisify(execFile),owner='00000000-0000-0000-0000-000000000003',other='00000000-0000-0000-0000-000000000002';
test('document relationships retain expert continuity, isolate handovers, and revoke access atomically',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async t=>{
 const schema=`collab_test_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db;
 try{await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);await run(process.execPath,['src/scripts/setupDb.js'],{cwd:new URL('../../',import.meta.url),env:{...process.env,DATABASE_URL:url.toString()},timeout:30000});db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
 const role=await db.role.findUnique({where:{roleName:'EXPERT'}}),experts=[];
 for(let i=0;i<2;i++)experts.push(await db.user.create({data:{fullName:`Synthetic Collaboration Expert ${i}`,email:`connection${i}@synthetic.invalid`,passwordHash:'fixture',userRoles:{create:{roleId:role.roleId}},expert:{create:{verificationStatus:'VERIFIED'}},studentProfile:{create:{verificationStatus:'VERIFIED'}}},include:{expert:true,studentProfile:true}}));
 const [a,b]=experts,users={[owner]:{id:owner,roles:['CLIENT']},[other]:{id:other,roles:['CLIENT']},...Object.fromEntries(experts.map(e=>[e.userId,{id:e.userId,roles:['EXPERT']}]))};
 const auth=(req,res,next)=>{req.user=users[req.get('X-User')];req.user?next():res.sendStatus(401);},app=express();app.use(express.json());app.use('/api',createReviewRouter({db,authenticate:auth}),createConsultationRouter({db,authenticate:auth}));
 const api=(method,path,body,user=owner)=>{const q=request(app)[method](`/api${path}`).set('X-User',user);return body?q.send(body):q;};
 const fields=await db.templateField.findMany({where:{templateId:1}}),vals={effective_date:'2026-11-20',client_name:'Synthetic Client',freelancer_name:'Synthetic Freelancer',fee_amount:'45000',payment_days:'15',notice_days:'14',scope_description:'Synthetic software project',deliverables:'Synthetic deliverables',governing_law:'Maharashtra',arbitration_city:'Pune'};
 const draft=await db.draft.create({data:{userId:owner,templateId:1}}),id=draft.draftId;await saveDraftAnswers(id,owner,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});const version=await generateDocumentVersion(id,owner,{db});let r,c,chat;
 const connection=async()=>{const res=await api('get',`/drafts/${id}/collaboration`);assert.equal(res.status,200,res.text);return res.body.current;};
 const act=(action,current,user=owner,extra={})=>api('post',`/collaborations/${current.id}/actions`,{action,expectedRevision:current.revision,confirm:true,...extra},user);
 await t.test('first review invites an expert; acceptance opens exactly one document chat',async()=>{
  assert.equal((await api('post','/consultations',{draftId:id,query:'Before connection'})).status,409);
  const res=await api('post','/review-requests',{draftId:id,versionNo:1,reviewerId:a.studentProfile.studentId,description:'Check the payment terms'});assert.equal(res.status,201,res.text);r=res.body;c=await connection();chat=c.chatId;assert.equal(c.status,'PENDING');assert.equal(r.roundNo,1);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'Too early'})).status,409);
  assert.equal((await api('put',`/review-requests/${r.id}`,{status:'accepted'},a.userId)).status,200);c=await connection();assert.equal(c.status,'ACTIVE');
  assert.equal((await api('get',`/drafts/${id}/collaboration`,null,other)).status,404);
 });
 await t.test('chat is idempotent, version-context aware and isolated from unrelated accounts',async()=>{
  const payload={messageText:'Please clarify the payment window.',clientMessageId:randomUUID(),reviewRequestId:r.id};
  const first=await api('post',`/consultations/${chat}/messages`,payload);assert.equal(first.status,201,first.text);assert.equal(first.body.versionNo,1);const second=await api('post',`/consultations/${chat}/messages`,payload);assert.equal(first.body.id,second.body.id);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{...payload,messageText:'Changed text'})).status,409);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'Unauthorized'},other)).status,404);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'Foreign reference',reviewRequestId:randomUUID()})).status,400);
 });
 await t.test('pause stops formal review work, retains chat and permits only the pausing participant to resume',async()=>{
  assert.equal((await act('pause',c,a.userId,{note:'Back tomorrow'})).status,200);const paused=await connection();assert.equal(paused.status,'PAUSED');
  assert.equal((await act('resume',paused)).status,409);assert.equal((await act('pause',c,a.userId)).body.code,'stale_collaboration');
  assert.equal((await api('post',`/review-requests/${r.id}/annotations`,{clauseId:1,annotationType:'COMMENT',comment:'Blocked while paused'},a.userId)).status,409);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'I can wait.'})).status,201);
  assert.equal((await act('resume',paused,a.userId)).status,200);c=await connection();
 });
 await t.test('completed feedback is preserved and subsequent rounds default to the same expert even if unavailable for new clients',async()=>{
  const detail=await api('get',`/review-requests/${r.id}`,null,a.userId);const clauseId=detail.body.version.contentJson.clauses[0].id;
  assert.equal((await api('post',`/review-requests/${r.id}/annotations`,{clauseId,annotationType:'QUESTION',comment:'Please clarify scope.'},a.userId)).status,201);
  assert.equal((await api('put',`/review-requests/${r.id}`,{status:'completed',summary:'Clarify scope before the next review.',outcome:'CHANGES_REQUESTED'},a.userId)).status,200);
  await db.expert.update({where:{expertId:a.expert.expertId},data:{isAvailable:false}});
  assert.equal((await api('post','/review-requests',{draftId:id,versionNo:1,reviewerId:b.studentProfile.studentId,description:'Try another expert without changing connection'})).status,409);
  const next=await api('post','/review-requests',{draftId:id,versionNo:1,description:'Updated review instructions'});assert.equal(next.status,201,next.text);assert.equal(next.body.studentId,a.studentProfile.studentId);assert.equal(next.body.roundNo,2);
  assert.equal(await db.consultation.count({where:{draftId:id,mergedIntoId:null}}),1);
 });
 await t.test('handover requires confirmation, interrupts unfinished rounds, and revokes all former expert access',async()=>{
  assert.equal((await api('post',`/collaborations/${c.id}/actions`,{action:'change',expectedRevision:c.revision})).status,400);
  assert.equal((await act('change',c)).status,200);const ended=await connection();assert.equal(ended.status,'NEEDS_REPLACEMENT');
  const rounds=await db.reviewRequest.findMany({where:{draftId:id},orderBy:{roundNo:'asc'}});assert.equal(rounds[0].status,'completed');assert.equal(rounds[1].status,'interrupted');assert.equal((await db.draft.findUnique({where:{draftId:id}})).status,'GENERATED');
  assert.equal((await api('get',`/review-requests/${r.id}`,null,a.userId)).status,404);assert.deepEqual((await api('get','/consultations',null,a.userId)).body,[]);
  assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'Former expert write'},a.userId)).status,404);assert.equal((await api('post',`/consultations/${chat}/messages`,{messageText:'Owner old chat write'})).status,409);
  assert.equal((await db.documentVersion.findUnique({where:{versionId:version.id}})).contentHash,version.contentHash);
 });
 let replacement;
 await t.test('replacement receives a fresh chat and only client-approved completed formal feedback',async()=>{
  const invited=await api('post',`/drafts/${id}/collaboration`,{expertId:b.expert.expertId,shareFeedback:true,handoverSummary:'Please continue with the scope question.'});assert.equal(invited.status,201,invited.text);replacement=await connection();assert.notEqual(replacement.chatId,chat);assert.equal(replacement.handoverFeedback.length,1);assert.equal(replacement.handoverFeedback[0].comments.length,1);
  const conversations=(await api('get','/consultations',null,b.userId)).body;assert.equal(conversations.length,1);assert.equal(conversations[0].messages.length,0);assert.equal(conversations[0].collaboration.handoverSummary,'Please continue with the scope question.');assert.equal(conversations[0].collaboration.handoverNote,null);
  assert.equal((await act('accept',replacement,b.userId)).status,200);replacement=await connection();assert.equal((await api('post','/review-requests',{draftId:id,versionNo:1,description:'Continue scope review'})).status,201);
 });
 await t.test('expert leaving preserves history; sharing is opt-in for the next replacement',async()=>{
  assert.equal((await act('leave',replacement,b.userId,{note:'I cannot continue after this week.'})).status,200);const ended=await connection();assert.equal(ended.handoverNote,'I cannot continue after this week.');
  await db.expert.update({where:{expertId:a.expert.expertId},data:{isAvailable:true}});
  const res=await api('post',`/drafts/${id}/collaboration`,{expertId:a.expert.expertId});assert.equal(res.status,201,res.text);assert.deepEqual(res.body.handoverFeedback,[]);assert.equal(res.body.handoverSummary,null);assert.equal(res.body.handoverNote,null);
  c=await connection();assert.equal((await act('accept',c,a.userId)).status,200);c=await connection();
 });
 await t.test('concurrent chat and handover serialize without writes after access is revoked',async()=>{
  const [sent,ended]=await Promise.all([api('post',`/consultations/${c.chatId}/messages`,{messageText:'Concurrent synthetic message'},a.userId),act('change',c)]);assert.equal(ended.status,200,ended.text);assert.ok([201,404].includes(sent.status),sent.text);
  assert.equal((await api('post',`/consultations/${c.chatId}/messages`,{messageText:'Late write'},a.userId)).status,404);
 });
 await t.test('completion racing with reassignment either preserves submitted feedback or rejects the former expert',async()=>{
  const invited=await api('post',`/drafts/${id}/collaboration`,{expertId:b.expert.expertId});assert.equal(invited.status,201,invited.text);let current=await connection();assert.equal((await act('accept',current,b.userId)).status,200);current=await connection();
  const res=await api('post','/review-requests',{draftId:id,versionNo:1,description:'A synthetic concurrent review'});assert.equal(res.status,201,res.text);assert.equal((await api('put',`/review-requests/${res.body.id}`,{status:'accepted'},b.userId)).status,200);
  const [completed,ended]=await Promise.all([api('put',`/review-requests/${res.body.id}`,{status:'completed',summary:'Concurrent submitted feedback.',outcome:'CHANGES_REQUESTED'},b.userId),act('change',current)]);assert.equal(ended.status,200,ended.text);assert.ok([200,404,409].includes(completed.status),completed.text);
  const saved=await db.reviewRequest.findUnique({where:{requestId:res.body.id},include:{review:true}});assert.equal(saved.status,completed.status===200?'completed':'interrupted');assert.equal(!!saved.review,completed.status===200);assert.equal((await api('get',`/review-requests/${res.body.id}`,null,b.userId)).status,404);
 });
 await t.test('audit failure rolls back handover, review interruption and access revocation together',async()=>{
  const res=await api('post',`/drafts/${id}/collaboration`,{expertId:b.expert.expertId});assert.equal(res.status,201,res.text);const current=await connection();
  await db.$executeRawUnsafe(`CREATE FUNCTION "${schema}".fail_handover_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='COLLABORATION_ENDED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER fail_handover_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_handover_audit()`);
  try{assert.equal((await act('change',current)).status,500);assert.equal((await connection()).status,'PENDING');}finally{await db.$executeRawUnsafe(`DROP TRIGGER fail_handover_audit ON "${schema}".audit_logs`);}
 });
 await t.test('account deletion ends a live assignment and retains immutable versions and formal review history',async()=>{
  const admin=await db.user.findUnique({where:{email:'admin@saraldocs.in'}});
  await deleteUserAccount(admin.userId,b.userId,{confirmEmail:b.email},{db});assert.equal((await connection()).status,'NEEDS_REPLACEMENT');assert.equal((await db.documentVersion.findUnique({where:{versionId:version.id}})).contentHash,version.contentHash);assert.equal(await db.review.count({where:{requestId:r.id}}),1);
 });
 await t.test('upgrade merges legacy conversations, retains old chat aliases and mirrors review replies without changing snapshots',async()=>{
  const legacy=await db.draft.create({data:{userId:owner,templateId:1}});await saveDraftAnswers(legacy.draftId,owner,{values:fields.filter(f=>Object.hasOwn(vals,f.fieldKey)).map(f=>({fieldId:f.fieldId,value:vals[f.fieldKey]}))},{db});const saved=await generateDocumentVersion(legacy.draftId,owner,{db});
  const chats=[];for(let i=0;i<2;i++)chats.push(await db.consultation.create({data:{draftId:legacy.draftId,expertId:a.expert.expertId,status:'ANSWERED',messages:{create:{senderUserId:owner,messageText:`Legacy chat ${i}`}}}}));
  const old=await db.reviewRequest.create({data:{draftId:legacy.draftId,clientId:owner,studentId:a.studentProfile.studentId,documentVersionId:saved.id,contentHash:saved.contentHash,status:'completed',documentTitle:'Legacy agreement',description:'Legacy review',review:{create:{studentId:a.studentProfile.studentId,summary:'Legacy formal feedback'}}}});
  await db.reviewMessage.create({data:{requestId:old.requestId,senderUserId:owner,body:'Legacy review reply',clientMessageId:randomUUID()}});
  await sql.query(`SET search_path TO "${schema}"`);
  await sql.query(`DROP TRIGGER validate_collaboration_review ON review_requests; DROP FUNCTION validate_collaboration_review(); DROP TRIGGER protect_collaboration_identity ON document_collaborations; DROP FUNCTION protect_collaboration_identity(); ALTER TABLE consultation_messages DROP COLUMN client_message_id, DROP COLUMN review_request_id, DROP COLUMN document_version_no, DROP COLUMN source_review_message_id; ALTER TABLE review_requests DROP COLUMN collaboration_id, DROP COLUMN round_no; ALTER TABLE consultations DROP COLUMN collaboration_id, DROP COLUMN merged_into_id; DROP TABLE document_collaborations;`);
  await sql.query(await readFile(new URL('../../prisma/migrations/202611200018_document_collaborations/migration.sql',import.meta.url),'utf8'));
  const migrated=await db.documentCollaboration.findFirst({where:{draftId:legacy.draftId}});assert.equal(migrated.status,'ACTIVE');const primary=await db.consultation.findUnique({where:{consultationId:chats[0].consultationId},include:{messages:true}});assert.equal(primary.collaborationId,migrated.collaborationId);assert.equal(primary.messages.length,3);
  assert.equal((await db.consultation.findUnique({where:{consultationId:chats[1].consultationId}})).mergedIntoId,primary.consultationId);assert.equal((await db.reviewRequest.findUnique({where:{requestId:old.requestId}})).collaborationId,migrated.collaborationId);assert.equal((await db.documentVersion.findUnique({where:{versionId:saved.id}})).contentHash,saved.contentHash);
  const reply=await api('post',`/consultations/${chats[1].consultationId}/messages`,{messageText:'An old URL still reaches the merged chat.'});assert.equal(reply.status,201,reply.text);assert.equal(reply.body.consultationId,primary.consultationId);
 });
 }finally{await db?.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();}
});
