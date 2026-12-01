import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../lib/db.js';
import {requireAuth} from '../middlewares/authMiddleware.js';
import {productionReviewGate} from '../security/requestSecurity.js';
import {notify} from '../services/notificationService.js';
import {serializable} from '../services/draftStateService.js';
import {expertDirectory} from '../services/expertDirectoryService.js';
import {currentCollaboration,lockCollaborationDraft,collaborationInclude,collaborationCanRead,collaborationCanChat,publicCollaboration,collaborationFail as fail} from '../services/collaborationService.js';
import {log} from '../observability/logger.js';
const messageSchema=z.object({messageText:z.string().trim().min(1).max(5000),clientMessageId:z.string().uuid().optional(),reviewRequestId:z.string().uuid().nullable().optional()}).strict();
const messageJson=m=>({id:m.messageId,senderId:m.senderUserId,senderName:m.sender.fullName,text:m.messageText,sentAt:m.sentAt.toISOString(),reviewRequestId:m.reviewRequestId,versionNo:m.documentVersionNo});
export function createConsultationRouter({db=prisma,authenticate=requireAuth}={}){
 const router=Router();router.use(['/experts','/consultations'],authenticate);router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
 const endpoint=(fn,status=200)=>async(req,res)=>{try{res.status(status).json(await fn(req));}catch(e){if(!e.status)log('error','consultation_failed',{code:e.code||'request_failed'});res.status(e.status||500).json({error:e.status?e.message:'Consultation operation failed.',code:e.code||'consultation_failed'});}};
 router.get('/experts',endpoint(()=>expertDirectory({db})));
 router.get('/consultations',endpoint(async req=>{
  const rows=await db.consultation.findMany({where:{mergedIntoId:null,OR:[{draft:{userId:req.user.id}},{expert:{userId:req.user.id},collaboration:{status:{in:['PENDING','ACTIVE','PAUSED']}}}]},include:{collaboration:{include:collaborationInclude},aliases:{select:{consultationId:true}},draft:{include:{user:{select:{fullName:true}},template:{include:{documentType:true}}}},expert:{include:{user:true}},messages:{orderBy:[{sentAt:'asc'},{messageId:'asc'}],include:{sender:{select:{fullName:true}}}}},orderBy:{createdAt:'desc'}});
  const result=[];for(const c of rows){if(c.draft.userId!==req.user.id&&(!c.collaboration||!collaborationCanRead(c.collaboration,req.user)))continue;
   const reviews=c.collaborationId?await db.reviewRequest.findMany({where:{collaborationId:c.collaborationId},select:{requestId:true,roundNo:true,status:true,documentVersion:{select:{versionNo:true}}},orderBy:{roundNo:'desc'}}):[];
   result.push({id:c.consultationId,aliases:c.aliases.map(a=>a.consultationId),draftId:c.draftId,status:c.status.toLowerCase(),createdAt:c.createdAt.toISOString(),expert:c.expert?{id:c.expertId,name:c.collaboration?.expertName||c.expert.user.fullName}:null,isOwner:c.draft.userId===req.user.id,clientName:c.draft.user.fullName,canReply:!!c.collaboration&&collaborationCanChat(c.collaboration,req.user),collaboration:c.collaboration?publicCollaboration(c.collaboration,req.user):null,reviews:reviews.map(r=>({id:r.requestId,roundNo:r.roundNo,status:r.status,versionNo:r.documentVersion?.versionNo})),draftTitle:c.draft.template?.documentType?.typeName||'Draft Agreement',messages:c.messages.map(messageJson)});
  }return result;
 }));
 async function send(tx,item,input,user){
  const connection=item.collaboration;
  if(!connection||!collaborationCanRead(connection,user))fail('Conversation not found.',404);
  if(!collaborationCanChat(connection,user))fail(connection.status==='PENDING'?'Chat opens when the expert accepts this connection.':'This connection has ended. Its conversation is read-only.');
  let versionNo=null;
  if(input.reviewRequestId){const review=await tx.reviewRequest.findFirst({where:{requestId:input.reviewRequestId,collaborationId:connection.collaborationId},include:{documentVersion:{select:{versionNo:true}}}});if(!review)fail('Choose a review from this expert connection.',400);versionNo=review.documentVersion?.versionNo;}
  if(input.clientMessageId){const prior=await tx.consultationMessage.findUnique({where:{consultationId_senderUserId_clientMessageId:{consultationId:item.consultationId,senderUserId:user.id,clientMessageId:input.clientMessageId}},include:{sender:true}});if(prior){if(prior.messageText!==input.messageText||prior.reviewRequestId!==(input.reviewRequestId||null))fail('This message identifier has already been used.');return prior;}}
  const saved=await tx.consultationMessage.create({data:{consultationId:item.consultationId,senderUserId:user.id,messageText:input.messageText,clientMessageId:input.clientMessageId,reviewRequestId:input.reviewRequestId||null,documentVersionNo:versionNo},include:{sender:true}});
  const owner=connection.clientId===user.id;
  await notify(tx,{recipients:[owner?connection.expert.userId:connection.clientId],actorId:user.id,type:owner?'CONSULTATION_CLIENT_REPLY':'CONSULTATION_EXPERT_REPLY',title:owner?'Your client replied':'Your expert replied',message:'Open the document conversation to read the new message.',href:`/consultations?chat=${item.consultationId}`,eventKey:`consultation-message:${saved.messageId}`});return saved;
 }
 router.post('/consultations',productionReviewGate(),endpoint(async req=>{
  const parsed=z.object({draftId:z.string().uuid(),expertId:z.coerce.number().int().positive().optional(),query:z.string().trim().min(1).max(5000),clientMessageId:z.string().uuid().optional()}).strict().safeParse(req.body);if(!parsed.success)fail('Provide a document and question of up to 5,000 characters.',400);
  return serializable(db,async tx=>{const b=parsed.data,draft=await lockCollaborationDraft(tx,b.draftId);if(draft.userId!==req.user.id)fail('Document not found.',404);const c=await currentCollaboration(tx,b.draftId);if(!c)fail('Request an expert review first to connect this document to an expert.',409,'connection_required');if(b.expertId&&b.expertId!==c.expertId)fail('This document has another expert. Use Change expert first.');const item=await tx.consultation.findUnique({where:{collaborationId:c.collaborationId}});const m=await send(tx,{...item,collaboration:c},{messageText:b.query,clientMessageId:b.clientMessageId},req.user);return {id:item.consultationId,draftId:b.draftId,messages:[messageJson(m)]};});
 },201));
 router.post('/consultations/:id/messages',productionReviewGate(),endpoint(async req=>{
  const parsed=messageSchema.safeParse(req.body),id=Number(req.params.id);if(!parsed.success||!Number.isSafeInteger(id)||id<1)fail('Provide a conversation and message of up to 5,000 characters.',400);
  return serializable(db,async tx=>{let item=await tx.consultation.findUnique({where:{consultationId:id}});if(!item)fail('Conversation not found.',404);await lockCollaborationDraft(tx,item.draftId);if(item.mergedIntoId)item=await tx.consultation.findUnique({where:{consultationId:item.mergedIntoId}});const c=item.collaborationId?await tx.documentCollaboration.findUnique({where:{collaborationId:item.collaborationId},include:collaborationInclude}):null;return {...messageJson(await send(tx,{...item,collaboration:c},parsed.data,req.user)),consultationId:item.consultationId};});
 },201));return router;
}
