import { z } from 'zod';
import { modelConfig } from '../config/modelConfig.js';
import { intakeOutputSchema } from '../schemas/intakeSchema.js';
import { intakeSemantics,coerceSuggestion } from '../guards/scopeGuard.js';
import { containsPersonalData } from '../guards/piiGuard.js';
import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
import { normalizeIntakeOutput, boundedIntakeHistory } from '../guards/intakeNormalization.js';
import { isAnswerTrusted } from '../../services/answerProvenance.js';
export const intakeInputSchema=z.object({draftId:z.string().uuid(),message:z.string().trim().min(1).max(10000),history:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(10000)}).strict()).max(30).default([]),consent:z.literal(true),consentVersion:z.literal('ai-consent:v4')}).strict();
export async function intakeChat(input,{draft,context={},...options}={}) {
  const unavailable=errorCode=>({status:'unavailable',errorCode});
  if(!input.consent)return unavailable('consent_required');
  const parsed=intakeInputSchema.safeParse(input);if(!parsed.success||!draft||draft.draftId!==input.draftId)return unavailable('invalid_input');
  try {
    const config=modelConfig(),{message,history}=parsed.data;
    // Scan every supplied history turn, not only the latest message.
    if(containsPersonalData(JSON.stringify({message,history})))return unavailable('personal_data_blocked');
    const fields=draft.template.fields;
    const modelInput={message,fields:fields.map(f=>({fieldKey:f.fieldKey,dataType:f.dataType,isRequired:f.isRequired,options:(f.options||[]).map(o=>o.value)}))};
    const selectedHistory=boundedIntakeHistory(history,modelInput,config);
    const conversation=[...selectedHistory.map(m=>m.content),message].join('\n');
    const {data:output,runId}=await runStructured({...options,context:{...context,draftId:draft.draftId},includeRunMetadata:true,feature:'intake',input:modelInput,history:selectedHistory,schema:intakeOutputSchema,normalizeOutput:o=>normalizeIntakeOutput(o,fields,conversation,message,draft.fieldValues),semantic:o=>intakeSemantics(o,fields,conversation)});
    const fieldSuggestions=output.fieldSuggestions.map(s=>({...s,value:coerceSuggestion(fields.find(f=>f.fieldKey===s.fieldKey),s.value)}));
    const known=new Set([...(draft.fieldValues||[]).filter(v=>isAnswerTrusted(v)&&String(v.value??'').trim()).map(v=>v.field?.fieldKey||fields.find(f=>f.fieldId===v.fieldId)?.fieldKey),...fieldSuggestions.map(s=>s.fieldKey)]);
    const missing=fields.filter(f=>f.isRequired&&!known.has(f.fieldKey));
    const label=missing[0]?.labels?.find(l=>l.languageCode==='en')?.labelPlain||missing[0]?.fieldKey?.replaceAll('_',' ');
    const nextQuestion=missing.length?`Please provide ${label}.${fieldSuggestions.length?' Review and confirm the proposed values below.':''}`:fieldSuggestions.length?'Please review and confirm the proposed values below before generating your agreement.':'Your required details are saved. You can change a saved detail or generate your agreement.';
    return {status:'ready',runId,fieldSuggestions,missingFieldKeys:missing.map(f=>f.fieldKey),nextQuestion,reply_text:nextQuestion,provider:options.provider||config.provider,disclaimer:'Suggestions only. Review and confirm values before saving your answers.'};
  } catch(e){return unavailable(safeErrorCode(e));}
}
