import { editableStatus,serializable as transaction } from './draftStateService.js';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { coerceSuggestion } from '../ai/guards/scopeGuard.js';
import { matchesSavedAnswer } from '../ai/guards/intakeChanges.js';

export class FieldProvenanceError extends Error {
  constructor(message,code='field_conflict',status=409) { super(message);Object.assign(this,{code,status}); }
}
const revision=z.number().int().min(0).max(2147483646);
export const saveAnswersSchema=z.object({values:z.array(z.object({fieldId:z.coerce.number().int().positive(),value:z.union([z.string().max(10000),z.number().finite(),z.boolean()]),expectedRevision:revision.optional()}).strict()).max(200)}).strict();
export const confirmSuggestionSchema=z.object({expectedRevision:revision}).strict();
export const emptyDecisionSchema=z.object({}).strict();
const uuid=z.string().uuid();
export function parseFieldInput(schema,input) {
  const parsed=schema.safeParse(input);
  if(!parsed.success)throw new FieldProvenanceError('Check the supplied fields.','invalid_input',400);
  return parsed.data;
}
async function lockOwnedDraft(tx,draftId,userId,edit=false) {
  parseFieldInput(uuid,draftId);
  const draft=await tx.draft.findFirst({where:{draftId,userId}});
  if(!draft)throw new FieldProvenanceError('Draft not found.','draft_not_found',404);
  await tx.draft.update({where:{draftId},data:{updatedAt:new Date(),...(edit?{status:editableStatus(draft.status)}:{})}});
  return draft;
}
async function audit(tx,userId,action,entityType,entityId) {
  await tx.auditLog.create({data:{userId,action,entityType,entityId:String(entityId)}});
}
export function serializeAnswer(row) {
  return {fieldId:row.fieldId,value:row.value,source:row.source,confirmedAt:row.confirmedAt?.toISOString()||null,revision:row.revision,suggestionId:row.suggestionId||null};
}
export function serializeSuggestion(row,field,answer) {
  return {suggestionId:row.suggestionId,fieldId:row.fieldId,fieldKey:field.fieldKey,value:row.value,confidence:row.confidence,evidence:row.evidence,baseAnswerRevision:row.baseAnswerRevision,
    status:row.status,createdAt:row.createdAt.toISOString(),decidedAt:row.decidedAt?.toISOString()||null,isStale:row.baseAnswerRevision!==(answer?.revision||0)};
}
/** Persist product proposals, never raw conversations or accepted answers. */
export async function storeIntakeSuggestions(draft,result,userId,{db=prisma,consentVersion}={}) {
  parseFieldInput(z.literal('ai-consent:v4'),consentVersion);
  if(!uuid.safeParse(result.runId).success)throw new FieldProvenanceError('Suggestion receipt is unavailable.','suggestions_unavailable',503);
  return transaction(db,async tx=>{
    const owned=await lockOwnedDraft(tx,draft.draftId,userId);
    const run=await tx.aiRun.findFirst({where:{runId:result.runId,userId,draftId:draft.draftId,feature:'intake',status:'SUCCEEDED'}});
    if(!run||owned.templateId!==draft.templateId)throw new FieldProvenanceError('Suggestion receipt is unavailable.','suggestions_unavailable',503);
    const proposals=result.fieldSuggestions;
    if(!Array.isArray(proposals)||proposals.length>50||new Set(proposals.map(s=>s.fieldKey)).size!==proposals.length)throw new FieldProvenanceError('Invalid suggestions.','suggestions_unavailable',503);
    const fields=await tx.templateField.findMany({where:{templateId:owned.templateId},include:{options:true}});
    const oldAnswers=await tx.draftFieldValue.findMany({where:{draftId:draft.draftId},include:{suggestion:true}});
    const now=new Date(),saved=[];
    for(const proposal of proposals) {
      const field=fields.find(f=>f.fieldKey===proposal.fieldKey);
      if(!field)throw new FieldProvenanceError('Suggestion field is no longer available.','stale_suggestion');
      const value=coerceSuggestion(field,proposal.value);
      // Recheck after inference while holding the draft lock: another tab may
      // already have saved this value. Do not create a redundant receipt.
      if(matchesSavedAnswer(field,value,oldAnswers.find(answer=>answer.fieldId===field.fieldId)))continue;
      const base=draft.fieldValues.find(v=>v.fieldId===field.fieldId);
      await tx.aiFieldSuggestion.updateMany({where:{draftId:draft.draftId,fieldId:field.fieldId,status:'PENDING'},data:{status:'SUPERSEDED',decidedAt:now}});
      const row=await tx.aiFieldSuggestion.create({data:{draftId:draft.draftId,fieldId:field.fieldId,aiRunId:run.runId,value,confidence:proposal.confidence,consentVersion,evidence:proposal.evidence,baseAnswerRevision:base?.revision||0}});
      saved.push(serializeSuggestion(row,field,oldAnswers.find(a=>a.fieldId===field.fieldId)));
    }
    if(saved.length)await audit(tx,userId,'AI_FIELD_SUGGESTIONS_CREATED','AiRun',run.runId);
    return saved;
  });
}
export async function listFieldSuggestions(draftId,userId,{db=prisma}={}) {
  parseFieldInput(uuid,draftId);
  const draft=await db.draft.findFirst({where:{draftId,userId},include:{fieldValues:{include:{suggestion:true}},fieldSuggestions:{where:{status:'PENDING'},orderBy:{createdAt:'asc'},include:{field:{include:{options:true}}}}}});
  if(!draft)throw new FieldProvenanceError('Draft not found.','draft_not_found',404);
  return draft.fieldSuggestions.filter(s=>!matchesSavedAnswer(s.field,s.value,draft.fieldValues.find(a=>a.fieldId===s.fieldId))).map(s=>serializeSuggestion(s,s.field,draft.fieldValues.find(a=>a.fieldId===s.fieldId)));
}
export async function decideFieldSuggestion(draftId,suggestionId,userId,decision,input,{db=prisma}={}) {
  if(!uuid.safeParse(suggestionId).success)throw new FieldProvenanceError('Invalid suggestion.','invalid_input',400);
  const parsed=parseFieldInput(decision==='CONFIRM'?confirmSuggestionSchema:emptyDecisionSchema,input);
  return transaction(db,async tx=>{
    const draft=await lockOwnedDraft(tx,draftId,userId);
    const suggestion=await tx.aiFieldSuggestion.findFirst({where:{suggestionId,draftId},include:{field:{include:{options:true}}}});
    if(!suggestion)throw new FieldProvenanceError('Suggestion not found.','suggestion_not_found',404);
    const current=await tx.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId,fieldId:suggestion.fieldId}}});
    if(decision==='DISMISS') {
      if(suggestion.status==='DISMISSED')return {suggestionId,status:'DISMISSED'};
      if(suggestion.status!=='PENDING')throw new FieldProvenanceError('This suggestion already has a decision.','suggestion_decided');
      await tx.aiFieldSuggestion.update({where:{suggestionId},data:{status:'DISMISSED',decidedAt:new Date()}});
      await audit(tx,userId,'AI_FIELD_SUGGESTION_DISMISSED','AiFieldSuggestion',suggestionId);
      return {suggestionId,status:'DISMISSED'};
    }
    if(suggestion.status==='CONFIRMED'&&current?.suggestionId===suggestionId&&current.source==='USER_CONFIRMED_AI')return {suggestionId,status:'CONFIRMED',answer:serializeAnswer(current)};
    if(suggestion.status!=='PENDING')throw new FieldProvenanceError('This suggestion already has a decision.','suggestion_decided');
    if(suggestion.field.templateId!==draft.templateId||parsed.expectedRevision!==suggestion.baseAnswerRevision||(current?.revision||0)!==suggestion.baseAnswerRevision)throw new FieldProvenanceError('The saved answer changed. Reload or request a new suggestion.','stale_suggestion');
    coerceSuggestion(suggestion.field,suggestion.value);
    await tx.draft.update({where:{draftId},data:{status:editableStatus(draft.status)}});
    const confirmedAt=new Date();
    await tx.aiFieldSuggestion.update({where:{suggestionId},data:{status:'CONFIRMED',decidedAt:confirmedAt}});
    const data={value:suggestion.value,source:'USER_CONFIRMED_AI',confirmedAt,suggestionId,revision:(current?.revision||0)+1};
    // Native UPSERT executes INSERT guards before detecting an existing answer.
    const answer=current?await tx.draftFieldValue.update({where:{draftId_fieldId:{draftId,fieldId:suggestion.fieldId}},data}):await tx.draftFieldValue.create({data:{draftId,fieldId:suggestion.fieldId,...data}});
    await audit(tx,userId,'AI_FIELD_SUGGESTION_CONFIRMED','AiFieldSuggestion',suggestionId);
    return {suggestionId,status:'CONFIRMED',answer:serializeAnswer(answer)};
  });
}
/** A manual value write cannot author AI provenance or a confirmation timestamp. */
export async function saveDraftAnswers(draftId,userId,input,{db=prisma}={}) {
  const {values}=parseFieldInput(saveAnswersSchema,input);
  return transaction(db,async tx=>{
    const draft=await lockOwnedDraft(tx,draftId,userId,true);
    const ids=values.map(v=>v.fieldId);
    if(new Set(ids).size!==ids.length||await tx.templateField.count({where:{templateId:draft.templateId,fieldId:{in:ids}}})!==ids.length)throw new FieldProvenanceError('Values must refer to unique fields in this draft template.','invalid_input',400);
    const rows=[];
    for(const item of values) {
      const current=await tx.draftFieldValue.findUnique({where:{draftId_fieldId:{draftId,fieldId:item.fieldId}}});
      if(item.expectedRevision!==undefined&&item.expectedRevision!==(current?.revision||0))throw new FieldProvenanceError('An answer changed. Reload before saving.','stale_answer');
      const value=String(item.value);
      if(current&&current.value===value&&current.source!=='AI_SUGGESTED'){rows.push(serializeAnswer(current));continue;}
      const data={value,source:'USER',confirmedAt:new Date(),suggestionId:null,revision:(current?.revision||0)+1};
      const row=await tx.draftFieldValue.upsert({where:{draftId_fieldId:{draftId,fieldId:item.fieldId}},update:data,create:{draftId,fieldId:item.fieldId,...data}});
      rows.push(serializeAnswer(row));
    }
    if(values.length)await audit(tx,userId,'DRAFT_ANSWERS_SAVED','Draft',draftId);
    return {values:rows};
  });
}
