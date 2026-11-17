import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTemplate } from './templateValidationService.js';
import { agreementDraft } from './fixtures/agreementFixture.js';

function template() {
 const t=agreementDraft().template;
 Object.assign(t,{title:'Synthetic',languageCode:'en',states:[{stateCode:'MH'}],documentType:{...t.documentType,active:true}});
 t.fields=['client_name','fee_amount'].map((fieldKey,i)=>({fieldKey,fieldId:i+1,dataType:'text',displayOrder:i+1,labels:[{languageCode:'en',labelPlain:fieldKey}],defaultValue:null,options:[]}));
 return t;
}
test('template validation accepts grounded pinned material with complete placeholder definitions',()=>assert.equal(validateTemplate(template()).valid,true));
test('validator catches malformed/undefined placeholders and missing sources independently',()=>{
 const t=template();t.clauses[0].clauseVersion.texts[0].legalText='{{unknown}} {{invalid field}}';t.clauses[0].clauseVersion.sources=[];
 const errors=validateTemplate(t).errors;assert.ok(errors.some(e=>e.includes('Unknown placeholder')));assert.ok(errors.some(e=>e.includes('Malformed placeholder')));assert.ok(errors.some(e=>e.includes('Legal sources required')));
});
test('validator requires jurisdictions, unique machine-safe fields and mandatory clauses',()=>{
 const t=template();t.states=[];t.clauses[0].isOptional=true;t.fields[1].fieldKey=t.fields[0].fieldKey;
 const errors=validateTemplate(t).errors;assert.ok(errors.some(e=>e.includes('jurisdiction')));assert.ok(errors.includes('Duplicate field keys.'));assert.ok(errors.some(e=>e.includes('mandatory')));
});
test('validator rejects select defaults outside configured options',()=>{
 const t=template();Object.assign(t.fields[0],{dataType:'select',options:[{value:'monthly'}],defaultValue:'weekly'});
 assert.ok(validateTemplate(t).errors.some(e=>e.includes('Invalid select default')));
});
