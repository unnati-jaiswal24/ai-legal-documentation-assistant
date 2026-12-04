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
import {createAiRouter} from '../routes/aiRoutes.js';
import {createDraftRouter} from '../routes/draftRoutes.js';
import {intakeChat} from './services/intakeService.js';

const proposal=(fieldKey,value,evidence)=>({fieldKey,value,evidence,confidence:.9});
test('intake creates receipts only for newly supplied changes and rechecks saved answers after inference',{skip:process.env.RUN_DATABASE_TESTS!=='true'&&'Enable RUN_DATABASE_TESTS'},async t=>{
  const schema=`intake_changes_${randomUUID().replaceAll('-','')}`;
  const sql=new pg.Client({connectionString:process.env.DATABASE_URL});await sql.connect();let db;
  try {
    await sql.query(`CREATE SCHEMA "${schema}"`);
    const url=new URL(process.env.DATABASE_URL);url.searchParams.set('schema',schema);
    await promisify(execFile)(process.execPath,['src/scripts/setupDb.js'],{env:{...process.env,DATABASE_URL:url.toString()},cwd:new URL('../../',import.meta.url),timeout:30000});
    db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL},{schema})});
    const owner='00000000-0000-0000-0000-000000000003';
    const draft=await db.draft.create({data:{userId:owner,templateId:1}});
    let proposals=[],gate=null;
    const app=express();app.use(express.json());
    const authenticate=(req,_res,next)=>{req.user={id:owner};next();};
    app.use('/api/ai',createAiRouter({db,authenticate,createIntake:(input,options)=>intakeChat(input,{...options,provider:'ollama',fetchImpl:async()=>{
      const current=structuredClone(proposals);
      if(gate){const hold=gate;gate=null;hold.enter();await hold.wait;}
      return new Response(JSON.stringify({done:true,message:{content:JSON.stringify({fieldSuggestions:current,missingFieldKeys:[],nextQuestion:'Review the details.'})}}));
    }})}));
    app.use('/api/drafts',createDraftRouter({db,authenticate}));
    const api=(method,path,body)=>request(app)[method](`/api/drafts/${draft.draftId}${path}`).send(body);
    const chat=(message,history=[])=>request(app).post('/api/ai/intake-chat').send({draftId:draft.draftId,message,history,consent:true,consentVersion:'ai-consent:v4'});
    const confirm=s=>api('post',`/field-suggestions/${s.suggestionId}/confirm`,{expectedRevision:s.baseAnswerRevision});
    let clientField,feeField;
    await t.test('confirming client, then freelancer, does not create another client receipt',async()=>{
      proposals=[proposal('client_name','Rochona','Client name: Rochona')];
      const first=await chat('Client name: Rochona');assert.equal(first.status,200,first.text);
      const saved=await confirm(first.body.fieldSuggestions[0]);assert.equal(saved.status,200,saved.text);clientField=saved.body.answer.fieldId;
      const before=await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:clientField}}});
      proposals=[proposal('client_name','Rochona','Client name: Rochona'),proposal('freelancer_name','Synthetic Freelancer','Freelancer name: Synthetic Freelancer')];
      const second=await chat('Freelancer name: Synthetic Freelancer',[{role:'user',content:'Client name: Rochona'}]);
      assert.equal(second.status,200,second.text);assert.deepEqual(second.body.fieldSuggestions.map(s=>s.fieldKey),['freelancer_name']);
      assert.equal((await confirm(second.body.fieldSuggestions[0])).status,200);
      assert.deepEqual(await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:clientField}}}),before);
      assert.equal(await db.aiFieldSuggestion.count({where:{draftId:draft.draftId,fieldId:clientField}}),1);
      assert.deepEqual((await api('get','/field-suggestions')).body,[]);
    });
    await t.test('an unchanged repeated value creates no receipt, but a requested correction still does',async()=>{
      proposals=[proposal('client_name','Rochona','Client name: Rochona')];
      const unchanged=await chat('Client name: Rochona');assert.equal(unchanged.status,200,unchanged.text);assert.deepEqual(unchanged.body.fieldSuggestions,[]);
      proposals=[proposal('client_name','Asha','Change client name to Asha')];
      const changed=await chat('Change client name to Asha');assert.equal(changed.status,200,changed.text);assert.equal(changed.body.fieldSuggestions[0].value,'Asha');
      assert.equal((await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:clientField}}})).value,'Rochona');
      assert.equal((await confirm(changed.body.fieldSuggestions[0])).status,200);
      proposals=[proposal('client_name','Rochona','Client name: Rochona'),proposal('fee_amount',75000,'INR 75000')];
      const fee=await chat('The fee is INR 75000',[{role:'user',content:'Client name: Rochona'}]);
      assert.equal(fee.status,200,fee.text);assert.deepEqual(fee.body.fieldSuggestions.map(s=>s.fieldKey),['fee_amount']);feeField=fee.body.fieldSuggestions[0].fieldId;
      assert.equal((await api('put','/values',{values:[{fieldId:feeField,value:'75000.00'}]})).status,200);
      proposals=[proposal('fee_amount',75000,'INR 75000')];
      assert.deepEqual((await chat('The fee is INR 75000')).body.fieldSuggestions,[]);
      assert.deepEqual((await api('get','/field-suggestions')).body,[]);
    });
    await t.test('older redundant pending receipts are hidden on both owned read endpoints',async()=>{
      const run=await db.aiRun.create({data:{feature:'intake',userId:owner,draftId:draft.draftId,provider:'ollama',modelName:'synthetic',promptVersion:'intake:v4',schemaVersion:'intake-output:v2',status:'SUCCEEDED',inputHash:'synthetic'}});
      const row=await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:clientField}}});
      const redundant=await db.aiFieldSuggestion.create({data:{draftId:draft.draftId,fieldId:clientField,aiRunId:run.runId,value:'Asha',confidence:.9,consentVersion:'ai-consent:v4',evidence:'Synthetic historical duplicate',baseAnswerRevision:row.revision}});
      assert.deepEqual((await api('get','/field-suggestions')).body,[]);
      assert.deepEqual((await api('get','')).body.fieldSuggestions,[]);
      assert.equal((await db.aiFieldSuggestion.findUnique({where:{suggestionId:redundant.suggestionId}})).status,'PENDING','reads preserve immutable proposal history');
    });
    await t.test('saving the proposed value in another tab during inference prevents a redundant new receipt',async()=>{
      let enter,release;const entered=new Promise(r=>enter=r),wait=new Promise(r=>release=r);gate={enter,wait};
      proposals=[proposal('fee_amount',90000,'INR 90000')];
      const before=await db.aiFieldSuggestion.count({where:{draftId:draft.draftId,value:'90000'}});
      const inFlight=chat('The fee is INR 90000').then(r=>r);let timer;
      try {
        await Promise.race([entered,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Synthetic inference did not start')),5000);})]);
        assert.equal((await api('put','/values',{values:[{fieldId:feeField,value:'90000'}]})).status,200);
      } finally {clearTimeout(timer);release();}
      const response=await inFlight;assert.equal(response.status,200,response.text);assert.deepEqual(response.body.fieldSuggestions,[]);
      assert.doesNotMatch(response.body.reply_text,/confirm/i);assert.match(response.body.reply_text,/already saved/);
      assert.equal(await db.aiFieldSuggestion.count({where:{draftId:draft.draftId,value:'90000'}}),before);
      const answer=await db.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId:draft.draftId,fieldId:feeField}}});
      assert.equal(answer.value,'90000');assert.equal(answer.source,'USER');
    });
  } finally {if(db)await db.$disconnect();await sql.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await sql.end();}
});
