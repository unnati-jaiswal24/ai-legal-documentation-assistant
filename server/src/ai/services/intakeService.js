import { z } from 'zod';
import { modelConfig } from '../config/modelConfig.js';
import { intakeOutputSchema } from '../schemas/intakeSchema.js';
import { intakeSemantics,coerceSuggestion } from '../guards/scopeGuard.js';
import { containsPersonalData } from '../guards/piiGuard.js';
import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
export const intakeInputSchema=z.object({draftId:z.string().uuid(),message:z.string().trim().min(1).max(10000),history:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(10000)}).strict()).max(30).default([]),consent:z.literal(true),consentVersion:z.literal('ai-consent:v3')}).strict();
export async function intakeChat(input,{draft,context={},...options}={}) {
  const unavailable=errorCode=>({status:'unavailable',errorCode});
  if(!input.consent)return unavailable('consent_required');
  const parsed=intakeInputSchema.safeParse(input);if(!parsed.success||!draft||draft.draftId!==input.draftId)return unavailable('invalid_input');
  try {
    const config=modelConfig(),{message,history}=parsed.data;
    if(history.length>config.maxHistoryMessages)return unavailable('input_too_large');
    // Scan every supplied history turn, not only the latest message.
    if(containsPersonalData(JSON.stringify({message,history})))return unavailable('personal_data_blocked');
    const fields=draft.template.fields;
    const conversation=[...history.filter(m=>m.role==='user').map(m=>m.content),message].join('\n');
    const {data:output,runId}=await runStructured({...options,context:{...context,draftId:draft.draftId},includeRunMetadata:true,provider:'ollama',feature:'intake',input:{message,fields:fields.map(f=>({fieldKey:f.fieldKey,dataType:f.dataType,isRequired:f.isRequired,options:(f.options||[]).map(o=>o.value)}))},history,schema:intakeOutputSchema,semantic:o=>intakeSemantics(o,fields,conversation)});
    const fieldSuggestions=output.fieldSuggestions.map(s=>({...s,value:coerceSuggestion(fields.find(f=>f.fieldKey===s.fieldKey),s.value)}));
    return {status:'ready',runId,fieldSuggestions,missingFieldKeys:output.missingFieldKeys,nextQuestion:output.nextQuestion,reply_text:output.nextQuestion,provider:'ollama',disclaimer:'Suggestions only. Review and confirm values before saving your answers.'};
  } catch(e){return unavailable(safeErrorCode(e));}
}
