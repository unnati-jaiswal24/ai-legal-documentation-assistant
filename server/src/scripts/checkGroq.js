import 'dotenv/config';
import { modelConfig } from '../ai/config/modelConfig.js';
import { explainQuestionnaireFields } from '../ai/services/explanationService.js';
import { safeErrorCode } from '../ai/gateway/errors.js';

// One synthetic request through the actual feature, gateway and validation path.
// Diagnostic audit storage is in memory: no database or user document is accessed.
try {
  const config = modelConfig();
  if (config.provider !== 'groq') throw new Error('Set AI_PROVIDER=groq in server/.env first.');
  if (!process.env.GROQ_API_KEY?.trim()) throw new Error('Add GROQ_API_KEY to server/.env first. Never paste the key into chat.');
  const db = {aiRun: {create: async () => ({runId: 'synthetic-groq-check'}), update: async () => ({})}};
  const result = await explainQuestionnaireFields(['scope_description'], {enabled: true, consent: true, db});
  console.log(JSON.stringify({provider: 'groq', model: config.groqModel, status: result.status,
    schemaAndSemanticChecksPassed: result.status === 'ready', errorCode: result.errorCode,
    scope: 'one synthetic questionnaire request; does not certify legal quality or production readiness'}, null, 2));
  process.exitCode = result.status === 'ready' ? 0 : 1;
} catch (error) {
  const setupError = error.message.startsWith('Set AI_PROVIDER=') || error.message.startsWith('Add GROQ_API_KEY');
  console.error(setupError ? error.message : `Groq check failed: ${safeErrorCode(error)}`);
  process.exitCode = 1;
}
