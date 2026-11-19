import { retrieveClauseSources } from '../retrieval/clauseSourceRetriever.js';
import { validateCitations } from '../retrieval/legalRetriever.js';
import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
import { featureEnabled } from '../config/modelConfig.js';
import { questionnaireFields } from '../config/questionnaireFields.js';
import { clauseSchema, explanationsSchema, questionnaireGuidanceSchema, groundedExplanationSchema } from '../schemas/explanationSchema.js';
import { containsPersonalData } from '../guards/piiGuard.js';
import { validExplanationProse } from '../guards/explanationCitations.js';
const unavailable = (key,errorCode,status='unavailable') => ({status,[key]:[],errorCode});
export async function explainReviewedClauses(inputClauses,options={}) {
  const {consent=false,enabled=featureEnabled('AI_GENERIC_EXPLANATIONS_ENABLED','GEMINI_GENERIC_EXPLANATIONS_ENABLED')}=options;
  if(!consent)return unavailable('explanations',null,'not_requested');
  if(!enabled)return unavailable('explanations','ai_disabled');
  if(options.client===null)return unavailable('explanations','ai_not_configured');
  if(!Array.isArray(inputClauses)||inputClauses.length>20)return unavailable('explanations','invalid_clause_input');
  const clauses=[];
  for(const input of inputClauses){const parsed=clauseSchema.safeParse(input);if(!parsed.success)return unavailable('explanations','review_not_confirmed');if(containsPersonalData(parsed.data.title)||containsPersonalData(parsed.data.legalText))return unavailable('explanations','personal_data_blocked');const {id,title,legalText}=parsed.data;clauses.push({id,title,legalText});}
  if(new Set(clauses.map(c=>c.id)).size!==clauses.length)return unavailable('explanations','invalid_clause_input');
  if(!clauses.length)return unavailable('explanations',null,'ready');
  try {
    const output=await runStructured({...options,provider:options.client?'gemini':options.provider,feature:'reviewed-explanations',input:clauses,schema:explanationsSchema,
      semantic:o=>o.explanations.length===clauses.length&&new Set(o.explanations.map(e=>e.clauseId)).size===clauses.length&&o.explanations.every(e=>clauses.some(c=>c.id===e.clauseId))});
    return {status:'ready',explanations:output.explanations,errorCode:null};
  } catch(e){return unavailable('explanations',safeErrorCode(e));}
}
export async function explainQuestionnaireFields(inputFieldKeys,options={}) {
  const {consent=false,enabled=featureEnabled('AI_GENERIC_EXPLANATIONS_ENABLED','GEMINI_GENERIC_EXPLANATIONS_ENABLED')}=options;
  if(!consent)return unavailable('guidance',null,'not_requested');
  if(!enabled)return unavailable('guidance','ai_disabled');
  if(options.client===null)return unavailable('guidance','ai_not_configured');
  if(!Array.isArray(inputFieldKeys)||!inputFieldKeys.length||inputFieldKeys.length>10||inputFieldKeys.some(k=>typeof k!=='string'||!Object.hasOwn(questionnaireFields,k)))return unavailable('guidance','invalid_input');
  const keys=[...new Set(inputFieldKeys)],input=keys.map(fieldKey=>({fieldKey,meaning:questionnaireFields[fieldKey]}));
  try {
    const output=await runStructured({...options,provider:options.client?'gemini':options.provider,feature:'questionnaire-help',input,schema:questionnaireGuidanceSchema,
      semantic:o=>o.guidance.length===keys.length&&new Set(o.guidance.map(g=>g.fieldKey)).size===keys.length&&o.guidance.every(g=>keys.includes(g.fieldKey))});
    return {status:'ready',guidance:output.guidance,errorCode:null};
  } catch(e){return unavailable('guidance',safeErrorCode(e));}
}
/** Called with server-selected reviewed material, never client-supplied legal text. */
export async function explainSingleClause({clauseId,clauseVersionId,clauseTitle,legalText,sources=[],consent=false},options={}) {
  if(!consent)return {status:'unavailable',errorCode:'consent_required'};
  if(typeof legalText!=='string'||!legalText.trim()||legalText.length>50000)return {status:'unavailable',errorCode:'invalid_input'};
  if(containsPersonalData(JSON.stringify({clauseTitle,legalText,sources})))return {status:'unavailable',errorCode:'personal_data_blocked'};
  try {
    const retrieved=retrieveClauseSources({clauseId,clauseVersionId,clauseTitle,legalText,sources});
    const basis=retrieved.some(s=>s.sourceType==='ACT_SECTION')?'reviewed_clause_and_sources':'clause_only';
    const output=await runStructured({...options,context:{...options.context,retrievedSourceIds:retrieved.map(s=>s.sourceId)},provider:'ollama',feature:'clause-explanation',input:{clauseId:String(clauseId),title:clauseTitle,legalText,basis,sources:retrieved},schema:groundedExplanationSchema(clauseId,retrieved),semantic:o=>{
      const prose=[o.summary,o.practicalEffect,...o.thingsToCheck].join(' ');
      return o.clauseId===String(clauseId)&&o.sourceIds.includes(retrieved[0].sourceId)&&(basis==='clause_only'||o.sourceIds.some(id=>retrieved.some(s=>s.sourceId===id&&s.sourceType==='ACT_SECTION')))&&validateCitations(o.sourceIds,retrieved)&&validExplanationProse(prose,retrieved.filter(source=>o.sourceIds.includes(source.sourceId)));
    }});
    return {status:'ready',...output,clauseId,basis,sources:output.sourceIds.map(id=>retrieved.find(s=>s.sourceId===id)),explanation:output.summary,keyTakeaways:output.thingsToCheck,disclaimer:'AI-generated explanation of reviewed template wording only; not legal advice or a determination of legal validity.'};
  } catch(e){return {status:'unavailable',errorCode:safeErrorCode(e)};}
}
