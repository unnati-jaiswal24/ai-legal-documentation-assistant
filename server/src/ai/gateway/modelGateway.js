import { createHash } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../lib/db.js';
import {inferenceQueue} from './inferenceQueue.js';
import {count,duration} from '../../observability/metrics.js';
import { modelConfig,featureAllowed } from '../config/modelConfig.js';
import { getPrompt } from '../prompts/promptRegistry.js';
import { containsPersonalData } from '../guards/piiGuard.js';
import { AiGatewayError, safeErrorCode } from './errors.js';
import { ollamaChat, ollamaHealth } from './ollamaGateway.js';
import { groqChat, groqHealth } from './groqGateway.js';

function abortable(work,signal) {
  return new Promise((resolve,reject)=>{
    const abort=()=>{cleanup();reject(new AiGatewayError('aborted'));};
    const cleanup=()=>signal.removeEventListener('abort',abort);
    if(signal.aborted)return reject(new AiGatewayError('aborted'));
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve().then(work).then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
  });
}

/** One boundary for policy, versioned prompts/schemas, timeouts, semantic guards and required metadata audit. */
export async function runStructured({feature,input,history=[],schema,semantic=()=>true,normalizeOutput=value=>value,context={},provider,client,model,apiKey,modelName,signal,db=prisma,fetchImpl=fetch,includeRunMetadata=false,onMetrics}) {
  const config = modelConfig();
  if (!config.enabled) throw new AiGatewayError('ai_disabled');
  const selected = provider || config.provider;
  if (!['ollama','groq','gemini'].includes(selected)) throw new AiGatewayError('ai_configuration_invalid');
  if (selected==='gemini' && config.production) throw new AiGatewayError('cloud_provider_disabled');
  const groqKey = selected === 'groq' ? apiKey || process.env.GROQ_API_KEY : undefined;
  if (selected === 'groq' && !groqKey?.trim()) throw new AiGatewayError('ai_not_configured');
  if (!Array.isArray(history) || history.some(m=>!m || !['user','assistant'].includes(m.role) || typeof m.content!=='string')) throw new AiGatewayError('invalid_input');
  if (history.length > config.maxHistoryMessages) throw new AiGatewayError('input_too_large');
  if(!featureAllowed(feature))throw new AiGatewayError('ai_disabled');
  const content = JSON.stringify(input);
  if (typeof content !== 'string') throw new AiGatewayError('invalid_input');
  if (selected === 'groq' && containsPersonalData(JSON.stringify({input,history}))) throw new AiGatewayError('personal_data_blocked');
  if (content.length + history.reduce((n,m)=>n+m.content.length,0) > config.maxInputChars) throw new AiGatewayError('input_too_large');
  const prompt = getPrompt(feature);
  const messages = [{role:'system',content:prompt.system},...history,{role:'user',content}];
  const jsonSchema = z.toJSONSchema(schema,{target:'draft-7'});
  const chosenModel = selected==='ollama'?config.chatModel:selected==='groq'?config.groqModel:modelName || (feature==='report-summary'?config.geminiReportModel:config.geminiModel);
  const started = Date.now(); let run;
  try {
    run = await db.aiRun.create({data:{feature,documentVersionId:context.documentVersionId||null,documentContentHash:context.documentContentHash||null,userId:context.userId||null,draftId:context.draftId||null,provider:selected,modelName:chosenModel,promptVersion:prompt.version,schemaVersion:prompt.schemaVersion,status:'PENDING',
      inputHash:createHash('sha256').update(JSON.stringify({input,history})).digest('hex'),retrievedSourceIds:context.retrievedSourceIds||[]}});
  } catch { throw new AiGatewayError('audit_unavailable'); }
  const timeout = AbortSignal.timeout(config.timeoutMs);
  const combined = signal?AbortSignal.any([signal,timeout]):timeout;
  let release;
  try {
    const queued=Date.now();release=await inferenceQueue.acquire(combined,config);duration('ai.queue',Date.now()-queued);count(`ai.${feature}.requests`);
    if (combined.aborted) throw new AiGatewayError(signal?.aborted?'aborted':'timeout');
    const generated = await abortable(async()=>{
    let value;
    if (selected==='ollama') value = await ollamaChat({config,messages,jsonSchema,signal:combined,onMetrics},fetchImpl);
    else if (selected==='groq') value = await groqChat({config,messages,jsonSchema,apiKey:groqKey,signal:combined,onMetrics},fetchImpl);
    else if (model) {
      // Compatibility with the existing injected LangChain report transport; same boundary and schema.
      value = await model.withStructuredOutput(schema).invoke(messages.map(m=>[m.role==='user'?'human':m.role,m.content]),{signal:combined,timeout:config.timeoutMs});
    } else {
      let transport = client;
      if (transport === undefined) {
        const key = apiKey || process.env.GEMINI_API_KEY;
        if (!key) throw new AiGatewayError('ai_not_configured');
        const { GoogleGenAI } = await import('@google/genai');
        transport = new GoogleGenAI({apiKey:key,httpOptions:{timeout:config.timeoutMs,retryOptions:{attempts:1}}});
      }
      if (!transport) throw new AiGatewayError('ai_not_configured');
      const result = await transport.models.generateContent({model:chosenModel,contents:content,config:{systemInstruction:prompt.system,responseMimeType:'application/json',responseJsonSchema:jsonSchema,temperature:0.1,maxOutputTokens:config.maxOutputTokens,abortSignal:combined,httpOptions:{timeout:config.timeoutMs,retryOptions:{attempts:1}}}});
      if (typeof result.text!=='string' || result.text.length > config.maxOutputChars) throw new AiGatewayError('invalid_provider_response');
      try { value = JSON.parse(result.text); } catch { throw new AiGatewayError('invalid_provider_response'); }
    }
    return value;
    },combined);
    if (combined.aborted) throw new AiGatewayError(signal?.aborted?'aborted':'timeout');
    if (JSON.stringify(generated)?.length > config.maxOutputChars) throw new AiGatewayError('invalid_provider_response');
    // Server-owned normalizers may discard unsupported proposals, never bypass the
    // final strict schema, semantic checks or personal-data guard.
    if (containsPersonalData(JSON.stringify(generated))) throw new AiGatewayError('invalid_provider_response');
    const parsed = schema.safeParse(normalizeOutput(generated));
    if (!parsed.success || !semantic(parsed.data) || containsPersonalData(JSON.stringify(parsed.data))) throw new AiGatewayError('invalid_provider_response');
    await db.aiRun.update({where:{runId:run.runId},data:{status:'SUCCEEDED',durationMs:Date.now()-started}}).catch(()=>{throw new AiGatewayError('audit_unavailable');});
    count(`ai.${feature}.success`);duration(`ai.${feature}.duration`,Date.now()-started);
    return includeRunMetadata ? {data:parsed.data,runId:run.runId} : parsed.data;
  } catch (error) {
    const code = signal?.aborted?'aborted':timeout.aborted?'timeout':safeErrorCode(error);
    try { await db.aiRun.update({where:{runId:run.runId},data:{status:'FAILED',errorCode:code,durationMs:Date.now()-started}}); }
    catch { throw new AiGatewayError('audit_unavailable'); }
    count(`ai.${feature}.failure`);if(code==='timeout')count('ai.timeouts');if(code==='invalid_provider_response')count('ai.schema_rejections');
    throw new AiGatewayError(code);
  } finally {release?.();}
}
export async function aiHealth({fetchImpl=fetch,signal}={}) {
  try {
    const config=modelConfig();
    if(!config.enabled)return {status:'disabled',provider:config.provider,isLocal:config.provider==='ollama',errorCode:'ai_disabled'};
    if(config.provider==='groq')return groqHealth(config,process.env.GROQ_API_KEY,fetchImpl,signal);
    if(config.provider==='gemini')return {status:config.production?'disabled':process.env.GEMINI_API_KEY?'ready':'not_configured',provider:'gemini',isLocal:false,...(config.production?{errorCode:'cloud_provider_disabled'}:{})};
    return ollamaHealth(config,fetchImpl,signal);
  } catch { return {status:'unavailable',errorCode:'ai_configuration_invalid'}; }
}
