import {log} from '../observability/logger.js';
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/db.js";
import {notify} from '../services/notificationService.js';
import {serializable} from '../services/draftStateService.js';
import { expertDirectory } from '../services/expertDirectoryService.js';
import { requireAuth } from "../middlewares/authMiddleware.js";

const createConsultationSchema = z.object({
  draftId: z.string().uuid(),
  expertId: z.coerce.number().int().positive().optional(),
  query: z.string().trim().min(5, "Query must be at least 5 characters"),
});

const postMessageSchema = z.object({
  messageText: z.string().trim().min(1, "Message text is required"),
});

export function createConsultationRouter({db=prisma,authenticate=requireAuth}={}) {
  const router = Router();

  // All consultation and expert routes require authentication
  router.use(["/experts", "/consultations"], authenticate);

  // GET /api/experts
  router.get("/experts", async (_req, res) => {
    try {
      return res.json(await expertDirectory({db}));
    } catch (err) {
      log('error',"Fetch experts error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to fetch experts." });
    }
  });

  // GET /api/consultations
  router.get("/consultations", async (req, res) => {
    try {
      const consultations = await db.consultation.findMany({
        where: {
          OR: [
            { draft: { userId: req.user.id } },
            { expert: { userId: req.user.id } },
          ],
        },
        orderBy: { createdAt: "desc" },
        include: {
          expert: { include: { user: true } },
          draft: { include: { template: { include: { documentType: true } } } },
          messages: {
            orderBy: { sentAt: "asc" },
            include: { sender: true },
          },
        },
      });

      return res.json(
        consultations.map((c) => ({
          id: c.consultationId,
          draftId: c.draftId,
          status: c.status.toLowerCase(),
          createdAt: c.createdAt.toISOString(),
          expert: c.expert
            ? {
                id: c.expert.expertId,
                name: c.expert.user.fullName,
              }
            : null,
          canReply: c.draft?.userId===req.user.id || c.expert?.userId===req.user.id && req.user.roles?.includes('EXPERT') && c.expert?.verificationStatus==='VERIFIED',
          draftTitle: c.draft?.template?.documentType?.typeName || "Draft Agreement",
          messages: c.messages.map((m) => ({
            id: m.messageId,
            senderId: m.senderUserId,
            senderName: m.sender.fullName,
            text: m.messageText,
            sentAt: m.sentAt.toISOString(),
          })),
        }))
      );
    } catch (err) {
      log('error',"Fetch consultations error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to fetch consultations." });
    }
  });

  router.post('/consultations',async(req,res)=>{
    const parsed=createConsultationSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0]?.message||'Invalid input'});
    try {
      const {draftId,expertId,query}=parsed.data;
      const consultation=await serializable(db,async tx=>{
        if(!await tx.draft.findFirst({where:{draftId,userId:req.user.id}}))throw Object.assign(new Error('Associated draft not found.'),{status:404});
        const expert=await tx.expert.findFirst({where:{...(expertId?{expertId}:{}),verificationStatus:'VERIFIED',isAvailable:true,user:{deletedAt:null,userId:{not:req.user.id},userRoles:{some:{role:{roleName:'EXPERT'}}}}},orderBy:{expertId:'asc'}});
        if(!expert)throw Object.assign(new Error('Choose an available verified expert other than yourself.'),{status:expertId?400:409});
        const item=await tx.consultation.create({data:{draftId,expertId:expert.expertId,status:'ASSIGNED',messages:{create:{senderUserId:req.user.id,messageText:query}}},include:{expert:{include:{user:true}},messages:{include:{sender:true}}}});
        await notify(tx,{recipients:[expert.userId],actorId:req.user.id,type:'CONSULTATION_REQUESTED',title:'A client asked about an agreement',message:'Open the consultation to read their question.',href:`/consultations?chat=${item.consultationId}`,eventKey:`consultation:${item.consultationId}:created`});
        await tx.auditLog.create({data:{userId:req.user.id,action:'CONSULTATION_REQUESTED',entityType:'Consultation',entityId:String(item.consultationId)}});return item;
      });
      return res.status(201).json({id:consultation.consultationId,draftId:consultation.draftId,status:consultation.status.toLowerCase(),expert:{id:consultation.expert.expertId,name:consultation.expert.user.fullName},messages:consultation.messages.map(message=>({id:message.messageId,senderId:message.senderUserId,senderName:message.sender.fullName,text:message.messageText,sentAt:message.sentAt.toISOString()}))});
    }catch(error){log('error','consultation_failed',{code:error.code||'request_failed'});return res.status(error.status||500).json({error:error.status?error.message:'Failed to create consultation.'});}
  });
  router.post('/consultations/:id/messages',async(req,res)=>{
    const parsed=postMessageSchema.safeParse(req.body),consultationId=Number(req.params.id);
    if(!parsed.success||!Number.isSafeInteger(consultationId)||consultationId<1)return res.status(400).json({error:'Provide a valid consultation and message.'});
    try {
      const message=await serializable(db,async tx=>{
        const item=await tx.consultation.findUnique({where:{consultationId},include:{draft:true,expert:true}});
        if(!item)throw Object.assign(new Error('Consultation not found.'),{status:404});
        const owner=item.draft.userId===req.user.id,assigned=item.expert?.userId===req.user.id&&item.expert.verificationStatus==='VERIFIED'&&req.user.roles?.includes('EXPERT');
        if(!owner&&!assigned)throw Object.assign(new Error('You are not a participant in this consultation.'),{status:403});
        const saved=await tx.consultationMessage.create({data:{consultationId,senderUserId:req.user.id,messageText:parsed.data.messageText},include:{sender:true}});
        if(assigned)await tx.consultation.update({where:{consultationId},data:{status:'ANSWERED'}});
        await notify(tx,{recipients:[owner?item.expert?.userId:item.draft.userId],actorId:req.user.id,type:owner?'CONSULTATION_CLIENT_REPLY':'CONSULTATION_EXPERT_REPLY',title:owner?'Your client replied':'Your expert replied',message:'Open the consultation to read the new message.',href:`/consultations?chat=${consultationId}`,eventKey:`consultation-message:${saved.messageId}`});
        return saved;
      });
      return res.status(201).json({id:message.messageId,consultationId,senderId:message.senderUserId,senderName:message.sender.fullName,text:message.messageText,sentAt:message.sentAt.toISOString()});
    }catch(error){log('error','consultation_message_failed',{code:error.code||'request_failed'});return res.status(error.status||500).json({error:error.status?error.message:'Failed to send message.'});}
  });
  return router;
}
