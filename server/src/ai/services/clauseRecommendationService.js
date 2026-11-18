import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
import { recommendationSchema } from '../schemas/recommendationSchema.js';
import { isAnswerTrusted } from '../../services/answerProvenance.js';
import { draftAnswers,evaluateTemplateRules } from '../../services/templateRuleEngine.js';
import { pinnedClauseMaterial } from '../../services/clauseVersionService.js';
import { containsPersonalData } from '../guards/piiGuard.js';
import { coerceSuggestion } from '../guards/scopeGuard.js';
export async function recommendClauses(draft,{consent=false,...options}={}) {
 if(!consent)return {status:'unavailable',errorCode:'consent_required'};
 try {
  const rules=evaluateTemplateRules(draft.template,draftAnswers(draft));
  const fields={};
  for(const row of draft.fieldValues){const f=draft.template.fields.find(f=>f.fieldId===row.fieldId);if(!f||!isAnswerTrusted(row)||/(name|email|phone|mobile|address|pan|aadhaar|aadhar|account|identity)/i.test(f.fieldKey))continue;try{fields[f.fieldKey]=coerceSuggestion(f,row.value);}catch{/* Invalid or absent values are not recommendation evidence. */}}
  const clauses=[];
  if(draft.template.status==='APPROVED'&&draft.template.documentType.active!==false)for(const link of draft.template.clauses){if(!link.isOptional||draft.draftClauses.some(c=>c.clauseId===link.clauseId&&c.customText)||rules.decisions.find(d=>d.clauseId===link.clauseId)?.effect!=='OPTIONAL'||link.clauseVersion?.status!=='APPROVED')continue;
   const {texts}=pinnedClauseMaterial(link),text=texts.find(t=>t.languageCode===draft.languageCode)||texts.find(t=>t.languageCode==='en');if(!text)continue;
   clauses.push({templateClauseId:`${draft.templateId}:${link.clauseId}`,clauseId:link.clauseId,title:text.title,legalText:text.legalText,clauseVersionId:link.clauseVersionId});
  }
  if(!clauses.length||!Object.keys(fields).length)return {status:'ready',recommendations:[],disclaimer:'No eligible optional clauses or saved evidence are available. Manual choices remain available.'};
  const input={fields,documentType:draft.template.documentType.typeName,templateJurisdictions:(draft.template.states||[]).map(s=>s.stateCode),clauses,ruleDecisions:rules.decisions.map(({clauseId,effect})=>({clauseId,effect}))};
  if(containsPersonalData(JSON.stringify(input)))return {status:'unavailable',errorCode:'personal_data_blocked'};
  const output=await runStructured({...options,provider:'ollama',context:{...options.context,draftId:draft.draftId,retrievedSourceIds:clauses.map(c=>`CV${c.clauseVersionId}`)},feature:'clause-recommendation',input,schema:recommendationSchema,semantic:o=>{
   if(new Set(o.recommendations.map(r=>r.templateClauseId)).size!==o.recommendations.length)return false;
   return o.recommendations.every(r=>clauses.some(c=>c.templateClauseId===r.templateClauseId)&&new Set(r.evidenceFieldKeys).size===r.evidenceFieldKeys.length&&r.evidenceFieldKeys.every(k=>Object.hasOwn(fields,k))&&!/(https?:|www\.|\b(?:section|article)\s+\d|\b(?:legally valid|legally binding|enforceable)\b)/i.test(r.reason));
  }});
  return {status:'ready',recommendations:output.recommendations.map(r=>({...r,clauseId:clauses.find(c=>c.templateClauseId===r.templateClauseId).clauseId})),disclaimer:'Suggestions only, based on saved answers and reviewed template wording. You decide which optional clauses to include.'};
 }catch(e){return {status:'unavailable',errorCode:safeErrorCode(e)};}
}
