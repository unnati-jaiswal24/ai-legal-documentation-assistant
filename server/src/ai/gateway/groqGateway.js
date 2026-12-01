import { AiGatewayError } from './errors.js';
import { readBoundedJson } from './ollamaGateway.js';

// Fixed HTTPS destination; configuration cannot redirect credentials or draft content.
const baseUrl = 'https://api.groq.com/openai/v1';

/** Transport only. Schema, semantic checks, privacy checks and auditing live in modelGateway. */
export async function groqChat({config, messages, jsonSchema, apiKey, signal, onMetrics}, fetchImpl = fetch) {
  if (!apiKey?.trim()) throw new AiGatewayError('ai_not_configured');
  const response = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: 'POST', redirect: 'error', signal,
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey.trim()}`},
    body: JSON.stringify({
      model: config.groqModel,
      messages: messages.map((message, index) => index === 0 ? {...message,
        content: `${message.content}\nReturn only a JSON object matching this exact schema:\n${JSON.stringify(jsonSchema)}`,
      } : message),
      stream: false, temperature: 0.1,
      max_completion_tokens: config.maxOutputTokens,
      ...(/^openai\/gpt-oss-(20b|120b)$/.test(config.groqModel) ? {reasoning_effort: 'low', include_reasoning: false} : {}),
      ...(config.groqModel === 'qwen/qwen3.8-27b' ? {reasoning_format: 'hidden'} : {}),
      // JSON Schema mode rejected the application's schemas in live GPT-OSS checks.
      // JSON object mode plus an explicit schema works; full validation stays server-side.
      response_format: {type: 'json_object'},
    }),
  });
  if (!response.ok) {
    if (response.status === 400) {
      let detail;
      try { detail = await readBoundedJson(response, 64000); } catch { /* Never expose provider diagnostics. */ }
      if (['output_parse_failed', 'json_validate_failed'].includes(detail?.error?.code)) throw new AiGatewayError('invalid_provider_response');
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new AiGatewayError('model_not_available');
    throw Object.assign(new Error('Provider request failed.'), {status: response.status});
  }
  const data = await readBoundedJson(response, config.maxOutputChars * 2);
  const choice = data?.choices?.[0], content = choice?.message?.content;
  if (data?.choices?.length !== 1 || choice.finish_reason !== 'stop' || choice.message?.refusal ||
      typeof content !== 'string' || content.length > config.maxOutputChars) {
    throw new AiGatewayError('invalid_provider_response');
  }
  if (onMetrics) onMetrics({
    evalCount: Number.isFinite(data.usage?.completion_tokens) ? data.usage.completion_tokens : null,
    promptEvalCount: Number.isFinite(data.usage?.prompt_tokens) ? data.usage.prompt_tokens : null,
    evalDurationNs: null, loadDurationNs: null,
  });
  try { return JSON.parse(content); }
  catch { throw new AiGatewayError('invalid_provider_response'); }
}

// Checks credentials/model availability without sending agreement data or generating tokens.
export async function groqHealth(config, apiKey, fetchImpl = fetch, signal) {
  const identity = {provider: 'groq', model: config.groqModel, isLocal: false};
  if (!apiKey?.trim()) return {...identity, status: 'not_configured', errorCode: 'ai_not_configured'};
  const timeout = AbortSignal.timeout(Math.min(config.timeoutMs, 5000));
  try {
    // Model IDs contain slashes; the provider's encoded single-model route can
    // return 404 for an available model. Check the authenticated model list instead.
    const response = await fetchImpl(`${baseUrl}/models`, {
      headers: {Authorization: `Bearer ${apiKey.trim()}`}, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return {...identity, status: 'degraded', errorCode: response.status === 404 ? 'model_not_available' :
        [401, 403].includes(response.status) ? 'provider_rejected' : response.status === 429 ? 'quota_exceeded' : 'provider_unavailable'};
    }
    const data = await readBoundedJson(response, 64000);
    const modelFound = Array.isArray(data?.data) && data.data.some(model => model?.id === config.groqModel && model.active !== false);
    return {...identity, status: modelFound ? 'ready' : 'degraded', modelFound,
      ...(!modelFound ? {errorCode: 'model_not_available'} : {})};
  } catch {
    return {...identity, status: 'degraded', errorCode: signal?.aborted ? 'aborted' : timeout.aborted ? 'timeout' : 'provider_unavailable'};
  }
}
