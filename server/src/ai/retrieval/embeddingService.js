import { modelConfig } from '../config/modelConfig.js';
import { readBoundedJson } from '../gateway/ollamaGateway.js';
import { AiGatewayError } from '../gateway/errors.js';
export async function embed(text,{fetchImpl=fetch,signal}={}) {
 const c=modelConfig(),model=c.embeddingModel;
 if(!c.enabled||!model)throw new AiGatewayError('embedding_not_configured');
 if(text.length>c.maxInputChars)throw new AiGatewayError('input_too_large');
 const timeout=AbortSignal.timeout(c.timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 if(c.production){const r=await fetchImpl(`${c.baseUrl}/api/tags`,{signal:combined});if(!r.ok)throw new AiGatewayError('provider_unavailable');const tags=await readBoundedJson(r,64000);const m=tags.models?.find(m=>m.name===model||m.model===model);if(!m||m.remote_host||m.remote_model||model.includes('cloud'))throw new AiGatewayError('cloud_provider_disabled');}
 const r=await fetchImpl(`${c.baseUrl}/api/embed`,{method:'POST',headers:{'Content-Type':'application/json'},signal:combined,body:JSON.stringify({model,input:text,truncate:false})});
 if(!r.ok){await r.body?.cancel();throw new AiGatewayError('provider_unavailable');}
 const data=await readBoundedJson(r,300000),v=data.embeddings?.[0];
 if(!Array.isArray(v)||!v.length||v.length>8192||v.some(n=>typeof n!=='number'||!Number.isFinite(n))||!v.some(n=>n!==0)||data.embeddings.length!==1)throw new AiGatewayError('invalid_provider_response');
 return {vector:v,model};
}
