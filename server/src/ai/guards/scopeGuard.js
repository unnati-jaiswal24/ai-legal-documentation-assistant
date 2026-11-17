import { AiGatewayError } from '../gateway/errors.js';
/** Suggestions can only address fields in the server-loaded template. No writes or workflow claims are accepted. */
export function coerceSuggestion(field,value) {
  if(field.dataType==='boolean') {
    if(value===true||value==='true')return 'true';if(value===false||value==='false')return 'false';throw new AiGatewayError('invalid_provider_response');
  }
  if(['number','amount'].includes(field.dataType)) {
    if(typeof value==='boolean'||String(value).trim()===''||!Number.isFinite(Number(value))||Number(value)<=0)throw new AiGatewayError('invalid_provider_response');
    return String(Number(value));
  }
  if(typeof value!=='string'||!value.trim())throw new AiGatewayError('invalid_provider_response');
  if(field.dataType==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw new AiGatewayError('invalid_provider_response');
  if(field.dataType==='select'&&!(field.options||[]).some(o=>o.value===value))throw new AiGatewayError('invalid_provider_response');
  return value;
}
export function intakeSemantics(output,fields,conversation) {
  if(new Set(output.fieldSuggestions.map(s=>s.fieldKey)).size!==output.fieldSuggestions.length||new Set(output.missingFieldKeys).size!==output.missingFieldKeys.length)return false;
  if(output.missingFieldKeys.some(k=>!fields.some(f=>f.fieldKey===k)))return false;
  try {
    for(const s of output.fieldSuggestions){const f=fields.find(f=>f.fieldKey===s.fieldKey);if(!f||!conversation.includes(s.evidence))return false;coerceSuggestion(f,s.value);}
    return true;
  } catch { return false; }
}
