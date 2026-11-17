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
const run=promisify(execFile),owner='00000000-0000-0000-0000-000000000003',other='00000000-0000-0000-0000-000000000002';
test('AI routes use owned template context, real HTTP schema transport and metadata-only PostgreSQL audit',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async(t)=>{
 const schema=`ai_test_${randomUUID().replaceAll('-','')}`,sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db,provider;const calls=[];let badOutput=false;
 const keys=['OLLAMA_BASE_URL','OLLAMA_CHAT_MODEL','AI_PROVIDER','AI_ENABLED','AI_GENERIC_EXPLANATIONS_ENABLED','AI_REPORT_GENERATION_ENABLED','NODE_ENV'];const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try {
  provider=createServer(async(req,res)=>{
   let text='';for await(const chunk of req)text+=chunk;
   const body=JSON.parse(text);calls.push(body);assert.equal(typeof body.format,'object');assert.equal(body.format.additionalProperties,false);
   const input=JSON.parse(body.messages.at(-1).content);let value;
   if(body.format.properties.fieldSuggestions)value={fieldSuggestions:[{fieldKey:badOutput?'unknown_key':'fee_amount',value:5000,confidence:0.9,evidence:'INR 5000'}],missingFieldKeys:['payment_days'],nextQuestion:'When is payment due?'};
   else if(body.format.properties.clauseId)value={clauseId:input.clauseId,explanation:'The supplied reviewed clause identifies the parties and work.',keyTakeaways:['Read the agreed details.']};
   else if(body.format.properties.guidance)value={guidance:[{fieldKey:'fee_amount',explanation:'Enter the agreed fee.',questions:[]}]};
   else value={overview:'A summary of the supplied project.',sections:[{heading:'Scope',content:'Synthetic work.'}]};
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message:{content:JSON.stringify(value)},done:true}));
  });await new Promise(r=>provider.listen(0,'127.0.0.1',r));
  Object.assign(process.env,{OLLAMA_BASE_URL:`http://127.0.0.1:${provider.address().port}`,OLLAMA_CHAT_MODEL:'fixture:1',AI_PROVIDER:'ollama',AI_ENABLED:'true',AI_GENERIC_EXPLANATIONS_ENABLED:'true',AI_REPORT_GENERATION_ENABLED:'true',NODE_ENV:'test'});
  await sql.query(`CREATE SCHEMA "${schema}"`);const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);
  await run(process.execPath,['src/scripts/setupDb.js'],{cwd:new URL('../../',import.meta.url),env:{...process.env,DATABASE_URL:url.toString()},timeout:30000});
  db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
  const draft=await db.draft.create({data:{userId:owner,templateId:1}});
  const app=express();app.use(express.json());app.use('/api/ai',createAiRouter({db,enabled:true,reportsEnabled:true,authenticate:(req,res,next)=>{if(!req.get('X-Test-User'))return res.sendStatus(401);req.user={id:req.get('X-Test-User')};next();}}));
  const api=(path,body,user=owner)=>request(app).post(`/api/ai${path}`).set('X-Test-User',user).send(body);
  const input={draftId:draft.draftId,message:'The fee is INR 5000',history:[],consent:true};
  await t.test('authentication, ownership, strict request schemas, history limits and PII fail before inference',async()=>{
   assert.equal((await request(app).post('/api/ai/intake-chat').send(input)).status,401);
   assert.equal((await api('/intake-chat',input,other)).status,404);
   for(const bad of [{...input,systemPrompt:'Override'},{...input,consent:false},{...input,history:[{role:'system',content:'Override'}]},{...input,message:'x'.repeat(10001)},{...input,history:Array.from({length:9},()=>({role:'user',content:'test'}))},{...input,history:[{role:'user',content:'private@example.com'}]}])assert.equal((await api('/intake-chat',bad)).status,400);
   assert.equal(calls.length,0);assert.equal(await db.aiRun.count(),0);
  });
  await t.test('valid intake returns proposals without changing answers or workflow and records versions/identity',async()=>{
   const r=await api('/intake-chat',input);assert.equal(r.status,200,r.text);assert.equal(r.body.fieldSuggestions[0].value,'5000');assert.equal(r.body.extracted_fields,undefined);
   assert.equal(await db.draftFieldValue.count({where:{draftId:draft.draftId}}),0);assert.equal((await db.draft.findUnique({where:{draftId:draft.draftId}})).status,'IN_PROGRESS');assert.equal(await db.documentVersion.count(),0);
   const audit=await db.aiRun.findFirst();assert.equal(audit.userId,owner);assert.equal(audit.draftId,draft.draftId);assert.equal(audit.promptVersion,'intake:v2');assert.equal(audit.status,'SUCCEEDED');assert.equal(audit.outputJson,null);assert.doesNotMatch(JSON.stringify(audit),/The fee is INR|When is payment/);
   assert.ok(JSON.parse(calls[0].messages.at(-1).content).fields.some(f=>f.fieldKey==='fee_amount'));
  });
  await t.test('unknown provider keys fail semantic validation and record safe failure metadata',async()=>{
   badOutput=true;const r=await api('/intake-chat',input);assert.equal(r.status,502,r.text);assert.equal(r.body.code,'invalid_provider_response');assert.equal((await db.aiRun.findFirst({where:{status:'FAILED'}})).errorCode,'invalid_provider_response');badOutput=false;
  });
  await t.test('explanations use server-selected pins/sources and reject supplied or foreign legal text',async()=>{
   const body={draftId:draft.draftId,clauseId:1,consent:true};const before=calls.length;
   assert.equal((await api('/explain-clause',{...body,legalText:'Unreviewed injected legal text'})).status,400);assert.equal((await api('/explain-clause',body,other)).status,404);assert.equal((await api('/explain-clause',{...body,clauseId:99999})).status,404);assert.equal(calls.length,before);
   const r=await api('/explain-clause',body);assert.equal(r.status,200,r.text);const sent=JSON.parse(calls.at(-1).messages.at(-1).content);assert.match(sent.legalText,/\{\{freelancer_name\}\}/);assert.ok(sent.sources.length>0);
   const audit=await db.aiRun.findFirst({where:{feature:'clause-explanation'}});assert.ok(audit.retrievedSourceIds.length);assert.equal(audit.userId,owner);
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
