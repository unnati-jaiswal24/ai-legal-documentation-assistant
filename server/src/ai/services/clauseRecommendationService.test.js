import test from 'node:test';import assert from 'node:assert/strict';
import express from 'express';import request from 'supertest';
import { recommendClauses } from './clauseRecommendationService.js';
import { createAiRouter } from '../../routes/aiRoutes.js';
import { memoryDatabase,draftId,ownerId,otherId } from '../../services/fixtures/agreementFixture.js';
function fixture(){const {db,state}=memoryDatabase();Object.assign(state.draft.template,{status:'APPROVED',states:[{stateCode:'MH'}]});const c=structuredClone(state.draft.template.clauses[0]);Object.assign(c,{clauseId:5,clauseVersionId:50,isOptional:true});Object.assign(c.clauseVersion,{clauseId:5,clauseVersionId:50});state.draft.template.clauses.push(c);return {db,state};}
function transport(value,onSend=()=>{}){return {db:{aiRun:{create:async()=>({runId:'run'}),update:async()=>({})}},fetchImpl:async(_u,o)=>{onSend(JSON.parse(o.body));return new Response(JSON.stringify({done:true,message:{content:JSON.stringify(value)}}));}};}
const good={recommendations:[{templateClauseId:'1:5',recommended:true,confidence:0.8,reason:'Review the optional choice for the saved project details.',evidenceFieldKeys:['fee_amount']}]};
test('recommendations use only eligible pinned material and valid saved non-identifier evidence without writes',async()=>{
 const {state}=fixture();const before=structuredClone(state.draft);let sent;const r=await recommendClauses(state.draft,{consent:true,...transport(good,b=>sent=JSON.parse(b.messages.at(-1).content))});assert.equal(r.status,'ready');assert.equal(r.recommendations[0].clauseId,5);assert.deepEqual(state.draft,before);assert.equal(sent.clauses.length,1);assert.equal(sent.fields.client_name,undefined);assert.equal(sent.fields.freelancer_name,undefined);assert.equal(sent.fields.fee_amount,'80000');
});
test('unknown, duplicate, unsupported evidence and illegal assertions reject entire recommendations',async()=>{
 for(const patch of [{templateClauseId:'9:999'},{evidenceFieldKeys:['unknown']},{evidenceFieldKeys:['client_name']},{reason:'This is legally binding.'},{evidenceFieldKeys:[]}]){const {state}=fixture();const r=await recommendClauses(state.draft,{consent:true,...transport({recommendations:[{...good.recommendations[0],...patch}]})});assert.equal(r.status,'unavailable');assert.equal(r.recommendations,undefined);}
 const {state}=fixture();assert.equal((await recommendClauses(state.draft,{consent:true,...transport({recommendations:[...good.recommendations,...good.recommendations]})})).status,'unavailable');
});
test('deterministic effects, archived pins and unconfirmed evidence are never overridden or sent',async()=>{
 for(const effect of ['EXCLUDE_CLAUSE','REQUIRE_CLAUSE','RECOMMEND_CLAUSE']){const {state}=fixture();state.draft.template.rules=[{name:'Rule',effect,targetClauseId:5,conditionJson:{field:'fee_amount',operator:'gt',value:1},message:'Reviewed policy',priority:0,enabled:true}];const r=await recommendClauses(state.draft,{consent:true,...transport(good,()=>assert.fail('No candidate may reach AI'))});assert.deepEqual(r.recommendations,[]);}
 const {state}=fixture();state.draft.template.clauses[1].clauseVersion.status='ARCHIVED';assert.deepEqual((await recommendClauses(state.draft,{consent:true,...transport(good,()=>assert.fail('No AI call'))})).recommendations,[]);
 const edited=fixture();edited.state.draft.draftClauses=[{clauseId:5,isIncluded:false,customText:'User edited wording'}];assert.deepEqual((await recommendClauses(edited.state.draft,{consent:true,...transport(good,()=>assert.fail('Custom wording is not reviewed'))})).recommendations,[]);
 const inactive=fixture();inactive.state.draft.template.documentType.active=false;assert.deepEqual((await recommendClauses(inactive.state.draft,{consent:true,...transport(good,()=>assert.fail('Inactive document type'))})).recommendations,[]);
 const f=fixture();f.state.draft.fieldValues=f.state.draft.fieldValues.map(v=>({...v,source:'AI_SUGGESTED'}));assert.deepEqual((await recommendClauses(f.state.draft,{consent:true,...transport(good,()=>assert.fail('Unconfirmed evidence'))})).recommendations,[]);
});
test('owned API rejects unauthenticated, foreign and injected context before inference',async()=>{
 const {db}=fixture();let calls=0;const app=express();app.use(express.json());app.use('/ai',createAiRouter({db,authenticate:(req,res,next)=>{if(!req.get('X-User'))return res.sendStatus(401);req.user={id:req.get('X-User')};next();},createRecommendations:async()=>{calls++;return {status:'ready',recommendations:[]};}}));
 assert.equal((await request(app).post('/ai/recommend-clauses').send({draftId,consent:true})).status,401);
 assert.equal((await request(app).post('/ai/recommend-clauses').set('X-User',otherId).send({draftId,consent:true})).status,404);
 assert.equal((await request(app).post('/ai/recommend-clauses').set('X-User',ownerId).send({draftId,consent:true,clauses:[]})).status,400);assert.equal(calls,0);
 assert.equal((await request(app).post('/ai/recommend-clauses').set('X-User',ownerId).send({draftId,consent:true})).status,200);assert.equal(calls,1);
});
