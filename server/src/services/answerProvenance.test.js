import test from 'node:test';
import assert from 'node:assert/strict';
import { isAnswerTrusted } from './answerProvenance.js';
import { memoryDatabase,draftId,ownerId } from './fixtures/agreementFixture.js';
import { assembleAgreementData } from './templateEngine.js';
import { validateDraftData } from './validationService.js';
import { generateDocumentVersion,getDocumentVersionSnapshot } from './documentExportService.js';
const suggestionId='44444444-4444-4444-8444-444444444444',runId='55555555-5555-4555-8555-555555555555';
function confirm(row){Object.assign(row,{draftId,source:'USER_CONFIRMED_AI',confirmedAt:new Date('2026-11-17T00:00:00Z'),suggestionId,revision:2,suggestion:{suggestionId,aiRunId:runId,draftId,fieldId:row.fieldId,status:'CONFIRMED',value:row.value,decidedAt:new Date('2026-11-17T00:00:00Z'),baseAnswerRevision:1}});}
test('only a matching AI confirmation receipt establishes trusted provenance',()=>{
 const {state}=memoryDatabase(),row=state.draft.fieldValues[1];assert.equal(isAnswerTrusted(row),true);
 confirm(row);assert.equal(isAnswerTrusted(row),true);
 for(const patch of [{confirmedAt:null},{suggestionId:null},{revision:3},{value:'Changed'},{suggestion:{...row.suggestion,status:'PENDING'}},{suggestion:{...row.suggestion,draftId:'another-draft'}},{suggestion:{...row.suggestion,decidedAt:new Date('2026-11-18T00:00:00Z')}}])assert.equal(isAnswerTrusted({...row,...patch}),false);
 assert.equal(isAnswerTrusted({...row,source:'AI_SUGGESTED'}),false);assert.equal(isAnswerTrusted({...row,source:'UNRECOGNIZED'}),false);
});
test('unconfirmed AI values do not enter rules, defaults or clause text and generation rolls back',async()=>{
 const {db,state}=memoryDatabase();Object.assign(state.draft.fieldValues[1],{source:'AI_SUGGESTED',confirmedAt:null});state.draft.template.fields[1].defaultValue='90000';
 state.draft.template.rules=[{name:'Fee warning',effect:'WARNING',conditionJson:{field:'fee_amount',operator:'gt',value:100},targetClauseId:null,message:'Must not fire',priority:0,enabled:true}];
 const assembled=assembleAgreementData(state.draft);assert.equal(assembled.fields.fee_amount,undefined);assert.equal(assembled.ruleEvaluation.matchedRules.length,0);assert.match(assembled.fullDocumentText,/\[FEE AMOUNT\]/);
 assert.ok(validateDraftData(state.draft).errors.some(e=>e.code==='unconfirmed_ai_value'));
 await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),{code:'draft_validation_failed'});assert.equal(state.versions.length,0);assert.equal(state.draft.status,'IN_PROGRESS');
});
test('pending proposals cannot satisfy required fields or overwrite valid manual answers',()=>{
 const {state}=memoryDatabase();state.draft.fieldSuggestions=[{fieldId:2,status:'PENDING',value:'999999'}];
 assert.equal(validateDraftData(state.draft).isValid,true);assert.equal(assembleAgreementData(state.draft).fields.fee_amount,'80000');
 state.draft.fieldValues=state.draft.fieldValues.filter(v=>v.fieldId!==2);
 assert.ok(validateDraftData(state.draft).errors.some(e=>e.code==='pending_ai_suggestion'));
});
test('new snapshots freeze exact field source/confirmation references and old snapshots remain independent',async()=>{
 const {db,state}=memoryDatabase();confirm(state.draft.fieldValues[1]);
 await generateDocumentVersion(draftId,ownerId,{db});const first=structuredClone(state.versions[0]);
 assert.deepEqual(first.contentJson.fieldProvenance.fee_amount,{source:'USER_CONFIRMED_AI',confirmedAt:'2026-11-17T00:00:00.000Z',suggestionId,aiRunId:runId});
 Object.assign(state.draft.fieldValues[1],{source:'USER',value:'65000',suggestionId:null,confirmedAt:null,suggestion:null});
 assert.deepEqual(await getDocumentVersionSnapshot(draftId,1,ownerId,{db}),first);
});
