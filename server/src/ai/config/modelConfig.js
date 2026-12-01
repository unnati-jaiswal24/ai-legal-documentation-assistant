import 'dotenv/config';

function bounded(env, key, fallback, min, max) {
  const value = env[key] === undefined ? fallback : Number(env[key]);
  if (!Number.isInteger(value) || value < min || value > max) throw Object.assign(new Error('Invalid AI configuration.'), { code: 'ai_configuration_invalid' });
  return value;
}
export function modelConfig(env = process.env) {
  const baseUrl = env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  let url;
  try { url = new URL(baseUrl); } catch { throw Object.assign(new Error('Invalid AI configuration.'), { code: 'ai_configuration_invalid' }); }
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Object.assign(new Error('Invalid AI configuration.'), { code: 'ai_configuration_invalid' });
  if (env.AI_ENABLED !== undefined && !['true','false'].includes(env.AI_ENABLED)) throw Object.assign(new Error('Invalid AI configuration.'), { code: 'ai_configuration_invalid' });
  if (env.NODE_ENV === 'production') {
    const host=url.hostname;
    const privateHost=['localhost','127.0.0.1','[::1]','ollama'].includes(host)||/^10\.\d+\.\d+\.\d+$/.test(host)||/^192\.168\.\d+\.\d+$/.test(host)||/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
    if(!privateHost)throw Object.assign(new Error('Invalid AI configuration.'),{code:'ai_configuration_invalid'});
  }
  const provider = env.AI_PROVIDER || 'ollama'; // An API key alone never selects cloud AI.
  if (!['ollama','groq','gemini'].includes(provider)) throw Object.assign(new Error('Invalid AI configuration.'), { code: 'ai_configuration_invalid' });
  return {
    enabled: env.AI_ENABLED !== 'false', provider, production: env.NODE_ENV === 'production',
    baseUrl: baseUrl.replace(/\/$/, ''), chatModel: env.OLLAMA_CHAT_MODEL || env.OLLAMA_MODEL || 'llama3.2:3b',
    embeddingModel: env.OLLAMA_EMBEDDING_MODEL || null,
    groqModel: env.GROQ_MODEL || 'openai/gpt-oss-20b',
    geminiModel: env.GEMINI_MODEL || 'gemini-2.5-flash', geminiReportModel: env.GEMINI_REPORT_MODEL || env.GEMINI_MODEL || 'gemini-2.5-flash',
    maxConcurrent:bounded(env,'AI_MAX_CONCURRENT_REQUESTS',1,1,8),queueLimit:bounded(env,'AI_QUEUE_LIMIT',8,0,100),
    timeoutMs: bounded(env,'AI_REQUEST_TIMEOUT_MS',30000,100,120000),
    maxInputChars: bounded(env,'AI_MAX_INPUT_CHARS',12000,100,100000),
    maxHistoryMessages: bounded(env,'AI_MAX_HISTORY_MESSAGES',8,0,30),
    maxOutputChars: bounded(env,'AI_MAX_OUTPUT_CHARS',16000,100,100000),
    contextSize: bounded(env,'AI_CONTEXT_SIZE',8192,1024,32768),
    maxOutputTokens: bounded(env,'AI_MAX_OUTPUT_TOKENS',2048,128,8192),
  };
}
export const featureEnabled = (name, legacy) => process.env[name] === 'true' || (process.env[name] === undefined && process.env[legacy] === 'true');

export function featureAllowed(feature,env=process.env){const flags={intake:'AI_INTAKE_ENABLED','clause-explanation':'AI_CLAUSE_EXPLANATION_ENABLED','clause-recommendation':'AI_CLAUSE_RECOMMENDATION_ENABLED','pre-review':'AI_PRE_REVIEW_ENABLED'};const flag=flags[feature];return !flag||env[flag]==='true'||env.NODE_ENV!=='production'&&env[flag]!=='false';}
