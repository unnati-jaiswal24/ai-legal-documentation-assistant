import test from 'node:test';import assert from 'node:assert/strict';
import express from 'express';import request from 'supertest';
import { memoryDatabase,draftId,ownerId,otherId } from '../../services/fixtures/agreementFixture.js';
import { generateDocumentVersion } from '../../services/documentExportService.js';
import { preReviewVersion,checkSavedVersion } from './preReviewService.js';
import { createAiRouter } from '../../routes/aiRoutes.js';
async function fixture(){const {db,state}=memoryDatabase();state.draft.template.states=[{stateCode:'MH'}];db.template={findUnique:async()=>structuredClone(state.draft.template)};db.preReviewResult={create:async()=>({})};const runs=[];db.aiRun={create:async({data})=>{runs.push(data);return {runId:'run'};},update:async()=>({})};await generateDocumentVersion(draftId,ownerId,{db});return {db,state,runs};}
const finding={id:'note-1',category:'PAYMENT',severity:'NOTE',clauseIds:[4],fieldKeys:['fee_amount'],message:'The saved wording may need clarification.',reviewQuestion:'Review whether the payment details reflect the agreed scope.',sourceIds:['D1:C4']};
function provider(output,observe=()=>{}){return async(_url,o)=>{observe(JSON.parse(o.body));return new Response(JSON.stringify({done:true,message:{content:JSON.stringify(output)}}));};}
test('pre-review binds to an owned immutable version, redacts parties and records version audit without writes',async()=>{
 const {db,state,runs}=await fixture(),before=structuredClone(state.versions[0]);let sent;
 state.draft.fieldValues[0].value='Changed current answer';
 const r=await preReviewVersion({draftId,versionNo:1,userId:ownerId,consent:true},{db,fetchImpl:provider({findings:[finding]},b=>sent=JSON.parse(b.messages.at(-1).content))});
 assert.equal(r.status,'ready');assert.equal(r.contentHash,before.contentHash);assert.equal(r.versionId,1);assert.deepEqual(state.versions[0],before);assert.equal(state.draft.fieldValues[0].value,'Changed current answer');assert.doesNotMatch(JSON.stringify(sent),/Example Client|Example Freelancer|Changed current answer/);assert.equal(runs[0].documentVersionId,1);assert.equal(runs[0].documentContentHash,before.contentHash);assert.equal(runs[0].outputJson,undefined);
});
test('deterministic snapshot checks reject missing fields, duplicate clauses, invalid provenance/dates and numeric conflicts without inference',async()=>{
 const {db,state,runs}=await fixture(),s=state.versions[0].contentJson,t=state.draft.template;
 const bad=structuredClone(s);delete bad.fields.fee_amount;assert.equal(checkSavedVersion(bad,t).isValid,false);
 const duplicate=structuredClone(s);duplicate.clauses.push(duplicate.clauses[0]);assert.ok(checkSavedVersion(duplicate,t).errors.some(e=>e.includes('Duplicate')));
 const invalid=structuredClone(s);invalid.fieldProvenance.fee_amount={source:'USER_CONFIRMED_AI',confirmedAt:null,suggestionId:null,aiRunId:null};assert.ok(checkSavedVersion(invalid,t).errors.some(e=>e.includes('provenance')));
 const date=structuredClone(s);date.fields.effective_date='2026-02-30';assert.ok(checkSavedVersion(date,t).errors.some(e=>e.includes('calendar date')));
 const numeric=structuredClone(s);numeric.fields.deposit_amount='90000';assert.ok(checkSavedVersion(numeric,t).errors.some(e=>e.includes('deposit')));
 // Current template metadata corruption makes the saved text unverifiable; no model may repair it.
 state.draft.template.fields.push({fieldId:90,fieldKey:'missing_new_field',dataType:'text',isRequired:true,labels:[],options:[]});
 const r=await preReviewVersion({draftId,versionNo:1,userId:ownerId,consent:true},{db,fetchImpl:()=>assert.fail('No inference on failed checks')});assert.equal(r.status,'blocked');assert.equal(runs.length,0);
});
test('pre-review rejects invented findings anchors, citations and definitive judgments',async()=>{
 const {db}=await fixture();
 for(const patch of [{clauseIds:[999]},{fieldKeys:['unknown']},{sourceIds:['invented']},{severity:'APPROVED'},{message:'This agreement is illegal.'},{message:'See https://invented.example'},{reviewQuestion:'This is enforceable.'}]){const r=await preReviewVersion({draftId,versionNo:1,userId:ownerId,consent:true},{db,fetchImpl:provider({findings:[{...finding,...patch}]})});assert.equal(r.status,'unavailable',JSON.stringify(patch));assert.equal(r.findings,undefined);}
 const r=await preReviewVersion({draftId,versionNo:1,userId:ownerId,consent:true},{db,fetchImpl:provider({findings:[]})});assert.equal(r.status,'ready');assert.deepEqual(r.findings,[]);
});
test('pre-review API enforces authentication, ownership, exact saved-version input and legacy integrity failures',async()=>{
 const {db,state}=await fixture();let calls=0;const app=express();app.use(express.json());app.use('/ai',createAiRouter({db,authenticate:(req,res,next)=>{if(!req.get('X-User'))return res.sendStatus(401);req.user={id:req.get('X-User')};next();},createPreReview:(input,options)=>preReviewVersion(input,{...options,fetchImpl:provider({findings:[]},()=>calls++)})}));
 const path=`/ai/drafts/${draftId}/pre-review`;
 assert.equal((await request(app).post(path).send({versionNo:1,consent:true})).status,401);
 assert.equal((await request(app).post(path).set('X-User',otherId).send({versionNo:1,consent:true})).status,404);
 assert.equal((await request(app).post(path).set('X-User',ownerId).send({versionNo:1,consent:true,contentText:'Injected'})).status,400);assert.equal(calls,0);
 state.versions[0].contentHash='bad';assert.equal((await request(app).post(path).set('X-User',ownerId).send({versionNo:1,consent:true})).status,409);assert.equal(calls,0);
});
