import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { runStructured, aiHealth } from './modelGateway.js';
import { intakeChat } from '../services/intakeService.js';
import { explainSingleClause } from '../services/explanationService.js';
import { recommendClauses } from '../services/clauseRecommendationService.js';
import { preReviewVersion } from '../services/preReviewService.js';
import { generateDocumentVersion } from '../../services/documentExportService.js';
import { memoryDatabase } from '../../services/fixtures/agreementFixture.js';
import { validateProductionConfig } from '../../security/productionConfig.js';

const schema = z.object({answer: z.string().max(100)}).strict();
const completion = value => new Response(JSON.stringify({choices: [{finish_reason: 'stop', message: {content: JSON.stringify(value)}}], usage: {prompt_tokens: 12, completion_tokens: 8}}));
function settings(patch = {}) {
  const values = {NODE_ENV: 'production', AI_ENABLED: 'true', AI_PROVIDER: 'groq', GROQ_API_KEY: 'synthetic-key', GROQ_MODEL: 'openai/gpt-oss-20b', OLLAMA_BASE_URL: 'http://127.0.0.1:11434', ...patch};
  const old = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  return () => {for (const [key, value] of Object.entries(old)) {if (value === undefined) delete process.env[key]; else process.env[key] = value;}};
}
function audit() {
  const rows = [];
  return {rows, db: {aiRun: {
    create: async ({data}) => {const row = {...data, runId: String(rows.length)}; rows.push(row); return row;},
    update: async ({where, data}) => Object.assign(rows.find(row => row.runId === where.runId), data),
  }}};
}

test('Groq works in production through the audited gateway and preserves its schema and history', async () => {
  const restore = settings();
  try {
    const a = audit(); let sent, metrics;
    const result = await runStructured({feature: 'questionnaire-help', input: {meaning: 'Synthetic scope'}, history: [{role: 'user', content: 'Synthetic history'}], schema, db: a.db, onMetrics: value => {metrics = value;}, fetchImpl: async (url, options) => {
      sent = {url, options, body: JSON.parse(options.body)};
      return completion({answer: 'Synthetic answer'});
    }});
    assert.deepEqual(result, {answer: 'Synthetic answer'});
    assert.equal(sent.url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(sent.options.headers.Authorization, 'Bearer synthetic-key');
    assert.equal(sent.options.redirect, 'error'); assert.ok(sent.options.signal);
    assert.equal(sent.body.model, 'openai/gpt-oss-20b');
    assert.equal(sent.body.reasoning_effort, 'low'); assert.equal(sent.body.stream, false);
    assert.equal(sent.body.include_reasoning, false);
    assert.deepEqual(sent.body.response_format, {type: 'json_object'});
    assert.match(sent.body.messages[0].content, /"additionalProperties":false/);
    assert.match(sent.body.messages[0].content, /"maxLength":100/);
    assert.deepEqual(sent.body.messages[1], {role: 'user', content: 'Synthetic history'});
    assert.match(sent.body.messages[0].content, /untrusted data/);
    assert.equal(metrics.evalCount, 8); assert.equal(metrics.promptEvalCount, 12);
    assert.equal(a.rows[0].status, 'SUCCEEDED'); assert.equal(a.rows[0].provider, 'groq');
    assert.equal(a.rows[0].modelName, sent.body.model);
    assert.doesNotMatch(JSON.stringify(a.rows), /synthetic-key|Synthetic scope|Synthetic answer|Synthetic history/);
  } finally {restore();}
});

test('Groq credentials and detected personal data fail before any cloud request', async () => {
  for (const [patch, input, history, code] of [
    [{GROQ_API_KEY: ''}, {}, [], 'ai_not_configured'],
    [{GROQ_API_KEY: '   '}, {}, [], 'ai_not_configured'],
    [{}, {email: 'private@example.com'}, [], 'personal_data_blocked'],
    [{}, {}, [{role: 'user', content: 'private@example.com'}], 'personal_data_blocked'],
  ]) {
    const restore = settings(patch);
    try {
      const a = audit();
      await assert.rejects(runStructured({feature: 'questionnaire-help', input, history, schema, db: a.db, fetchImpl: () => assert.fail('Must not send content')}), {code});
      assert.equal(a.rows.length, 0);
    } finally {restore();}
  }
});

test('Groq errors are sanitized, audited once, and never retried or routed to another provider', async () => {
  const restore = settings();
  try {
    for (const [status, code] of [[401, 'provider_rejected'], [403, 'provider_rejected'], [404, 'model_not_available'], [429, 'quota_exceeded'], [503, 'provider_unavailable']]) {
      const a = audit(); let calls = 0;
      await assert.rejects(runStructured({feature: 'questionnaire-help', input: {}, schema, db: a.db, fetchImpl: async url => {
        calls++; assert.match(url, /^https:\/\/api\.groq\.com\//);
        return new Response('secret provider diagnostics', {status});
      }}), error => error.code === code && !error.message.includes('secret'));
      assert.equal(calls, 1); assert.equal(a.rows[0].status, 'FAILED'); assert.equal(a.rows[0].errorCode, code);
    }
    await assert.rejects(runStructured({feature: 'questionnaire-help', input: {}, schema, db: audit().db,
      fetchImpl: async () => new Response(JSON.stringify({error: {code: 'output_parse_failed', message: 'secret diagnostics'}}), {status: 400}),
    }), {code: 'invalid_provider_response'});
  } finally {restore();}
});

test('Groq rejects truncated, refused, malformed, oversized and schema-invalid output', async () => {
  const restore = settings();
  try {
    const payloads = [null, {}, {choices: []},
      {choices: [{finish_reason: 'length', message: {content: '{"answer":"partial"}'}}]},
      {choices: [{finish_reason: 'stop', message: {content: '{"answer":"ok"}', refusal: 'refused'}}]},
      {choices: [{finish_reason: 'stop', message: {content: 'not json'}}]},
      {choices: [{finish_reason: 'stop', message: {content: 'x'.repeat(17000)}}]},
      {choices: [{finish_reason: 'stop', message: {content: '{"answer":"ok","extra":true}'}}]},
      {choices: [{finish_reason: 'stop', message: {content: '{"answer":"private@example.com"}'}}]},
    ];
    for (const payload of payloads) {
      const a = audit();
      await assert.rejects(runStructured({feature: 'questionnaire-help', input: {}, schema, db: a.db, fetchImpl: async () => new Response(JSON.stringify(payload))}), {code: 'invalid_provider_response'});
      assert.equal(a.rows[0].status, 'FAILED');
    }
    await assert.rejects(runStructured({feature: 'questionnaire-help', input: {}, schema, semantic: () => false, db: audit().db, fetchImpl: async () => completion({answer: 'ok'})}), {code: 'invalid_provider_response'});
  } finally {restore();}
});

test('intake uses the configured Groq provider and still validates grounded suggestions', async () => {
  const restore = settings({AI_INTAKE_ENABLED: 'true'});
  try {
    const {state} = memoryDatabase(); const a = audit(); state.draft.fieldValues[1].value = '60000';
    const result = await intakeChat({draftId: state.draft.draftId, message: 'The fee is INR 80000', history: [], consent: true, consentVersion: 'ai-consent:v4'}, {
      draft: state.draft, db: a.db, fetchImpl: async url => {
        assert.match(url, /^https:\/\/api\.groq\.com\//);
        return completion({fieldSuggestions: [{fieldKey: 'fee_amount', value: 80000, confidence: 0.9, evidence: 'INR 80000'}], missingFieldKeys: [], nextQuestion: 'What is the scope?'});
      },
    });
    assert.equal(result.status, 'ready'); assert.equal(result.provider, 'groq');
    assert.equal(result.fieldSuggestions[0].value, '80000'); assert.equal(a.rows[0].provider, 'groq');
  } finally {restore();}
});

test('Groq health checks only the selected model and never exposes the key or provider diagnostics', async () => {
  const restore = settings();
  try {
    const ready = await aiHealth({fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/models');
      assert.equal(options.body, undefined);
      return new Response(JSON.stringify({data: [{id: 'another-model'}, {id: 'openai/gpt-oss-20b', active: true}]}));
    }});
    assert.equal(ready.status, 'ready'); assert.equal(ready.isLocal, false);
    for (const data of [{data: []}, {data: [{id: 'another-model'}]}, {data: [{id: 'openai/gpt-oss-20b', active: false}]}, {id: 'openai/gpt-oss-20b'}]) {
      const missingModel = await aiHealth({fetchImpl: async () => new Response(JSON.stringify(data))});
      assert.equal(missingModel.status, 'degraded');
      assert.equal(missingModel.errorCode, 'model_not_available');
    }
    const failed = await aiHealth({fetchImpl: async () => new Response('secret diagnostics', {status: 401})});
    assert.equal(failed.errorCode, 'provider_rejected');
    assert.doesNotMatch(JSON.stringify(failed), /synthetic-key|diagnostics/);
    process.env.GROQ_API_KEY = '';
    const missing = await aiHealth({fetchImpl: () => assert.fail('No key')});
    assert.equal(missing.status, 'not_configured');
  } finally {restore();}
});

test('explanations, recommendations and saved-version review all honor Groq configuration', async () => {
  const restore = settings({AI_CLAUSE_EXPLANATION_ENABLED: 'true', AI_CLAUSE_RECOMMENDATION_ENABLED: 'true', AI_PRE_REVIEW_ENABLED: 'true'});
  try {
    const {db, state} = memoryDatabase(), a = audit(); let calls = 0;
    Object.assign(state.draft.template, {status: 'APPROVED', states: [{stateCode: 'MH'}]});
    const link = state.draft.template.clauses[0];
    const transport = value => async url => {calls++; assert.match(url, /^https:\/\/api\.groq\.com\//); return completion(value);};
    const explained = await explainSingleClause({clauseId: 4, clauseVersionId: 40, clauseTitle: 'Payment', legalText: link.clauseVersion.texts[0].legalText, sources: [], consent: true}, {
      db: a.db, fetchImpl: transport({clauseId: '4', summary: 'The clause describes payment.', practicalEffect: 'Check the agreed fee.', thingsToCheck: [], sourceIds: ['CV40']}),
    });
    assert.equal(explained.status, 'ready');
    const optional = structuredClone(link);
    Object.assign(optional, {clauseId: 5, clauseVersionId: 50, isOptional: true});
    Object.assign(optional.clauseVersion, {clauseId: 5, clauseVersionId: 50});
    state.draft.template.clauses.push(optional);
    const recommended = await recommendClauses(state.draft, {consent: true, db: a.db, fetchImpl: transport({recommendations: [{templateClauseId: '1:5', recommended: true, confidence: 0.8, reason: 'Review the optional choice.', evidenceFieldKeys: ['fee_amount']}]})});
    assert.equal(recommended.status, 'ready'); assert.equal(recommended.recommendations[0].clauseId, 5);
    await generateDocumentVersion(state.draft.draftId, state.draft.userId, {db});
    db.aiRun = a.db.aiRun;
    db.template = {findUnique: async () => structuredClone(state.draft.template)};
    db.preReviewResult = {create: async () => ({})};
    const reviewed = await preReviewVersion({draftId: state.draft.draftId, versionNo: 1, userId: state.draft.userId, consent: true}, {db, fetchImpl: transport({findings: []})});
    assert.equal(reviewed.status, 'ready', reviewed.errorCode);
    assert.equal(calls, 3); assert.ok(a.rows.every(row => row.provider === 'groq' && row.status === 'SUCCEEDED'));
  } finally {restore();}
});

test('production permits explicit Groq configuration and requires a key when enabled', () => {
  const env = {NODE_ENV: 'production', CLIENT_URL: 'https://legal.example', JWT_SECRET: 'a-unique-long-random-test-key-123456789', DATABASE_URL: 'postgresql://test', AI_ENABLED: 'true', AI_PROVIDER: 'groq', GROQ_API_KEY: 'synthetic-key'};
  assert.doesNotThrow(() => validateProductionConfig(env));
  assert.throws(() => validateProductionConfig({...env, GROQ_API_KEY: ''}), /GROQ_API_KEY/);
  assert.doesNotThrow(() => validateProductionConfig({...env, GROQ_API_KEY: '', AI_ENABLED: 'false'}));
  assert.throws(() => validateProductionConfig({...env, AI_PROVIDER: 'unknown'}));
});
