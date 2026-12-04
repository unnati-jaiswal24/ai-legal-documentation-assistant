import test from 'node:test';
import assert from 'node:assert/strict';
import { explainSingleClause } from './explanationService.js';
import { agreementDraft } from '../../services/fixtures/agreementFixture.js';
const fixture=agreementDraft(),link=fixture.template.clauses[0];
const input={clauseId:4,clauseVersionId:40,clauseTitle:'Payment',legalText:link.clauseVersion.texts[0].legalText,sources:link.clauseVersion.sources.map(s=>s.sourceSnapshot),consent:true};
function options(value){const rows=[];return {rows,db:{aiRun:{create:async({data})=>{rows.push(data);return {runId:'run'};},update:async()=>({})}},fetchImpl:async()=>new Response(JSON.stringify({message:{content:JSON.stringify(value)},done:true}))};}
const good={clauseId:'4',summary:'The clause describes payment.',practicalEffect:'Check the agreed fee and timing.',thingsToCheck:['Verify the filled values.'],sourceIds:['CV40','CV40:S7']};
test('grounded explanations return only server citations and record exact context IDs',async()=>{
 const o=options(good),r=await explainSingleClause(input,o);assert.equal(r.status,'ready');assert.equal(r.basis,'reviewed_clause_and_sources');assert.deepEqual(r.sources.map(s=>s.sourceId),good.sourceIds);assert.deepEqual(o.rows[0].retrievedSourceIds,good.sourceIds);assert.equal(o.rows[0].promptVersion,'clause-explanation:v4');
});
test('unknown, duplicate, missing and mismatched citations or validity claims reject the response',async()=>{
 for(const patch of [{sourceIds:['invented']},{sourceIds:['CV40','CV40']},{sourceIds:[]},{sourceIds:['CV40']},{clauseId:'5'},{summary:'This is legally valid.'},{summary:'Read https://invented.example'},{summary:'See section 999.'},{summary:'Refer to K999.'}]){const r=await explainSingleClause(input,options({...good,...patch}));assert.equal(r.status,'unavailable',JSON.stringify(patch));assert.equal(r.errorCode,'invalid_provider_response');assert.equal(r.sources,undefined);}
});
test('inline sections matching a cited frozen source are allowed; uncited and invented sections remain blocked',async()=>{
 const section=input.sources[0].sectionNo.replace(/^section\s*/i,'');
 const valid=await explainSingleClause(input,options({...good,summary:`The supplied source includes Section ${section}; check the clause wording and agreed details.`}));
 assert.equal(valid.status,'ready');
 for(const summary of [`See Sections ${section} and 999.`,`See Section ${section}-999.`,`See Article ${section}.`]) {
  assert.equal((await explainSingleClause(input,options({...good,summary}))).errorCode,'invalid_provider_response',summary);
 }
 const clauseOnly=await explainSingleClause({...input,sources:[]},options({...good,summary:`See Section ${section}.`,sourceIds:['CV40']}));
 assert.equal(clauseOnly.errorCode,'invalid_provider_response');
});
test('model schema constrains the clause identity and citation IDs before generation',async()=>{
 const config=options(good);let sent;
 config.fetchImpl=async(_url,request)=>{sent=JSON.parse(request.body);return new Response(JSON.stringify({message:{content:JSON.stringify(good)},done:true}));};
 assert.equal((await explainSingleClause(input,config)).status,'ready');
 assert.equal(sent.format.properties.clauseId.const,'4');
 assert.deepEqual(sent.format.properties.sourceIds.items.enum,['CV40','CV40:S7']);
});
test('no legal-source excerpt produces disclosed clause-only explanation; malformed source context fails closed',async()=>{
 const r=await explainSingleClause({...input,sources:[]},options({...good,sourceIds:['CV40']}));assert.equal(r.status,'ready');assert.equal(r.basis,'clause_only');assert.equal(r.sources.length,1);
 const bad=await explainSingleClause({...input,sources:[{excerpt:'Unidentified law'}]},options(good));assert.equal(bad.status,'unavailable');
});
