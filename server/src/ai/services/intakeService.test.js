import test from 'node:test';
import assert from 'node:assert/strict';
import {intakeChat} from './intakeService.js';
import {matchesSavedAnswer} from '../guards/intakeChanges.js';
import {agreementDraft} from '../../services/fixtures/agreementFixture.js';

const proposal = (fieldKey, value, evidence) => ({fieldKey, value, evidence, confidence: .9});
async function chat(draft, message, suggestions, history = []) {
  return intakeChat({draftId: draft.draftId, message, history, consent: true, consentVersion: 'ai-consent:v4'}, {
    draft, provider: 'ollama', db: {aiRun: {create: async () => ({runId: 'synthetic-intake'}), update: async () => ({})}},
    fetchImpl: async () => new Response(JSON.stringify({done: true, message: {content: JSON.stringify({fieldSuggestions: suggestions, missingFieldKeys: [], nextQuestion: 'Review the details.'})}})),
  });
}

test('confirmed client details are not proposed again when a freelancer is supplied', async () => {
  const draft = agreementDraft(); draft.fieldValues[0].value = 'Rochona';
  const row = draft.fieldValues[0], decidedAt = new Date();
  Object.assign(row, {draftId: draft.draftId, source: 'USER_CONFIRMED_AI', revision: 1, confirmedAt: decidedAt, suggestionId: 'receipt',
    suggestion: {suggestionId: 'receipt', status: 'CONFIRMED', value: row.value, fieldId: row.fieldId, draftId: draft.draftId, decidedAt, baseAnswerRevision: 0}});
  const before = structuredClone(draft);
  const result = await chat(draft, 'Freelancer name: Synthetic Freelancer', [
    proposal('client_name', 'Rochona', 'Client name: Rochona'),
    proposal('freelancer_name', 'Synthetic Freelancer', 'Freelancer name: Synthetic Freelancer'),
  ], [{role: 'user', content: 'Client name: Rochona'}]);
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.fieldSuggestions.map(value => value.fieldKey), ['freelancer_name']);
  assert.ok(!result.missingFieldKeys.includes('client_name'));
  assert.deepEqual(draft, before, 'proposals never save answers automatically');
});

test('repeating saved details succeeds without creating a confirmation or asking to confirm nothing', async () => {
  const draft = agreementDraft(); draft.fieldValues[0].value = 'Rochona';
  const result = await chat(draft, 'Client name: Rochona', [proposal('client_name', 'Rochona', 'Client name: Rochona')]);
  assert.equal(result.status, 'ready'); assert.deepEqual(result.fieldSuggestions, []);
  assert.doesNotMatch(result.reply_text, /confirm/i);
});

test('old conversation values cannot revert a corrected saved answer during an unrelated turn', async () => {
  const draft = agreementDraft(); draft.fieldValues[0].value = 'Asha';
  const result = await chat(draft, 'Freelancer name: Synthetic Freelancer', [
    proposal('client_name', 'Rochona', 'Client name: Rochona'),
    proposal('freelancer_name', 'Synthetic Freelancer', 'Freelancer name: Synthetic Freelancer'),
  ], [{role: 'user', content: 'Client name: Rochona'}]);
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.fieldSuggestions.map(value => value.fieldKey), ['freelancer_name']);
});

test('explicit new values and intentional case changes still need confirmation', async () => {
  for (const value of ['Asha', 'ROCHONA']) {
    const draft = agreementDraft(); draft.fieldValues[0].value = 'Rochona';
    const result = await chat(draft, `Change client name to ${value}`, [proposal('client_name', value, `Change client name to ${value}`)]);
    assert.equal(result.status, 'ready'); assert.equal(result.fieldSuggestions[0].value, value);
    assert.equal(draft.fieldValues[0].value, 'Rochona');
  }
});

test('history-only echoes return no new proposals instead of failing or asking to confirm again', async () => {
  const draft = agreementDraft(); draft.fieldValues[0].value = '';
  const result = await chat(draft, 'Thank you', [proposal('client_name', 'Rochona', 'Client name: Rochona')], [{role:'user',content:'Client name: Rochona'}]);
  assert.equal(result.status, 'ready'); assert.deepEqual(result.fieldSuggestions, []);
  assert.doesNotMatch(result.reply_text, /confirm/i);
});

test('a correction naming both the old and new value keeps the new proposal', async () => {
  const draft=agreementDraft();draft.fieldValues[0].value='Rochona';
  const result=await chat(draft,'Change client name from Rochona to Asha',[
    proposal('client_name','Rochona','Rochona'),proposal('client_name','Asha','Asha'),
  ]);
  assert.equal(result.status,'ready');assert.deepEqual(result.fieldSuggestions.map(value=>value.value),['Asha']);
});

test('unchanged comparisons respect numeric types, whitespace, and untrusted AI values', () => {
  assert.equal(matchesSavedAnswer({dataType:'amount'},75000,{value:'75000.00',source:'USER'}),true);
  assert.equal(matchesSavedAnswer({dataType:'text'},' Rochona ',{value:'Rochona',source:'USER'}),true);
  assert.equal(matchesSavedAnswer({dataType:'boolean'},false,{value:'false',source:'USER'}),true);
  assert.equal(matchesSavedAnswer({dataType:'amount'},75000,{value:'75000',source:'AI_SUGGESTED'}),false);
  assert.equal(matchesSavedAnswer({dataType:'text'},'Rochona',{value:'Rochona',source:'USER_CONFIRMED_AI'}),false);
});
