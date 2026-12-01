import {z} from 'zod';
import {prisma} from '../lib/db.js';
import {serializable} from './draftStateService.js';
import {notify} from './notificationService.js';
const live=['PENDING','ACTIVE','PAUSED'];
export const collaborationFail=(message,status=409,code='collaboration_conflict')=>{throw Object.assign(new Error(message),{status,code});};
export const collaborationInclude={expert:{include:{user:{include:{userRoles:{include:{role:true}},studentProfile:true}}}},consultation:{select:{consultationId:true}}};
export function expertEligible(expert){return !!expert&&!expert.user.deletedAt&&expert.verificationStatus==='VERIFIED'&&expert.user.userRoles.some(row=>row.role.roleName==='EXPERT')&&!!expert.user.studentProfile;}
export async function currentCollaboration(tx,draftId){return tx.documentCollaboration.findFirst({where:{draftId,status:{in:live}},include:collaborationInclude});}
async function latestCollaboration(tx,draftId){return await currentCollaboration(tx,draftId)||tx.documentCollaboration.findFirst({where:{draftId,OR:[{endReason:null},{endReason:{not:'HISTORICAL'}}]},include:collaborationInclude,orderBy:[{updatedAt:'desc'},{sequenceNo:'desc'}]});}
export async function lockCollaborationDraft(tx,draftId){const draft=await tx.draft.findUnique({where:{draftId}});if(!draft)collaborationFail('Document not found.',404);await tx.draft.update({where:{draftId},data:{updatedAt:new Date()}});return draft;}
async function audit(tx,actorId,action,id){await tx.auditLog.create({data:{userId:actorId,action,entityType:'DocumentCollaboration',entityId:id}});}
export function collaborationCanRead(collaboration,user){return collaboration.clientId===user.id||live.includes(collaboration.status)&&expertEligible(collaboration.expert)&&collaboration.expert.userId===user.id;}
export function collaborationCanChat(collaboration,user){return ['ACTIVE','PAUSED'].includes(collaboration.status)&&expertEligible(collaboration.expert)&&(collaboration.clientId===user.id||collaboration.expert.userId===user.id);}
export function publicCollaboration(row,user){if(!row)return null;const owner=row.clientId===user.id,usable=expertEligible(row.expert);
 return {id:row.collaborationId,draftId:row.draftId,clientId:row.clientId,expertId:row.expertId,reviewerId:row.expert.user.studentProfile?.studentId,expertName:row.expertName,status:row.status,revision:row.revision,sequenceNo:row.sequenceNo,createdAt:row.createdAt,endedAt:row.endedAt,endReason:row.endReason,pauseReason:row.pauseReason,pausedByUserId:row.pausedByUserId,expertUnavailable:!usable,isOwner:owner,chatId:row.consultation?.consultationId,canChat:collaborationCanChat(row,user),canManage:owner||live.includes(row.status)&&row.expert.userId===user.id,canResume:row.status==='PAUSED'&&row.pausedByUserId===user.id,handoverNote:owner?row.handoverNote:null,handoverSummary:row.handoverSummary,handoverFeedback:row.handoverFeedback||[],canReview:row.status==='ACTIVE'&&usable};
}
export async function getDocumentCollaboration(draftId,user,{db=prisma}={}){
 const draft=await db.draft.findUnique({where:{draftId},select:{userId:true}});if(!draft)collaborationFail('Document not found.',404);
 const row=await latestCollaboration(db,draftId);if(draft.userId!==user.id&&(!row||!collaborationCanRead(row,user)))collaborationFail('Document not found.',404);
 const history=draft.userId===user.id?await db.documentCollaboration.findMany({where:{draftId},include:collaborationInclude,orderBy:{sequenceNo:'desc'}}):row?[row]:[];
 return {current:row?{...publicCollaboration(row,user),reviews:await db.reviewRequest.findMany({where:{collaborationId:row.collaborationId},select:{requestId:true,roundNo:true,status:true,outcome:true,documentVersion:{select:{versionNo:true}}},orderBy:{roundNo:'desc'}})}:null,history:history.map(item=>publicCollaboration(item,user))};
}
export async function createCollaboration(tx,draft,expertId,actor,{shareFeedback=false,handoverSummary='',auditActorId=actor.id}={}) {
 if(draft.userId!==actor.id)collaborationFail('Only the document owner can choose an expert.',403);
 if(await currentCollaboration(tx,draft.draftId))collaborationFail('This document already has an expert. Use Change expert to end the current connection first.');
 const expert=await tx.expert.findUnique({where:{expertId},include:{user:{include:{userRoles:{include:{role:true}},studentProfile:true}}}});
 if(!expertEligible(expert)||!expert.isAvailable||expert.userId===actor.id)collaborationFail('Choose an available verified expert other than yourself.',400,'invalid_expert');
 const last=await latestCollaboration(tx,draft.draftId),max=await tx.documentCollaboration.aggregate({where:{draftId:draft.draftId},_max:{sequenceNo:true}});
 let feedback=[];
 if(shareFeedback){const previous=await tx.reviewRequest.findMany({where:{draftId:draft.draftId,documentVersionId:{not:null},studentId:{not:null}},include:{review:true,annotations:true,student:{select:{user:{select:{fullName:true}}}},documentVersion:{select:{versionNo:true}}},orderBy:{requestedAt:'asc'}});
  feedback=previous.filter(row=>row.status==='completed'&&row.review).map(row=>({requestId:row.requestId,versionNo:row.documentVersion.versionNo,expertName:row.student?.user.fullName||'Former expert',status:row.status,outcome:row.outcome,summary:row.review?.summary||null,completedAt:row.review?.completedAt?.toISOString()||null,comments:row.annotations.map(note=>({clauseId:note.clauseId,type:note.annotationType,comment:note.comment,suggestedText:note.suggestedText,createdAt:note.createdAt.toISOString()}))}));}
 const row=await tx.documentCollaboration.create({data:{draftId:draft.draftId,clientId:draft.userId,expertId,expertName:expert.user.fullName,sequenceNo:(max._max.sequenceNo||0)+1,previousCollaborationId:last?.collaborationId||null,handoverSummary:handoverSummary.trim()||null,handoverFeedback:feedback},include:collaborationInclude});
 await tx.consultation.create({data:{draftId:draft.draftId,expertId,collaborationId:row.collaborationId,status:'ASSIGNED'}});
 await audit(tx,auditActorId,'COLLABORATION_INVITED',row.collaborationId);return {...row,expert};
}
export async function endCollaboration(tx,row,{actorId,reason,note='',closed=false}) {
 if(!live.includes(row.status))collaborationFail('This collaboration has already ended.');
 const updated=await tx.documentCollaboration.update({where:{collaborationId:row.collaborationId},data:{status:closed?'CLOSED':'NEEDS_REPLACEMENT',revision:{increment:1},endedAt:new Date(),endReason:reason,handoverNote:note.trim()||null,pausedByUserId:null,pauseReason:null}});
 await tx.reviewRequest.updateMany({where:{collaborationId:row.collaborationId,status:{in:['pending','accepted']}},data:{status:'interrupted'}});
 await tx.consultation.updateMany({where:{collaborationId:row.collaborationId},data:{status:'CLOSED'}});
 const draft=await tx.draft.findUnique({where:{draftId:row.draftId}});if(draft&&['REVIEW_PENDING','UNDER_REVIEW'].includes(draft.status))await tx.draft.update({where:{draftId:row.draftId},data:{status:'GENERATED'}});
 await notify(tx,{recipients:[row.clientId],actorId,type:'COLLABORATION_ENDED',title:closed?'Document collaboration closed':'Choose another expert to continue',message:reason==='CLIENT_CHANGED'?'Your previous expert connection has ended.':'Your expert is no longer continuing this collaboration. Saved versions and submitted feedback are preserved.',href:`/drafts/${row.draftId}/documents#expert-collaboration`,eventKey:`collaboration:${row.collaborationId}:ended:client`});
 await notify(tx,{recipients:[row.expert.userId],actorId,type:'COLLABORATION_ENDED',title:'Your document assignment has ended',message:'Access to this document and its conversation has ended. Your submitted feedback is preserved.',href:'/reviews',eventKey:`collaboration:${row.collaborationId}:ended:expert`});
 await audit(tx,actorId,'COLLABORATION_ENDED',row.collaborationId);return updated;
}
const actionSchema=z.object({action:z.enum(['accept','decline','pause','resume','change','leave','close']),expectedRevision:z.number().int().min(0),confirm:z.boolean().optional(),note:z.string().trim().max(3000).default('')}).strict();
export async function actOnCollaboration(id,body,user,{db=prisma}={}){
 const result=actionSchema.safeParse(body);if(!result.success)collaborationFail(result.error.issues[0].message,400);const input=result.data;
 return serializable(db,async tx=>{
  const initial=await tx.documentCollaboration.findUnique({where:{collaborationId:id}});if(!initial)collaborationFail('Collaboration not found.',404);
  await lockCollaborationDraft(tx,initial.draftId);
  const row=await tx.documentCollaboration.findUnique({where:{collaborationId:id},include:collaborationInclude});const owner=row.clientId===user.id,expert=row.expert.userId===user.id&&user.roles?.includes('EXPERT');
  if(!owner&&!expert)collaborationFail('Collaboration not found.',404);
  if(row.revision!==input.expectedRevision)collaborationFail('This collaboration changed. Refresh before continuing.',409,'stale_collaboration');
  if(!live.includes(row.status))collaborationFail('This collaboration has ended. Refresh to view its history.');
  if(['change','close'].includes(input.action)&&!owner||['accept','decline','leave'].includes(input.action)&&!expert)collaborationFail('This action is unavailable for your account.',403);
  if(['change','close','leave','decline'].includes(input.action)){
   if(input.confirm!==true)collaborationFail('Confirm that this assignment and expert access will end.',400);
   if(input.action==='decline'&&row.status!=='PENDING')collaborationFail('Use Unable to continue for an active collaboration.');
   return endCollaboration(tx,row,{actorId:user.id,reason:{change:'CLIENT_CHANGED',close:'CLIENT_CLOSED',leave:'EXPERT_LEFT',decline:'DECLINED'}[input.action],note:input.note,closed:input.action==='close'});
  }
  if(!expertEligible(row.expert))collaborationFail('This expert is unavailable. Choose another expert.');
  if(input.action==='accept'&&row.status!=='PENDING'||input.action==='pause'&&row.status!=='ACTIVE'||input.action==='resume'&&(row.status!=='PAUSED'||row.pausedByUserId!==user.id))collaborationFail('This action is unavailable in the current state.');
  const status=input.action==='pause'?'PAUSED':'ACTIVE';
  const updated=await tx.documentCollaboration.update({where:{collaborationId:id},data:{status,revision:{increment:1},pausedByUserId:status==='PAUSED'?user.id:null,pauseReason:status==='PAUSED'?input.note||null:null}});
  await notify(tx,{recipients:[owner?row.expert.userId:row.clientId],actorId:user.id,type:'COLLABORATION_UPDATED',title:input.action==='accept'?'Expert connection accepted':input.action==='pause'?'Document collaboration paused':'Document collaboration resumed',message:input.note||'Open the document conversation for the latest collaboration status.',href:`/consultations?chat=${row.consultation.consultationId}`,eventKey:`collaboration:${id}:revision:${updated.revision}`});
  await audit(tx,user.id,`COLLABORATION_${input.action.toUpperCase()}`,id);return updated;
 });
}
export async function endCollaborationsForUser(tx,userId,{actorId,reason='EXPERT_UNAVAILABLE',clientDeleted=false}) {
 const rows=await tx.documentCollaboration.findMany({where:{status:{in:live},...(clientDeleted?{OR:[{clientId:userId},{expert:{userId}}]}:{expert:{userId}})},include:collaborationInclude,orderBy:{draftId:'asc'}});
 for(const row of rows){await lockCollaborationDraft(tx,row.draftId);await endCollaboration(tx,row,{actorId,reason,closed:row.clientId===userId});}
}
export async function inviteCollaboration(draftId,body,user,{db=prisma}={}) {
 const parsed=z.object({expertId:z.number().int().positive(),shareFeedback:z.boolean().default(false),handoverSummary:z.string().trim().max(3000).default('')}).strict().safeParse(body);
 if(!parsed.success)collaborationFail('Choose an expert and valid handover details.',400);
 return serializable(db,async tx=>{const draft=await lockCollaborationDraft(tx,draftId);if(!await latestCollaboration(tx,draftId))collaborationFail('Choose your first expert when requesting a document review.');const row=await createCollaboration(tx,draft,parsed.data.expertId,user,parsed.data);const pool=await tx.reviewRequest.findFirst({where:{draftId,status:'pending',studentId:null,documentVersionId:{not:null}}});if(pool)await tx.reviewRequest.update({where:{requestId:pool.requestId},data:{studentId:row.expert.user.studentProfile.studentId,collaborationId:row.collaborationId,roundNo:1}});await notify(tx,{recipients:[row.expert.userId],actorId:user.id,type:'COLLABORATION_INVITED',title:'A client invited you to review an agreement',message:'Accept or decline this document connection. Its chat opens after acceptance.',href:`/consultations?chat=${(await tx.consultation.findUnique({where:{collaborationId:row.collaborationId}})).consultationId}`,eventKey:`collaboration:${row.collaborationId}:invited`});return publicCollaboration(await tx.documentCollaboration.findUnique({where:{collaborationId:row.collaborationId},include:collaborationInclude}),user);});
}
