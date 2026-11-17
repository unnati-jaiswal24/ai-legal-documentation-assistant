import { reportInputSchema, generatedReportSchema } from '../schemas/reportSchema.js';
import { scrubReportFields,redactPersonalData } from '../guards/piiGuard.js';
import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
import { featureEnabled } from '../config/modelConfig.js';
export async function generateDraftReport(input,options={}) {
  const {consent=false,enabled=featureEnabled('AI_REPORT_GENERATION_ENABLED','GEMINI_REPORT_GENERATION_ENABLED')}=options;
  const unavailable=errorCode=>({status:'unavailable',report:null,errorCode});
  if(!consent)return {status:'not_requested',report:null,errorCode:null};
  if(!enabled)return unavailable('ai_disabled');
  const parsed=reportInputSchema.safeParse(input);if(!parsed.success)return unavailable('invalid_input');
  const {safeFields,redactedFieldCount}=scrubReportFields(parsed.data.fields),title=redactPersonalData(parsed.data.templateTitle);
  try {
    const output=await runStructured({...options,provider:options.model?'gemini':options.provider,feature:'report-summary',input:{templateTitle:title,fields:safeFields},schema:generatedReportSchema});
    return {status:'ready',report:{title,...output,redactedFieldCount:redactedFieldCount+(title===parsed.data.templateTitle?0:1),disclaimer:'AI-generated informational summary only; not a legal document or legal advice. Agreement clauses must come from the reviewed template.'},errorCode:null};
  } catch(e){return unavailable(safeErrorCode(e));}
}
