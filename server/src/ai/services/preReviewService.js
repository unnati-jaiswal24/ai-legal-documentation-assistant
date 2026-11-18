import { prisma } from '../../lib/db.js';
import { getDocumentVersionSnapshot } from '../../services/documentExportService.js';
import { getTemplate } from '../../services/studio/studioService.js';
import { templatePreviewData } from '../../services/templateValidationService.js';
import { assembleAgreementData } from '../../services/templateEngine.js';
import { validateDraftData } from '../../services/validationService.js';
import { runStructured } from '../gateway/modelGateway.js';
import { safeErrorCode } from '../gateway/errors.js';
import { preReviewSchema } from '../schemas/preReviewSchema.js';
import { redactPersonalData,scrubReportFields,containsPersonalData } from '../guards/piiGuard.js';
import { validateCitations } from '../retrieval/legalRetriever.js';

export function checkSavedVersion(snapshot,template) {
 const errors=[];
 if(!template.states.length)errors.push('No reviewed jurisdiction scope is available for this version.');
 const data=templatePreviewData(template,snapshot.fields,snapshot.clauseSelections.filter(c=>c.isIncluded).map(c=>c.clauseId));
 data.languageCode=snapshot.language;data.draftClauses=snapshot.clauseSelections;
 const assembled=assembleAgreementData(data,snapshot.language),validation=validateDraftData(data,assembled);
 errors.push(...validation.errors.map(e=>e.message));
 if(assembled.fullDocumentText!==snapshot.contentText)errors.push('Saved text does not match its pinned template, answers and selections.');
 if(new Set(snapshot.clauses.map(c=>c.id)).size!==snapshot.clauses.length)errors.push('Duplicate clauses in saved version.');
 for(const f of template.fields){const value=snapshot.fields[f.fieldKey];if(f.dataType==='date'&&value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))errors.push(`Invalid calendar date: ${f.fieldKey}`);}
 for(const [key,p] of Object.entries(snapshot.fieldProvenance||{}))if(p.source==='USER_CONFIRMED_AI'&&(!p.confirmedAt||!p.suggestionId||!p.aiRunId))errors.push(`Missing saved confirmation provenance: ${key}`);
 if(snapshot.fields.jurisdiction_code&&!template.states.some(s=>s.stateCode===snapshot.fields.jurisdiction_code))errors.push('The saved jurisdiction code is outside the reviewed template scope.');
 if(snapshot.fields.deposit_amount&&snapshot.fields.fee_amount&&Number(snapshot.fields.deposit_amount)>Number(snapshot.fields.fee_amount))errors.push('The deposit exceeds the stated total fee. Review these numeric fields.');
 const currencies=new Set(snapshot.clauses.flatMap(c=>c.legalText.match(/\b(?:INR|USD|EUR|GBP)\b/g)||[]));
 if(currencies.size>1)errors.push('Multiple currency codes require manual consistency review before AI pre-review.');
 return {isValid:errors.length===0,errors,warnings:validation.warnings};
}
function redactClause(text,fields) {
 let result=text;
 for(const key of ['client_name','freelancer_name']){const value=fields[key];if(value?.trim())result=result.split(value).join(key==='client_name'?'[CLIENT]':'[FREELANCER]');}
 return redactPersonalData(result);
}
export async function preReviewVersion({draftId,versionNo,userId,consent},{db=prisma,...options}={}) {
 if(!consent)return {status:'unavailable',errorCode:'consent_required'};
 const version=await getDocumentVersionSnapshot(draftId,versionNo,userId,{db}),snapshot=version.contentJson;
 const template=await getTemplate(snapshot.template.templateId,db);
 const checks=checkSavedVersion(snapshot,template),identity={versionId:version.versionId,versionNo:version.versionNo,contentHash:version.contentHash};
 if(!checks.isValid)return {status:'blocked',...identity,checks};
 const {safeFields}=scrubReportFields(Object.entries(snapshot.fields).map(([key,value])=>({key,label:key,value})));
 const sources=[];const clauses=snapshot.clauses.map(c=>{
  const sourceId=`D${version.versionId}:C${c.id}`;sources.push({sourceId,clauseId:c.id,content:redactClause(c.legalText,snapshot.fields),citation:{title:c.title,clauseVersionId:c.clauseVersionId||null}});
  for(const s of c.sources)sources.push({sourceId:`D${version.versionId}:C${c.id}:S${s.sectionId}`,clauseId:c.id,content:s.excerpt,citation:s});
  return {id:c.id,title:c.title,legalText:redactClause(c.legalText,snapshot.fields)};
 });
 const input={...identity,fields:safeFields.map(f=>({...f,value:redactClause(f.value,snapshot.fields)})),clauses,sources,templateJurisdictions:template.states.map(s=>s.stateCode),deterministicWarnings:checks.warnings};
 if(containsPersonalData(JSON.stringify({fields:input.fields,clauses,sources})))return {status:'unavailable',...identity,errorCode:'personal_data_blocked'};
 try {
  const generated=await runStructured({...options,includeRunMetadata:true,db,provider:'ollama',feature:'pre-review',context:{userId,draftId,documentVersionId:version.versionId,documentContentHash:version.contentHash,retrievedSourceIds:sources.map(s=>s.sourceId)},input,schema:preReviewSchema,semantic:o=>{
   if(new Set(o.findings.map(f=>f.id)).size!==o.findings.length)return false;
   return o.findings.every(f=>new Set(f.clauseIds).size===f.clauseIds.length&&f.clauseIds.every(id=>clauses.some(c=>c.id===id))&&new Set(f.fieldKeys).size===f.fieldKeys.length&&f.fieldKeys.every(k=>Object.hasOwn(snapshot.fields,k))&&validateCitations(f.sourceIds,sources)&&f.sourceIds.every(id=>sources.some(s=>s.sourceId===id&&f.clauseIds.includes(s.clauseId)))&&!/(https?:|www\.|\b(?:section|article)\s+\d|\b(?:illegal|invalid|enforceable|legally binding|legally valid|approved|compliant)\b)/i.test(`${f.message} ${f.reviewQuestion}`));
  }});
  const output=generated.data;
  const result={status:'ready',...identity,checks,findings:output.findings,sources:sources.filter(s=>output.findings.some(f=>f.sourceIds.includes(s.sourceId))),disclaimer:'Advisory observations on this saved version only. This is not legal approval, deterministic validation or human review.'};
  try{await db.preReviewResult.create({data:{runId:generated.runId,documentVersionId:version.versionId,resultJson:result}});}catch{return {status:'unavailable',...identity,errorCode:'audit_unavailable'};}
  return {...result,runId:generated.runId};
 }catch(e){return {status:'unavailable',...identity,errorCode:safeErrorCode(e)};}
}
