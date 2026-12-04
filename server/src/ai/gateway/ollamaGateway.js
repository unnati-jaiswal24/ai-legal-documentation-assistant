import { AiGatewayError } from './errors.js';

export async function readBoundedJson(response, maxChars) {
  const reader = response.body?.getReader();
  if (!reader) throw new AiGatewayError('invalid_provider_response');
  const decoder = new TextDecoder(); let text = '', bytes = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxChars * 4) throw new AiGatewayError('invalid_provider_response');
      text += decoder.decode(value,{stream:true});
      if (text.length > maxChars) throw new AiGatewayError('invalid_provider_response');
    }
    text += decoder.decode();
    if (text.length > maxChars) throw new AiGatewayError('invalid_provider_response');
    return JSON.parse(text);
  } catch (e) {
    await reader.cancel().catch(()=>{});
    if (e instanceof SyntaxError) throw new AiGatewayError('invalid_provider_response');
    throw e;
  } finally { reader.releaseLock(); }
}
/** Transport only; features use the audited modelGateway, never this function. No inference retries. */
export async function ollamaChat({config,messages,jsonSchema,signal,onMetrics}, fetchImpl = fetch) {
  if(config.production) {
    // Check model metadata before sending any agreement data; Ollama can also proxy cloud models.
    const tags=await fetchImpl(`${config.baseUrl}/api/tags`,{signal});
    if(!tags.ok){await tags.body?.cancel().catch(()=>{});throw new AiGatewayError('provider_unavailable');}
    const list=await readBoundedJson(tags,64000);
    const entry=Array.isArray(list.models)&&list.models.find(m=>m.name===config.chatModel||m.model===config.chatModel);
    if(!entry)throw new AiGatewayError('model_not_available');
    if(entry.remote_host||entry.remote_model||/:.*cloud/i.test(config.chatModel))throw new AiGatewayError('cloud_provider_disabled');
  }
  const response = await fetchImpl(`${config.baseUrl}/api/chat`, {
    method:'POST', headers:{'Content-Type':'application/json'}, signal,
    body:JSON.stringify({model:config.chatModel,messages,stream:false,format:jsonSchema,
      options:{temperature:0.1,num_ctx:config.contextSize,num_predict:config.maxOutputTokens}}),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    if (response.status === 404) throw new AiGatewayError('model_not_available');
    throw Object.assign(new Error('Provider request failed.'),{status:response.status});
  }
  const data = await readBoundedJson(response,config.maxOutputChars * 2);
  if (typeof data?.message?.content !== 'string' || data.message.content.length > config.maxOutputChars || data.done === false) throw new AiGatewayError('invalid_provider_response');
  if(onMetrics)onMetrics({evalCount:Number.isFinite(data.eval_count)?data.eval_count:null,evalDurationNs:Number.isFinite(data.eval_duration)?data.eval_duration:null,promptEvalCount:Number.isFinite(data.prompt_eval_count)?data.prompt_eval_count:null,loadDurationNs:Number.isFinite(data.load_duration)?data.load_duration:null});
  try { return JSON.parse(data.message.content); } catch { throw new AiGatewayError('invalid_provider_response'); }
}
export async function ollamaHealth(config, fetchImpl = fetch, signal) {
  if (!config.enabled) return {status:'disabled',provider:'ollama',model:config.chatModel,isLocal:true,modelFound:false};
  const timeout = AbortSignal.timeout(Math.min(config.timeoutMs,2000));
  const combined = signal ? AbortSignal.any([signal,timeout]) : timeout;
  try {
    const response = await fetchImpl(`${config.baseUrl}/api/tags`,{signal:combined});
    if (!response.ok) { await response.body?.cancel().catch(()=>{}); throw new Error(); }
    const data = await readBoundedJson(response,64000);
    const modelFound = Array.isArray(data.models) && data.models.some(m=>m.name===config.chatModel || m.model===config.chatModel);
    return {status:modelFound?'ready':'degraded',provider:'ollama',model:config.chatModel,isLocal:true,modelFound,...(!modelFound?{errorCode:'model_not_available'}:{})};
  } catch { return {status:'degraded',provider:'ollama',model:config.chatModel,isLocal:true,modelFound:false,errorCode:signal?.aborted?'aborted':timeout.aborted?'timeout':'provider_unavailable'}; }
}
