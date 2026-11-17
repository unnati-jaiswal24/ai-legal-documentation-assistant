import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionErrors, validateTemplateRules, evaluateTemplateRules } from './templateRuleEngine.js';
import { assembleAgreementData } from './templateEngine.js';
import { validateDraftData } from './validationService.js';
import { generateDocumentVersion, getDocumentVersionSnapshot } from './documentExportService.js';
import { agreementDraft, memoryDatabase, draftId, ownerId } from './fixtures/agreementFixture.js';

const rule = (effect='REQUIRE_CLAUSE',conditionJson={field:'flag',operator:'eq',value:true}, rest={}) => ({name:effect,effect,conditionJson,targetClauseId:5,message:`Reason for ${effect}`,priority:0,enabled:true,...rest});
function fixture() {
  const d=agreementDraft();
  d.template.fields.push({fieldId:5,fieldKey:'flag',dataType:'boolean',defaultValue:'false',labels:[],options:[]},{fieldId:6,fieldKey:'schedule',dataType:'select',options:[{value:'weekly'}],labels:[]});
  const optional=structuredClone(d.template.clauses[0]);
  Object.assign(optional,{clauseId:5,clauseVersionId:50,isOptional:true,position:2});
  optional.clause.clauseCode='OPTIONAL';Object.assign(optional.clauseVersion,{clauseId:5,clauseVersionId:50});
  d.template.clauses.push(optional);d.template.rules=[];return d;
}
test('typed conditions cover every operator, nested groups and defaults without executing input',()=>{
  const d=fixture();
  const examples=[
    [{field:'flag',operator:'eq',value:false},{flag:'false'},true],
    [{field:'flag',operator:'eq',value:true},{flag:'true'},true],
    [{field:'flag',operator:'eq',value:true},{flag:'false'},false],
    [{field:'flag',operator:'neq',value:true},{},false],
    [{field:'flag',operator:'neq',value:true},{flag:'false'},true],
    [{field:'fee_amount',operator:'gt',value:10},{fee_amount:'11'},true],
    [{field:'fee_amount',operator:'gte',value:10},{fee_amount:'10'},true],
    [{field:'fee_amount',operator:'lt',value:10},{fee_amount:'9'},true],
    [{field:'fee_amount',operator:'lte',value:10},{fee_amount:'10'},true],
    [{field:'fee_amount',operator:'gt',value:10},{fee_amount:'NaN'},false],
    [{field:'effective_date',operator:'gte',value:'2026-11-17'},{effective_date:'2026-11-18'},true],
    [{field:'schedule',operator:'in',value:['weekly']},{schedule:'weekly'},true],
    [{field:'client_name',operator:'contains',value:'Client'},{client_name:'Example Client'},true],
    [{field:'flag',operator:'present'},{flag:false},true],
    [{field:'client_name',operator:'not_present'},{client_name:' '},true],
    [{all:[{field:'flag',operator:'eq',value:true},{any:[{field:'fee_amount',operator:'gt',value:100},{not:{field:'client_name',operator:'present'}}]}]},{flag:'true'},true],
  ];
  for(const [condition,answers,expected] of examples){d.template.rules=[rule('REQUIRE_CLAUSE',condition)];assert.equal(evaluateTemplateRules(d.template,answers).matchedRules.length>0,expected,JSON.stringify(condition));}
  d.template.rules=[rule('REQUIRE_CLAUSE',{field:'flag',operator:'eq',value:false})];assert.equal(assembleAgreementData(d).ruleEvaluation.decisions[1].effect,'REQUIRE_CLAUSE');
});
test('invalid references, types, expressions and mandatory exclusion fail closed',()=>{
  const d=fixture();
  const bad=[rule('EXCLUDE_CLAUSE',undefined,{targetClauseId:4}),rule('REQUIRE_CLAUSE',undefined,{targetClauseId:999}),rule('WARNING'),rule('REQUIRE_CLAUSE',{field:'unknown',operator:'eq',value:1}),rule('REQUIRE_CLAUSE',{field:'flag',operator:'gt',value:true}),rule('REQUIRE_CLAUSE',{field:'fee_amount',operator:'eq',value:'10'}),rule('REQUIRE_CLAUSE',{field:'schedule',operator:'eq',value:'invalid'}),rule('REQUIRE_CLAUSE',{field:'effective_date',operator:'eq',value:'2026-02-30'}),rule('REQUIRE_CLAUSE',{field:'flag',operator:'eval',value:'process.exit()'})];
  for(const r of bad){d.template.rules=[r];assert.ok(validateTemplateRules(d.template).length,r.name);assert.throws(()=>evaluateTemplateRules(d.template,{}),{code:'invalid_template_rules'});}
  assert.ok(conditionErrors({all:[]}).length);assert.ok(conditionErrors({field:'flag',operator:'present',value:false}).length);
  let deep={field:'flag',operator:'present'};for(let i=0;i<8;i++)deep={not:deep};assert.ok(conditionErrors(deep).length);
  assert.ok(conditionErrors({all:Array.from({length:50},()=>({all:Array.from({length:50},()=>({field:'flag',operator:'present'}))}))}).length);
  d.template.rules=[rule(),rule()];assert.ok(validateTemplateRules(d.template).some(e=>e.includes('Duplicate')));
});
test('EXCLUDE beats REQUIRE beats RECOMMEND regardless of priority; warnings remain advisory',()=>{
  const d=fixture();d.fieldValues.push({fieldId:5,field:{fieldKey:'flag'},value:'true'});
  d.template.rules=[rule('RECOMMEND_CLAUSE',undefined,{priority:100}),rule('REQUIRE_CLAUSE',undefined,{priority:20}),rule('EXCLUDE_CLAUSE'),rule('WARNING',undefined,{targetClauseId:null}),rule('REQUIRE_CLAUSE',undefined,{name:'Disabled',enabled:false})];
  d.draftClauses=[{clauseId:5,isIncluded:true,customText:null}];
  const assembled=assembleAgreementData(d);assert.equal(assembled.clauses.length,1);assert.equal(assembled.ruleEvaluation.decisions[1].effect,'EXCLUDE_CLAUSE');assert.equal(assembled.ruleEvaluation.matchedRules.length,4);
  const v=validateDraftData(d);assert.ok(v.errors.some(e=>e.code==='excluded_clause_selected'));assert.equal(v.warnings.length,1);
  d.template.rules=d.template.rules.filter(r=>r.effect!=='EXCLUDE_CLAUSE');d.draftClauses=[];assert.ok(validateDraftData(d).errors.some(e=>e.code==='required_clause_missing'));
  d.template.rules=[rule('RECOMMEND_CLAUSE')];assert.equal(assembleAgreementData(d).clauses.length,1);assert.equal(validateDraftData(d).isValid,true);
});
test('generation blocks invalid selections, required answers and unresolved placeholders atomically',async()=>{
  const {db,state}=memoryDatabase();state.draft=fixture();state.draft.fieldValues.push({fieldId:5,field:{fieldKey:'flag'},value:'true'});state.draft.template.rules=[rule()];
  await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),e=>e.status===422&&e.details.errors.some(i=>i.code==='required_clause_missing'));
  assert.equal(state.versions.length,0);assert.equal(state.audits.length,0);assert.equal(state.draft.status,'IN_PROGRESS');
  state.draft.draftClauses=[{clauseId:5,isIncluded:true,customText:null}];
  await generateDocumentVersion(draftId,ownerId,{db});const historical=structuredClone(state.versions[0]);assert.equal(historical.contentJson.ruleEvaluation.matchedRules.length,1);
  state.draft.template.rules=[rule('EXCLUDE_CLAUSE')];assert.deepEqual(await getDocumentVersionSnapshot(draftId,1,ownerId,{db}),historical);
  await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),{code:'draft_validation_failed'});
  state.draft.template.rules=[];state.draft.fieldValues[0].value='';await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),e=>e.details.errors.some(i=>i.fieldKey==='client_name'));
  state.draft.fieldValues[0].value='Client';state.draft.draftClauses[0].customText='{{undefined_field}}';await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),e=>e.details.errors.some(i=>i.code==='unresolved_placeholder'));
  state.draft.draftClauses[0].customText='{{broken';assert.ok(validateDraftData(state.draft).errors.some(i=>i.code==='unresolved_placeholder'));
  state.draft.draftClauses=[];state.draft.fieldValues[0].value='{{injected_placeholder}}';await assert.rejects(generateDocumentVersion(draftId,ownerId,{db}),e=>e.details.errors.some(i=>i.code==='unresolved_placeholder'));
  assert.equal(state.versions.length,1);
});

test('only selected optional placeholders block validation, and mandatory removal is always rejected',()=>{
  const d=fixture();d.template.clauses[1].clauseVersion.texts[0].legalText='{{optional_answer}}';
  assert.equal(validateDraftData(d).isValid,true);
  d.draftClauses=[{clauseId:5,isIncluded:true,customText:null}];assert.ok(validateDraftData(d).errors.some(e=>e.fieldKey==='optional_answer'));
  d.draftClauses=[{clauseId:4,isIncluded:false,customText:null}];assert.ok(validateDraftData(d).errors.some(e=>e.code==='mandatory_clause_removed'));assert.equal(assembleAgreementData(d).clauses.length,1);
});
