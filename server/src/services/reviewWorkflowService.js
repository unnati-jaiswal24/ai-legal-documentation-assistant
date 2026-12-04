import {currentCollaboration,createCollaboration,collaborationCanRead,collaborationInclude,expertEligible,endCollaboration} from './collaborationService.js';
import {notifyReview} from './notificationService.js';
import {duration} from '../observability/metrics.js';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { getDocumentVersionSnapshot } from './documentExportService.js';
import { serializable, transitionDraft } from './draftStateService.js';
const fail=(message,status=409,code='review_conflict')=>{throw Object.assign(new Error(message),{status,code});};
const uuid=z.string().uuid();
const createSchema=z.object({draftId:uuid.optional(),documentId:uuid.optional(),versionNo:z.number().int().positive(),studentId:uuid.nullable().optional(),reviewerId:uuid.nullable().optional(),description:z.string().trim().min(5).max(3000),shareFeedback:z.boolean().optional(),handoverSummary:z.string().trim().max(3000).optional(),requestedCompletionAt:z.string().datetime().nullable().optional(),documentTitle:z.string().max(200).nullable().optional()}).strict();
const actionSchema=z.object({status:z.enum(['accepted','rejected','completed']),summary:z.string().trim().min(5).max(10000).optional(),outcome:z.enum(['REVIEWED','CHANGES_REQUESTED']).optional()}).strict();
const annotationSchema=z.object({clauseId:z.number().int().positive(),annotationType:z.enum(['COMMENT','ISSUE','SUGGESTED_CHANGE','QUESTION']),comment:z.string().trim().min(1).max(5000),suggestedText:z.string().trim().min(1).max(10000).optional()}).strict();
const feedbackSchema=z.object({aiRunId:uuid,findingId:z.string().min(1).max(80),decision:z.enum(['ACCEPTED','REJECTED','PARTIALLY_CORRECT','EDITED']),correctedData:z.string().trim().min(1).max(5000).optional()}).strict();
function parse(schema,body){const r=schema.safeParse(body);if(!r.success)fail(r.error.issues[0]?.message||'Invalid input.',400,'invalid_input');return r.data;}
async function student(tx,user){
 if(!user.roles?.includes('EXPERT'))return null;
 const profile=await tx.studentProfile.findUnique({where:{userId:user.id},include:{user:{select:{deletedAt:true,expert:true}}}});
 return profile?.user.deletedAt===null&&profile.user.expert?.verificationStatus==='VERIFIED'?profile:null;
}
async function audit(tx,user,action,id){await tx.auditLog.create({data:{userId:user.id,action,entityType:'ReviewRequest',entityId:id}});}
function serialize(r){return {id:r.requestId,clientId:r.clientId,studentId:r.studentId,reviewerId:r.studentId,documentId:r.draftId,documentTitle:r.documentTitle,clientName:r.client?.fullName,studentName:r.collaboration?.expertName||r.student?.user?.fullName,expertName:r.collaboration?.expertName||r.student?.user?.fullName,status:r.status,description:r.description,documentVersionId:r.documentVersionId,versionNo:r.documentVersion?.versionNo??null,contentHash:r.contentHash,outcome:r.outcome,requestedAt:r.requestedAt,requestedCompletionAt:r.requestedCompletionAt,review:r.review||null,collaborationId:r.collaborationId,roundNo:r.roundNo};}
async function ownedReview(tx,id,user,{write=false}={}){
 const r=await tx.reviewRequest.findUnique({where:{requestId:id},include:{documentVersion:true,review:true,client:{select:{fullName:true}},collaboration:{select:{expertName:true}},student:{select:{user:{select:{fullName:true}}}}}});
 if(!r)fail('Review request not found.',404,'review_not_found');
 const collaboration=r.collaborationId?await tx.documentCollaboration.findUnique({where:{collaborationId:r.collaborationId},include:collaborationInclude}):null;
 const sp=await student(tx,user),assigned=sp&&r.studentId===sp.studentId&&(!collaboration||collaborationCanRead(collaboration,user));
 if(write?!assigned:r.clientId!==user.id&&!assigned)fail('Review request not found.',404,'review_not_found');
 if(!r.documentVersionId)fail('This legacy request has no saved version. Request a new review.',409,'review_snapshot_unavailable');
 const v=await getDocumentVersionSnapshot(r.draftId,r.documentVersion.versionNo,r.clientId,{db:tx});
 if(v.versionId!==r.documentVersionId||v.contentHash!==r.contentHash)fail('Review version integrity failed.',409,'snapshot_integrity_error');
 if(write&&collaboration?.status!=='ACTIVE'&&collaboration)fail('Resume this collaboration before reviewing.');
 return {r,sp,version:v,assigned,collaboration};
}
export async function listReviewRequests(user,{db=prisma}={}){
 const sp=await student(db,user);
 const where={OR:[{clientId:user.id},...(sp?[{studentId:sp.studentId,OR:[{collaborationId:null},{collaboration:{status:{in:['PENDING','ACTIVE','PAUSED']}}}]},{studentId:null,status:'pending',documentVersionId:{not:null}}]:[])]};
 const rows=await db.reviewRequest.findMany({where,include:{documentVersion:{select:{versionNo:true}},review:true,client:{select:{fullName:true}},collaboration:{select:{expertName:true}},student:{select:{user:{select:{fullName:true}}}}},orderBy:{requestedAt:'desc'}});
 return rows.map(r=>sp&&r.studentId===null&&r.clientId!==user.id?{id:r.requestId,status:r.status,documentTitle:r.documentTitle,versionNo:r.documentVersion?.versionNo,requestedAt:r.requestedAt,available:true}:serialize(r));
}
export async function createReviewRequest(body,user,{db=prisma}={}){
 const b=parse(createSchema,body);if(b.studentId&&b.reviewerId&&b.studentId!==b.reviewerId)fail('Choose one expert.',400,'invalid_input');b.studentId=b.reviewerId||b.studentId;const draftId=b.draftId||b.documentId;if(!draftId||(b.draftId&&b.documentId&&b.draftId!==b.documentId))fail('Provide one owned draft.',400,'invalid_input');
 return serializable(db,async tx=>{
  const v=await getDocumentVersionSnapshot(draftId,b.versionNo,user.id,{db:tx});
  const draft=await tx.draft.findFirst({where:{draftId,userId:user.id}});
  const latest=await tx.documentVersion.findFirst({where:{draftId},orderBy:{versionNo:'desc'}});
  if(latest.versionId!==v.versionId)fail('Request review of the latest saved version.');
  if(draft.status==='IN_PROGRESS')fail('Your working draft has changes that are not in this saved version. Generate an updated version before requesting expert review.',409,'new_version_required');
  if(await tx.reviewRequest.findFirst({where:{draftId,status:{in:['pending','accepted']},documentVersionId:{not:null}}}))fail('A review is already active for this draft.');
  let collaboration=await currentCollaboration(tx,draftId);
  if(collaboration){
   if(!expertEligible(collaboration.expert))fail('Your expert is unavailable. Use Change expert before requesting another review.',409,'expert_change_required');
   if(collaboration.status==='PAUSED')fail('Resume the paused collaboration or change expert before sending another review.');
   const preferred=collaboration.expert.user.studentProfile.studentId;
   if(b.studentId&&b.studentId!==preferred)fail('This document is connected to another expert. Use Change expert first.',409,'expert_change_required');b.studentId=preferred;
  }
  if(b.studentId){const sp=await tx.studentProfile.findUnique({where:{studentId:b.studentId},include:{user:{include:{expert:true,userRoles:{include:{role:true}}}}}});if(!sp||sp.userId===user.id||sp.user.deletedAt||sp.user.expert?.verificationStatus!=='VERIFIED'||(!sp.user.expert?.isAvailable&&!collaboration)||!sp.user.userRoles.some(r=>r.role.roleName==='EXPERT'))fail('Choose a verified expert other than yourself.',400,'invalid_reviewer');}
  if(!collaboration&&b.studentId){const profile=await tx.studentProfile.findUnique({where:{studentId:b.studentId},include:{user:{select:{expert:true}}}});collaboration=await createCollaboration(tx,draft,profile.user.expert.expertId,user,{shareFeedback:b.shareFeedback,handoverSummary:b.handoverSummary});}
  const previousRound=collaboration?await tx.reviewRequest.aggregate({where:{collaborationId:collaboration.collaborationId},_max:{roundNo:true}}):null;
  await transitionDraft(tx,draft,'REVIEW_PENDING');
  const r=await tx.reviewRequest.create({data:{clientId:user.id,draftId,studentId:b.studentId||null,collaborationId:collaboration?.collaborationId||null,roundNo:collaboration?(previousRound._max.roundNo||0)+1:null,documentVersionId:v.versionId,contentHash:v.contentHash,documentTitle:v.contentJson.template.documentType,description:b.description,requestedCompletionAt:b.requestedCompletionAt?new Date(b.requestedCompletionAt):null},include:{documentVersion:{select:{versionNo:true}}}});
  await audit(tx,user,'REVIEW_REQUESTED',r.requestId);
  const previous=await tx.reviewRequest.findFirst({where:{draftId,requestId:{not:r.requestId},status:'completed',outcome:'CHANGES_REQUESTED'},select:{requestId:true}});
  await notifyReview(tx,r,{actorId:user.id,experts:true,type:previous?'REVIEW_RESUBMITTED':'REVIEW_REQUESTED',title:previous?'Updated agreement ready for review':'New agreement review request',message:`A client requested review of saved version ${b.versionNo}.`,eventKey:`review:${r.requestId}:requested`});
  return serialize(r);
 });
}
export async function getReview(id,user,{db=prisma}={}){
 const {r,version,assigned,collaboration}=await ownedReview(db,id,user);
 const [annotations,feedback,preReviews,messages]=await Promise.all([
 db.reviewAnnotation.findMany({where:{requestId:id},orderBy:{createdAt:'asc'}}),db.aiFeedback.findMany({where:{requestId:id},orderBy:{createdAt:'asc'}}),
 db.preReviewResult.findMany({where:{documentVersionId:version.versionId,run:{userId:r.clientId}},orderBy:{createdAt:'desc'},take:10}),db.reviewMessage.findMany({where:{requestId:id},include:{sender:{select:{fullName:true}}},orderBy:[{createdAt:'asc'},{messageId:'asc'}]})]);
 return {...serialize(r),collaboration:collaboration?{id:collaboration.collaborationId,status:collaboration.status,revision:collaboration.revision,chatId:collaboration.consultation?.consultationId,expertName:collaboration.expertName,handoverSummary:collaboration.handoverSummary,handoverFeedback:collaboration.handoverFeedback||[]}:null,messages:messages.map(message=>({id:message.messageId,senderId:message.senderUserId,senderName:message.sender.fullName,body:message.body,createdAt:message.createdAt})),canMessage:!collaboration&&!!r.studentId&&!['rejected','cancelled','interrupted'].includes(r.status),canRespond:!!assigned&&r.status==='pending'&&collaboration?.status!=='PAUSED',isOwner:r.clientId===user.id,canReview:!!assigned&&r.status==='accepted'&&(!collaboration||collaboration.status==='ACTIVE'),version:{versionNo:version.versionNo,contentHash:version.contentHash,contentJson:version.contentJson,contentText:version.contentText},annotations,feedback,preReviews:preReviews.map(p=>({runId:p.runId,...p.resultJson}))};
}
export async function updateReview(id,body,user,{db=prisma}={}){
 const b=parse(actionSchema,body);
 return serializable(db,async tx=>{
  // Lock via the draft write inside this transaction; concurrent accepts retry and recheck.
  const existing=await tx.reviewRequest.findUnique({where:{requestId:id},include:{documentVersion:true}});const sp=await student(tx,user);
  if(!existing||!sp||existing.clientId===user.id||existing.studentId&&existing.studentId!==sp.studentId)fail('Review request not found.',404,'review_not_found');
  if(!existing.documentVersionId)fail('Legacy reviews cannot be completed. Request a version-bound review.');
  if(b.status==='accepted'&&existing.status!=='pending'||b.status==='rejected'&&(existing.status!=='pending'||!existing.studentId)||b.status==='completed'&&existing.status!=='accepted')fail('This review transition is not allowed.');
  if(b.status==='completed'&&(!b.summary||!b.outcome))fail('Provide a summary and review outcome.',400,'invalid_input');
  if(b.status!=='completed'&&(b.summary||b.outcome))fail('Summary and outcome are only accepted on completion.',400,'invalid_input');
  const draftBefore=await tx.draft.findUnique({where:{draftId:existing.draftId}});
  let collaboration=existing.collaborationId?await tx.documentCollaboration.findUnique({where:{collaborationId:existing.collaborationId},include:collaborationInclude}):await currentCollaboration(tx,existing.draftId);
  if(collaboration&&(!collaborationCanRead(collaboration,user)||collaboration.expert.userId!==user.id))fail('This assignment is no longer available.',404);
  if(collaboration?.status==='PAUSED')fail('Resume this collaboration before reviewing.');
  if(b.status==='accepted'&&!collaboration)collaboration=await createCollaboration(tx,draftBefore,sp.user.expert.expertId,{id:existing.clientId},{auditActorId:user.id});
  if(b.status==='accepted'&&collaboration.status==='PENDING')collaboration=await tx.documentCollaboration.update({where:{collaborationId:collaboration.collaborationId},data:{status:'ACTIVE',revision:{increment:1}},include:collaborationInclude});
  if(b.status==='completed'&&collaboration?.status!=='ACTIVE'&&collaboration)fail('This collaboration is no longer active.');
  const v=await getDocumentVersionSnapshot(existing.draftId,existing.documentVersion.versionNo,existing.clientId,{db:tx});if(v.contentHash!==existing.contentHash)fail('Review version integrity failed.');
  const draft=await tx.draft.findUnique({where:{draftId:existing.draftId}});
  await transitionDraft(tx,draft,b.status==='accepted'?'UNDER_REVIEW':b.status==='rejected'?'GENERATED':b.outcome);
  const r=await tx.reviewRequest.update({where:{requestId:id},data:{status:b.status,studentId:sp.studentId,...(!existing.collaborationId&&collaboration?{collaborationId:collaboration.collaborationId,roundNo:((await tx.reviewRequest.aggregate({where:{collaborationId:collaboration.collaborationId},_max:{roundNo:true}}))._max.roundNo||0)+1}:{}),...(b.status==='completed'?{outcome:b.outcome}:{} )},include:{documentVersion:{select:{versionNo:true}}}});
  if(b.status==='rejected'&&collaboration?.status==='PENDING')await endCollaboration(tx,collaboration,{actorId:user.id,reason:'DECLINED'});
  if(b.status==='completed'){await tx.review.create({data:{requestId:id,studentId:sp.studentId,summary:b.summary}});await tx.studentProfile.update({where:{studentId:sp.studentId},data:{completedReviews:{increment:1}}});}
  await notifyReview(tx,r,{actorId:user.id,type:b.status==='completed'?(b.outcome==='CHANGES_REQUESTED'?'REVIEW_CHANGES_REQUESTED':'REVIEW_COMPLETED'):`REVIEW_${b.status.toUpperCase()}`,title:b.status==='accepted'?'Expert accepted your review':b.status==='rejected'?'Expert declined your review':b.outcome==='CHANGES_REQUESTED'?'Your expert requested changes':'Your expert review is complete',message:`Open feedback for saved version ${v.versionNo}.`,anchor:b.status==='completed'?'review-summary':null,eventKey:`review:${id}:${b.status}`});
  await audit(tx,user,`REVIEW_${b.status.toUpperCase()}`,id);if(b.status==='completed')duration('review.turnaround',Date.now()-existing.requestedAt.getTime());return serialize(r);
 });
}
export async function annotateReview(id,body,user,{db=prisma}={}){
 const b=parse(annotationSchema,body);if(b.annotationType==='SUGGESTED_CHANGE'&&!b.suggestedText||b.annotationType!=='SUGGESTED_CHANGE'&&b.suggestedText)fail('Suggested text is required only for suggested changes.',400,'invalid_input');
 return serializable(db,async tx=>{const {r,version}=await ownedReview(tx,id,user,{write:true});if(r.status!=='accepted')fail('Only active reviews accept annotations.');
  const clause=version.contentJson.clauses.find(c=>c.id===b.clauseId);if(!clause)fail('Choose a clause in this saved version.',400,'invalid_clause');
  await tx.draft.update({where:{draftId:r.draftId},data:{updatedAt:new Date()}});
  const a=await tx.reviewAnnotation.create({data:{requestId:id,documentVersionId:r.documentVersionId,clauseId:clause.id,clauseCode:clause.clauseCode,annotationType:b.annotationType,comment:b.comment,suggestedText:b.suggestedText||null,createdBy:user.id}});await audit(tx,user,'REVIEW_ANNOTATED',id);await notifyReview(tx,r,{actorId:user.id,type:'REVIEW_COMMENT',title:'Your expert added feedback',message:`An expert added a ${b.annotationType.toLowerCase().replaceAll('_',' ')} to your saved agreement.`,anchor:`clause-${b.clauseId}`,eventKey:`annotation:${a.annotationId}`});return a;});
}
export async function feedbackReview(id,body,user,{db=prisma}={}){
 const b=parse(feedbackSchema,body);if(b.decision==='EDITED'&&!b.correctedData)fail('Edited feedback needs a correction.',400,'invalid_input');
 return serializable(db,async tx=>{const {r}=await ownedReview(tx,id,user,{write:true});if(r.status!=='accepted')fail('Only active reviews accept feedback.');
  const result=await tx.preReviewResult.findFirst({where:{runId:b.aiRunId,documentVersionId:r.documentVersionId,run:{userId:r.clientId}}});
  if(!result?.resultJson.findings.some(f=>f.id===b.findingId))fail('Choose a saved finding for this version.',400,'invalid_finding');
  await tx.draft.update({where:{draftId:r.draftId},data:{updatedAt:new Date()}});
  const f=await tx.aiFeedback.upsert({where:{requestId_aiRunId_findingId_reviewerUserId:{requestId:id,aiRunId:b.aiRunId,findingId:b.findingId,reviewerUserId:user.id}},create:{requestId:id,reviewerUserId:user.id,...b},update:{decision:b.decision,correctedData:b.correctedData||null,approvedForEvaluation:false}});await audit(tx,user,'REVIEW_AI_FEEDBACK',id);return f;});
}
export async function finalizeDraft(draftId,body,user,{db=prisma}={}){
 const b=parse(z.object({versionNo:z.number().int().positive()}).strict(),body);
 return serializable(db,async tx=>{const v=await getDocumentVersionSnapshot(draftId,b.versionNo,user.id,{db:tx}),draft=await tx.draft.findFirst({where:{draftId,userId:user.id}}),latest=await tx.documentVersion.findFirst({where:{draftId},orderBy:{versionNo:'desc'}});
 if(latest.versionId!==v.versionId||!await tx.reviewRequest.findFirst({where:{draftId,documentVersionId:v.versionId,status:'completed',outcome:'REVIEWED',contentHash:v.contentHash}}))fail('Finalize the latest version only after its completed human review.');
 await transitionDraft(tx,draft,'FINALIZED');await audit(tx,user,'DOCUMENT_FINALIZED',String(v.versionId));return {status:'FINALIZED',versionNo:v.versionNo,contentHash:v.contentHash};});
}

export async function replyToReview(id,body,user,{db=prisma}={}) {
 parse(uuid,id);
 const input=parse(z.object({message:z.string().trim().min(1).max(5000),clientMessageId:uuid}).strict(),body);
 return serializable(db,async tx=>{
  const {r,assigned,collaboration}=await ownedReview(tx,id,user);
  if(collaboration&&!['ACTIVE','PAUSED'].includes(collaboration.status))fail('This document chat is not active.');
  if(!r.studentId||['rejected','cancelled','interrupted'].includes(r.status))fail('Replies are unavailable for this review.');
  const expert=await tx.studentProfile.findUnique({where:{studentId:r.studentId},include:{user:{include:{expert:true,userRoles:{include:{role:true}}}}}});
  const owner=await tx.user.findUnique({where:{userId:r.clientId},select:{deletedAt:true}});
  if(!expert||expert.user.deletedAt||expert.user.expert?.verificationStatus!=='VERIFIED'||!expert.user.userRoles.some(role=>role.role.roleName==='EXPERT')||!owner||owner.deletedAt)fail('The other participant is no longer available.');
  const where={requestId_senderUserId_clientMessageId:{requestId:id,senderUserId:user.id,clientMessageId:input.clientMessageId}};
  const old=await tx.reviewMessage.findUnique({where});if(old){if(old.body!==input.message)fail('This message identifier has already been used.');return old;}
  // Serialize replies with review lifecycle changes, without altering the saved version.
  await tx.draft.update({where:{draftId:r.draftId},data:{updatedAt:new Date()}});
  const message=await tx.reviewMessage.create({data:{requestId:id,senderUserId:user.id,clientMessageId:input.clientMessageId,body:input.message}});
  if(collaboration)await tx.consultationMessage.create({data:{consultationId:collaboration.consultation.consultationId,senderUserId:user.id,messageText:input.message,reviewRequestId:id,documentVersionNo:(await tx.documentVersion.findUnique({where:{versionId:r.documentVersionId}})).versionNo,sourceReviewMessageId:message.messageId}});
  await notifyReview(tx,r,{actorId:user.id,experts:!assigned,type:assigned?'REVIEW_EXPERT_REPLY':'REVIEW_CLIENT_REPLY',title:assigned?'Your expert replied':'Your client replied to review feedback',message:'Open the review conversation to read the reply.',anchor:'review-conversation',eventKey:`review-message:${message.messageId}`});
  await audit(tx,user,'REVIEW_MESSAGE_SENT',id);return message;
 });
}
