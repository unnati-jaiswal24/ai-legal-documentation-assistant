import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIntakeOutput, boundedIntakeHistory } from './intakeNormalization.js';
const fields = [{ fieldKey:'client_name',dataType:'text' },{ fieldKey:'scope',dataType:'text' },{ fieldKey:'fee',dataType:'amount' },{ fieldKey:'nda',dataType:'boolean' },{ fieldKey:'date',dataType:'date' }];
const output = suggestions => ({ fieldSuggestions:suggestions,missingFieldKeys:[],nextQuestion:'Review your details.' });
const suggestion = (fieldKey,value,evidence) => ({fieldKey,value,evidence,confidence:.9});

test('intake keeps grounded proposals, normalizes yes/no and recovers only exact user text quotes', () => {
  const conversation = 'Client: Maple Cup Cafe. I will design a website. Fee: INR 45000. Include NDA: yes. Effective date: 1 December 2026.';
  const result = normalizeIntakeOutput(output([
    suggestion('client_name','Maple Cup Cafe','Client: Maple Cup Cafe.'),
    suggestion('scope','design a website','The scope is design a website.'),
    suggestion('fee',45000,'Fee: INR 45000.'),
    suggestion('nda','yes','Include NDA: yes.'),
    suggestion('date','1 December 2026','Effective date: 1 December 2026.'),
    suggestion('unlisted','Invented','Invented'),
  ]),fields,conversation);
  assert.equal(result.fieldSuggestions.length,5);
  assert.equal(result.fieldSuggestions.find(s=>s.fieldKey==='scope').evidence,'design a website');
  assert.equal(result.fieldSuggestions.find(s=>s.fieldKey==='nda').value,true);
  assert.equal(result.fieldSuggestions.find(s=>s.fieldKey==='date').value,'2026-12-01');
});
test('unsupported values, invented quotes, wrong types, contradictory booleans and partial-word quote matches are discarded', () => {
  const conversation = 'Client: Maple Cup Cafe. Fee: INR 45000. Include NDA: no. Date: 01/12/2026. Scope: redesign.';
  const result = normalizeIntakeOutput(output([
    suggestion('client_name','Maple Cup Cafe','Client: Maple Cup Cafe.'),
    suggestion('fee',90000,'Fee: INR 45000.'),
    suggestion('nda',true,'Include NDA: no.'),
    suggestion('date','2026-01-12','Date: 01/12/2026.'),
    suggestion('scope','design','Invented evidence'),
    suggestion('client_name','Another Cafe','Client: Maple Cup Cafe.'),
  ]),fields,conversation);
  assert.deepEqual(result.fieldSuggestions.map(s=>s.fieldKey),['client_name']);
  assert.throws(()=>normalizeIntakeOutput(output([suggestion('fee',90000,'Fee: INR 45000.')]),fields,conversation),{code:'invalid_provider_response'});
  const malformed={...output([]),legalText:'Unapproved'};
  assert.equal(normalizeIntakeOutput(malformed,fields,conversation),malformed);
});
test('oldest complete user turns are trimmed to the configured budget and assistant text is excluded', () => {
  const input={message:'Current details',fields:[]};
  const config={maxInputChars:JSON.stringify(input).length+10,maxHistoryMessages:2};
  assert.deepEqual(boundedIntakeHistory([{role:'user',content:'Old message is too long'},{role:'assistant',content:'Do not treat this as facts'},{role:'user',content:'Recent'}],input,config),[{role:'user',content:'Recent'}]);
  assert.throws(()=>boundedIntakeHistory([],input,{...config,maxInputChars:10}),{code:'input_too_large'});
});
