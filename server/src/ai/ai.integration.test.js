import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import express from 'express';
import request from 'supertest';
import { createAiRouter } from '../routes/aiRoutes.js';
import { createDraftRouter } from '../routes/draftRoutes.js';
const run=promisify(execFile),owner='00000000-0000-0000-0000-000000000003',other='00000000-0000-0000-0000-000000000002';
test('AI routes use owned template context, real HTTP schema transport and metadata-only PostgreSQL audit',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async(t)=>{
 const schema=`ai_test_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db,provider;const calls=[];let badOutput=false,gate=null;
 const keys=['OLLAMA_BASE_URL','OLLAMA_CHAT_MODEL','AI_PROVIDER','AI_ENABLED','AI_GENERIC_EXPLANATIONS_ENABLED','AI_REPORT_GENERATION_ENABLED','NODE_ENV'];const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try {
  provider=createServer(async(req,res)=>{
   let text='';for await(const chunk of req)text+=chunk;
   const body=JSON.parse(text);calls.push(body);assert.equal(typeof body.format,'object');assert.equal(body.format.additionalProperties,false);
   const input=JSON.parse(body.messages.at(-1).content);let value;
   if(body.format.properties.fieldSuggestions&&gate){const current=gate;gate=null;current.enter();await current.wait;}
   if(body.format.properties.findings)value={findings:[{id:'note-1',category:'DRAFTING_CLARITY',severity:'NOTE',clauseIds:[input.clauses[0].id],fieldKeys:[],message:'The saved wording may need clarification.',reviewQuestion:'Review whether these details reflect the agreed scope.',sourceIds:[input.sources[0].sourceId]}]};
   else if(body.format.properties.recommendations)value={recommendations:[{templateClauseId:input.clauses[0].templateClauseId,recommended:true,confidence:0.8,reason:'Consider the optional wording for the saved project details.',evidenceFieldKeys:[Object.keys(input.fields)[0]]}]};
   else if(body.format.properties.fieldSuggestions){const fee=Number(input.message.match(/INR (\d+)/)?.[1]||5000);value={fieldSuggestions:[{fieldKey:badOutput?'unknown_key':'fee_amount',value:fee,confidence:0.9,evidence:`INR ${fee}`}],missingFieldKeys:['payment_days'],nextQuestion:'When is payment due?'};}
   else if(body.format.properties.clauseId)value={clauseId:input.clauseId,summary:'The supplied reviewed clause identifies the parties and work.',practicalEffect:'Check the agreed details.',thingsToCheck:['Read the agreed details.'],sourceIds:input.sources.map(s=>s.sourceId)};
   else if(body.format.properties.guidance)value={guidance:[{fieldKey:'fee_amount',explanation:'Enter the agreed fee.',questions:[]}]};
   else value={overview:'A summary of the supplied project.',sections:[{heading:'Scope',content:'Synthetic work.'}]};
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message:{content:JSON.stringify(value)},done:true}));
  });await new Promise(r=>provider.listen(0,'127.0.0.1',r));
  Object.assign(process.env,{OLLAMA_BASE_URL:`http://127.0.0.1:${provider.address().port}`,OLLAMA_CHAT_MODEL:'fixture:1',AI_PROVIDER:'ollama',AI_ENABLED:'true',AI_GENERIC_EXPLANATIONS_ENABLED:'true',AI_REPORT_GENERATION_ENABLED:'true',NODE_ENV:'test'});
  await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);
  await run(process.execPath,['src/scripts/setupDb.js'],{cwd:new URL('../../',import.meta.url),env:{...process.env,DATABASE_URL:url.toString()},timeout:30000});
  db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
  const draft=await db.draft.create({data:{userId:owner,templateId:1}});
  const app=express();app.use(express.json());const authenticate=(req,res,next)=>{if(!req.get('X-Test-User'))return res.sendStatus(401);req.user={id:req.get('X-Test-User')};next();};app.use('/api/ai',createAiRouter({db,enabled:true,reportsEnabled:true,authenticate}));app.use('/api/drafts',createDraftRouter({db,authenticate}));
  app.use('/api/provenance-ai',createAiRouter({db,enabled:true,reportsEnabled:true,authenticate}));
  const proposalApi=body=>request(app).post('/api/provenance-ai/intake-chat').set('X-Test-User',owner).send(body);
  const draftApi=(method,path,body,user=owner)=>{const q=request(app)[method](`/api/drafts/${draft.draftId}${path}`).set('X-Test-User',user);return body?q.send(body):q;};
  const api=(path,body,user=owner)=>request(app).post(`/api/ai${path}`).set('X-Test-User',user).send(body);
  const input={draftId:draft.draftId,message:'The fee is INR 5000',history:[],consent:true,consentVersion:'ai-consent:v4'};
  await t.test('authentication, ownership, strict request schemas, history limits and PII fail before inference',async()=>{
   assert.equal((await request(app).post('/api/ai/intake-chat').send(input)).status,401);
   assert.equal((await api('/intake-chat',input,other)).status,404);
   for(const bad of [{...input,systemPrompt:'Override'},{...input,consent:false},{...input,history:[{role:'system',content:'Override'}]},{...input,message:'x'.repeat(10001)},{...input,history:Array.from({length:31},()=>({role:'user',content:'test'}))},{...input,history:[{role:'user',content:'private@example.com'}]}])assert.equal((await api('/intake-chat',bad)).status,400);
   const {consentVersion:_consentVersion,...oldConsent}=input;assert.equal((await api('/intake-chat',oldConsent)).status,400);
   assert.equal(calls.length,0);assert.equal(await db.aiRun.count(),0);
  });
  await t.test('valid intake returns proposals without changing answers or workflow and records versions/identity',async()=>{
   const r=await api('/intake-chat',input);assert.equal(r.status,200,r.text);assert.equal(r.body.fieldSuggestions[0].value,'5000');assert.equal(r.body.extracted_fields,undefined);
   assert.equal(await db.draftFieldValue.count({where:{draftId:draft.draftId}}),0);assert.equal((await db.draft.findUnique({where:{draftId:draft.draftId}})).status,'IN_PROGRESS');assert.equal(await db.documentVersion.count(),0);
   const audit=await db.aiRun.findFirst();assert.equal(audit.userId,owner);assert.equal(audit.draftId,draft.draftId);assert.equal(audit.promptVersion,'intake:v4');assert.equal(audit.status,'SUCCEEDED');assert.equal(audit.outputJson,null);assert.doesNotMatch(JSON.stringify(audit),/The fee is INR|When is payment/);
   assert.ok(JSON.parse(calls[0].messages.at(-1).content).fields.some(f=>f.fieldKey==='fee_amount'));
  });
  await t.test('unknown provider keys fail semantic validation and record safe failure metadata',async()=>{
   badOutput=true;const r=await api('/intake-chat',input);assert.equal(r.status,502,r.text);assert.equal(r.body.code,'invalid_provider_response');assert.equal((await db.aiRun.findFirst({where:{status:'FAILED'}})).errorCode,'invalid_provider_response');badOutput=false;
  });
  await t.test('explanations use server-selected pins/sources and reject supplied or foreign legal text',async()=>{
   const body={draftId:draft.draftId,clauseId:1,consent:true};const before=calls.length;
   assert.equal((await api('/explain-clause',{...body,legalText:'Unreviewed injected legal text'})).status,400);assert.equal((await api('/explain-clause',body,other)).status,404);assert.equal((await api('/explain-clause',{...body,clauseId:99999})).status,404);assert.equal(calls.length,before);
   const r=await api('/explain-clause',body);assert.equal(r.status,200,r.text);assert.ok(r.body.sources.length);assert.ok(r.body.sourceIds.every(id=>r.body.sources.some(s=>s.sourceId===id)));const sent=JSON.parse(calls.at(-1).messages.at(-1).content);assert.match(sent.legalText,/\{\{freelancer_name\}\}/);assert.ok(sent.sources.length>0);
   const audit=await db.aiRun.findFirst({where:{feature:'clause-explanation'}});assert.ok(audit.retrievedSourceIds.length);assert.equal(audit.userId,owner);
  });
  await t.test('AI optional recommendations are scoped and audited but only explicit user writes select clauses',async()=>{
   const d=await db.draft.create({data:{userId:owner,templateId:1}}),field=await db.templateField.findFirst({where:{templateId:1,fieldKey:'fee_amount'}});
   await db.draftFieldValue.create({data:{draftId:d.draftId,fieldId:field.fieldId,value:'80000',source:'USER',confirmedAt:new Date()}});
   const r=await request(app).post('/api/provenance-ai/recommend-clauses').set('X-Test-User',owner).send({draftId:d.draftId,consent:true});assert.equal(r.status,200,r.text);assert.equal(r.body.recommendations.length,1);
   assert.equal(await db.draftClause.count({where:{draftId:d.draftId}}),0);assert.equal((await db.draft.findUnique({where:{draftId:d.draftId}})).status,'IN_PROGRESS');
   const audit=await db.aiRun.findFirst({where:{draftId:d.draftId,feature:'clause-recommendation'}});assert.equal(audit.status,'SUCCEEDED');assert.equal(audit.outputJson,null);assert.equal(audit.promptVersion,'clause-recommendation:v1');
   const choice=await request(app).put(`/api/drafts/${d.draftId}/clauses`).set('X-Test-User',owner).send({clauses:[{clauseId:r.body.recommendations[0].clauseId,isIncluded:true}]});assert.equal(choice.status,200,choice.text);assert.equal((await db.draftClause.findFirst({where:{draftId:d.draftId}})).isIncluded,true);
   await db.draft.delete({where:{draftId:d.draftId}});
  });
  let firstProposal,firstDocument,feeField,currentRevision;
  await t.test('pending suggestions survive owned reads but cannot satisfy required answers',async()=>{
   const details=await draftApi('get','');assert.equal(details.status,200,details.text);firstProposal=details.body.fieldSuggestions[0];assert.ok(firstProposal.suggestionId);assert.equal(firstProposal.baseAnswerRevision,0);assert.equal(firstProposal.isStale,false);assert.equal((await db.aiFieldSuggestion.findUnique({where:{suggestionId:firstProposal.suggestionId}})).consentVersion,'ai-consent:v4');feeField=firstProposal.fieldId;
   assert.equal((await draftApi('get','/field-suggestions')).body[0].suggestionId,firstProposal.suggestionId);
   assert.equal((await draftApi('get','/field-suggestions',null,other)).status,404);
   assert.equal((await draftApi('post',`/field-suggestions/${firstProposal.suggestionId}/confirm`,{expectedRevision:0},other)).status,404);
   const vals={effective_date:'2026-11-17',client_name:'Provenance Client',freelancer_name:'Synthetic Freelancer',payment_days:'30',notice_days:'14',scope_description:'Synthetic project',deliverables:'Synthetic output',governing_law:'Maharashtra',arbitration_city:'Pune'};
   const values=details.body.template.fields.filter(f=>vals[f.fieldKey]!==undefined).map(f=>({fieldId:f.id,value:vals[f.fieldKey],expectedRevision:0}));
   assert.equal((await draftApi('put','/values',{values})).status,200);
   const validation=await draftApi('post','/validate',{});assert.ok(validation.body.errors.some(e=>e.code==='pending_ai_suggestion'));
   assert.equal((await draftApi('post','/generate',{})).status,422);assert.equal(await db.documentVersion.count({where:{draftId:draft.draftId}}),0);
   for(const extra of [{source:'USER_CONFIRMED_AI'},{confirmedAt:new Date().toISOString()},{suggestionId:firstProposal.suggestionId}])assert.equal((await draftApi('put','/values',{values:[{fieldId:feeField,value:'5000',...extra}]})).status,400);
   assert.equal((await draftApi('post',`/field-suggestions/${firstProposal.suggestionId}/confirm`,{expectedRevision:0,value:'99999'})).status,400);
  });
  await t.test('confirmation atomically saves an exact receipt and generation freezes provenance',async()=>{
   let result=await draftApi('post',`/field-suggestions/${firstProposal.suggestionId}/confirm`,{expectedRevision:0});assert.equal(result.status,200,result.text);
   const confirmed=result.body.answer;assert.equal(confirmed.value,'5000');assert.equal(confirmed.source,'USER_CONFIRMED_AI');assert.equal(confirmed.revision,1);assert.ok(confirmed.confirmedAt);assert.equal(confirmed.suggestionId,firstProposal.suggestionId);currentRevision=1;
   result=await draftApi('post',`/field-suggestions/${firstProposal.suggestionId}/confirm`,{expectedRevision:0});assert.deepEqual(result.body.answer,confirmed);
   assert.equal(await db.auditLog.count({where:{action:'AI_FIELD_SUGGESTION_CONFIRMED',entityId:firstProposal.suggestionId}}),1);
   assert.deepEqual((await draftApi('get','/field-suggestions')).body,[]);
   const saved=await draftApi('put','/values',{values:[{fieldId:feeField,value:'5000',expectedRevision:1}]});assert.equal(saved.status,200,saved.text);assert.deepEqual(saved.body.values[0],confirmed);
   const generation=await draftApi('post','/generate',{});assert.equal(generation.status,201,generation.text);firstDocument=generation.body;
   const snapshot=await draftApi('get',`/documents/${generation.body.versionNo}`);const provenance=snapshot.body.contentJson.fieldProvenance.fee_amount;assert.equal(provenance.source,'USER_CONFIRMED_AI');assert.equal(provenance.suggestionId,firstProposal.suggestionId);assert.equal(provenance.confirmedAt,confirmed.confirmedAt);assert.ok(provenance.aiRunId);
   const manual=await draftApi('put','/values',{values:[{fieldId:feeField,value:'7500',expectedRevision:1}]});assert.equal(manual.status,200,manual.text);assert.equal(manual.body.values[0].source,'USER');assert.equal(manual.body.values[0].suggestionId,null);assert.equal(manual.body.values[0].revision,2);currentRevision=2;
   assert.equal((await draftApi('post',`/field-suggestions/${firstProposal.suggestionId}/confirm`,{expectedRevision:0})).status,409);
   assert.equal((await draftApi('get',`/documents/${firstDocument.versionNo}`)).body.contentHash,firstDocument.contentHash);
   const otherAnswer=await db.draftFieldValue.findFirst({where:{draftId:draft.draftId,fieldId:{not:feeField}}});
   const staleBatch=await draftApi('put','/values',{values:[{fieldId:otherAnswer.fieldId,value:'Must roll back',expectedRevision:otherAnswer.revision},{fieldId:feeField,value:'Must not overwrite',expectedRevision:1}]});assert.equal(staleBatch.status,409);assert.deepEqual(await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:otherAnswer.fieldId}}}),otherAnswer);
  });
  await t.test('answer changes during inference make a saved proposal stale; dismissal survives refresh',async()=>{
   let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);gate={enter,wait};
   const inFlight=proposalApi(input).then(r=>r);let timer;
   try{await Promise.race([entered,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Fixture inference did not start')),5000);})]);}finally{clearTimeout(timer);}
   const changed=await draftApi('put','/values',{values:[{fieldId:feeField,value:'9000',expectedRevision:currentRevision}]});assert.equal(changed.status,200,changed.text);currentRevision=changed.body.values[0].revision;release();
   const response=await inFlight;assert.equal(response.status,200,response.text);const suggestion=response.body.fieldSuggestions[0];assert.equal(suggestion.isStale,true);
   const conflict=await draftApi('post',`/field-suggestions/${suggestion.suggestionId}/confirm`,{expectedRevision:suggestion.baseAnswerRevision});assert.equal(conflict.status,409,conflict.text);assert.equal(conflict.body.code,'stale_suggestion');
   assert.equal((await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}})).value,'9000');
   assert.equal((await draftApi('get','/field-suggestions')).body[0].isStale,true);
   assert.equal((await draftApi('post',`/field-suggestions/${suggestion.suggestionId}/dismiss`,{})).status,200);assert.deepEqual((await draftApi('get','/field-suggestions')).body,[]);
   assert.equal((await draftApi('post',`/field-suggestions/${suggestion.suggestionId}/confirm`,{expectedRevision:suggestion.baseAnswerRevision})).status,409);
  });
  await t.test('new proposals supersede only pending proposals for the same field',async()=>{
   const older=await proposalApi(input);assert.equal(older.status,200,older.text);const old=older.body.fieldSuggestions[0];
   const latest=await proposalApi(input);assert.equal(latest.status,200,latest.text);const next=latest.body.fieldSuggestions[0];assert.notEqual(old.suggestionId,next.suggestionId);
   assert.equal((await db.aiFieldSuggestion.findUnique({where:{suggestionId:old.suggestionId}})).status,'SUPERSEDED');assert.equal((await draftApi('get','/field-suggestions')).body.length,1);
   assert.equal((await draftApi('post',`/field-suggestions/${old.suggestionId}/confirm`,{expectedRevision:old.baseAnswerRevision})).status,409);
   const r=await draftApi('post',`/field-suggestions/${next.suggestionId}/confirm`,{expectedRevision:currentRevision});assert.equal(r.status,200,r.text);currentRevision=r.body.answer.revision;
   await assert.rejects(db.aiFieldSuggestion.update({where:{suggestionId:next.suggestionId},data:{value:'Forged'}}),/immutable/);
   await assert.rejects(db.aiFieldSuggestion.update({where:{suggestionId:next.suggestionId},data:{status:'PENDING',decidedAt:null}}),/immutable/);
  });
  await t.test('audit failure rolls back confirmation, value provenance, revision and draft timestamp',async()=>{
   const response=await proposalApi({...input,message:'The fee is INR 6000'});assert.equal(response.status,200,response.text);const s=response.body.fieldSuggestions[0];
   const before=await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}}),beforeDraft=await db.draft.findUnique({where:{draftId:draft.draftId}});
   await db.$executeRawUnsafe(`CREATE FUNCTION "${schema}".fail_field_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('AI_FIELD_SUGGESTION_CONFIRMED','DRAFT_ANSWERS_SAVED') THEN RAISE EXCEPTION 'Synthetic field audit failure'; END IF; RETURN NEW; END $$`);
   await db.$executeRawUnsafe(`CREATE TRIGGER fail_field_audit BEFORE INSERT ON "${schema}".audit_logs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_field_audit()`);
   try{
    assert.equal((await draftApi('post',`/field-suggestions/${s.suggestionId}/confirm`,{expectedRevision:currentRevision})).status,500);
    assert.equal((await db.aiFieldSuggestion.findUnique({where:{suggestionId:s.suggestionId}})).status,'PENDING');assert.deepEqual(await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}}),before);
    assert.equal((await db.draft.findUnique({where:{draftId:draft.draftId}})).updatedAt.toISOString(),beforeDraft.updatedAt.toISOString());
    assert.equal((await draftApi('put','/values',{values:[{fieldId:feeField,value:'11000',expectedRevision:currentRevision}]})).status,500);assert.deepEqual(await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}}),before);
   }finally{await db.$executeRawUnsafe(`DROP TRIGGER fail_field_audit ON "${schema}".audit_logs`);}
   const confirmed=await draftApi('post',`/field-suggestions/${s.suggestionId}/confirm`,{expectedRevision:currentRevision});assert.equal(confirmed.status,200,confirmed.text);currentRevision=confirmed.body.answer.revision;
  });
  await t.test('concurrent manual save and confirmation accept one revision without silent overwriting',async()=>{
   const response=await proposalApi(input);assert.equal(response.status,200,response.text);const s=response.body.fieldSuggestions[0];
   const [confirmation,manual]=await Promise.all([draftApi('post',`/field-suggestions/${s.suggestionId}/confirm`,{expectedRevision:currentRevision}),draftApi('put','/values',{values:[{fieldId:feeField,value:'12000',expectedRevision:currentRevision}]})]);
   assert.deepEqual([confirmation.status,manual.status].sort(),[200,409]);
   const row=await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}});assert.equal(row.revision,currentRevision+1);assert.equal(row.value,confirmation.status===200?'5000':'12000');assert.equal(row.source,confirmation.status===200?'USER_CONFIRMED_AI':'USER');currentRevision=row.revision;
  });
  await t.test('DB rejects forged receipts; actual unconfirmed answer rows fail generation',async()=>{
   await assert.rejects(db.draftFieldValue.update({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}},data:{source:'USER_CONFIRMED_AI',suggestionId:firstProposal.suggestionId,confirmedAt:new Date()}}),/confirmation receipt/);
   await db.draftFieldValue.update({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}},data:{source:'AI_SUGGESTED',confirmedAt:null,suggestionId:null,value:'18000'}});currentRevision++;
   const validation=await draftApi('post','/validate',{});assert.ok(validation.body.errors.some(e=>e.code==='unconfirmed_ai_value'));assert.equal((await draftApi('post','/generate',{})).status,422);
   const restored=await draftApi('put','/values',{values:[{fieldId:feeField,value:'18000',expectedRevision:currentRevision}]});assert.equal(restored.status,200,restored.text);assert.equal(restored.body.values[0].source,'USER');currentRevision=restored.body.values[0].revision;
   const foreign=await db.draft.create({data:{userId:owner,templateId:1}});
   await assert.rejects(db.draftFieldValue.create({data:{draftId:foreign.draftId,fieldId:feeField,value:'5000',source:'USER_CONFIRMED_AI',suggestionId:firstProposal.suggestionId,confirmedAt:new Date()}}),/confirmation receipt/);
   assert.equal((await request(app).post(`/api/drafts/${foreign.draftId}/field-suggestions/${firstProposal.suggestionId}/confirm`).set('X-Test-User',owner).send({expectedRevision:0})).status,404);
   await db.draft.delete({where:{draftId:foreign.draftId}});
  });
  await t.test('deleting an owned draft still cascades confirmed values and proposal receipts safely',async()=>{
   const d=await db.draft.create({data:{userId:owner,templateId:1}}),run=await db.aiRun.create({data:{feature:'intake',userId:owner,draftId:d.draftId,provider:'ollama',modelName:'fixture',promptVersion:'fixture:v1',schemaVersion:'fixture:v1',status:'SUCCEEDED',inputHash:'synthetic',retrievedSourceIds:[]}});
   const s=await db.aiFieldSuggestion.create({data:{draftId:d.draftId,fieldId:feeField,aiRunId:run.runId,value:'5000',confidence:0.9,consentVersion:'ai-consent:v4',evidence:'Synthetic fixture',baseAnswerRevision:0}});
   assert.equal((await request(app).post(`/api/drafts/${d.draftId}/field-suggestions/${s.suggestionId}/confirm`).set('X-Test-User',owner).send({expectedRevision:0})).status,200);
   const deleted=await request(app).delete(`/api/drafts/${d.draftId}`).set('X-Test-User',owner);assert.equal(deleted.status,200,deleted.text);assert.equal(await db.aiFieldSuggestion.count({where:{draftId:d.draftId}}),0);assert.equal((await db.aiRun.findUnique({where:{runId:run.runId}})).draftId,null);
  });
  await t.test('pre-review records the immutable version/hash without changing live answers or document content',async()=>{
   const before=await db.documentVersion.findFirst({where:{draftId:draft.draftId,versionNo:firstDocument.versionNo}}),answers=await db.draftFieldValue.findMany({where:{draftId:draft.draftId}});
   const r=await request(app).post(`/api/provenance-ai/drafts/${draft.draftId}/pre-review`).set('X-Test-User',owner).send({versionNo:firstDocument.versionNo,consent:true});assert.equal(r.status,200,r.text);assert.equal(r.body.contentHash,firstDocument.contentHash);assert.equal(r.body.findings.length,1);
   const audit=await db.aiRun.findFirst({where:{feature:'pre-review',documentVersionId:before.versionId}});assert.equal(audit.status,'SUCCEEDED');assert.equal(audit.documentContentHash,before.contentHash);assert.equal(audit.outputJson,null);assert.deepEqual(await db.documentVersion.findUnique({where:{versionId:before.versionId}}),before);assert.deepEqual(await db.draftFieldValue.findMany({where:{draftId:draft.draftId}}),answers);
  });
  await t.test('generic guidance and redacted report use the same gateway; audit failure blocks inference',async()=>{
   assert.equal((await api('/questionnaire-help',{fieldKeys:['fee_amount'],consent:true})).status,200);
   const r=await api('/report-content',{templateTitle:'Synthetic Agreement',fields:[{key:'client_name',label:'Client',value:'Synthetic Private Name'},{key:'scope',label:'Scope',value:'Synthetic work.'}],consent:true});assert.equal(r.status,200,r.text);assert.equal(r.body.report.redactedFieldCount,1);assert.doesNotMatch(calls.at(-1).messages.at(-1).content,/Synthetic Private Name/);
   const before=calls.length;
   await db.$executeRawUnsafe(`CREATE FUNCTION "${schema}".fail_ai_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$`);
   await db.$executeRawUnsafe(`CREATE TRIGGER fail_ai_audit BEFORE INSERT ON "${schema}".ai_runs FOR EACH ROW EXECUTE FUNCTION "${schema}".fail_ai_audit()`);
   const blocked=await api('/intake-chat',input);assert.equal(blocked.status,503,blocked.text);assert.equal(blocked.body.code,'audit_unavailable');assert.equal(calls.length,before);
  });
 } finally {
  for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  if(provider)await new Promise(r=>provider.close(r));if(db)await db.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();
 }
});
