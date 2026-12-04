import {getDocumentCollaboration,inviteCollaboration,actOnCollaboration} from '../services/collaborationService.js';
import {z} from 'zod';
import {listNotifications} from '../services/notificationService.js';
import {expertDirectory} from '../services/expertDirectoryService.js';
import {productionReviewGate} from '../security/requestSecurity.js';
import {log} from '../observability/logger.js';
import {listReviewRequests,createReviewRequest,getReview,updateReview,annotateReview,feedbackReview,finalizeDraft,replyToReview} from '../services/reviewWorkflowService.js';
import { Router } from "express";
import { prisma } from "../lib/db.js";
import { requireAuth } from "../middlewares/authMiddleware.js";

export function createReviewRouter({db=prisma,authenticate=requireAuth}={}) {
  const router = Router();

  // Authenticated compatibility alias for the shared verified expert directory
  router.get("/students", authenticate, productionReviewGate(), async (_req, res) => {
    try {
      return res.json((await expertDirectory({db})).filter(e=>e.reviewerId).map(e=>({...e,id:e.reviewerId})));
    } catch (err) {
      log('error',"List students error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to list experts." });
    }
  });

  // All subsequent review and notification routes require authentication
  router.use(authenticate);

  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
  const endpoint=(fn,status=200)=>async(req,res)=>{try{return res.status(status).json(await fn(req));}catch(e){if(!e.status)log('error','review_operation_failed',{code:e.meta?.driverAdapterError?.cause?.originalCode||e.code||'request_failed'});return res.status(e.status|| (e.code==='P2002'?409:500)).json({error:e.status?e.message:e.code==='P2002'?'An active review already exists.':'Review operation failed.',code:e.status?e.code:'review_operation_failed'});}};
  router.get('/drafts/:id/collaboration',endpoint(req=>getDocumentCollaboration(req.params.id,req.user,{db})));
  router.post('/drafts/:id/collaboration',productionReviewGate(),endpoint(req=>inviteCollaboration(req.params.id,req.body,req.user,{db}),201));
  router.post('/collaborations/:id/actions',productionReviewGate(),endpoint(req=>actOnCollaboration(req.params.id,req.body,req.user,{db})));
  router.get('/review-requests',endpoint(req=>listReviewRequests(req.user,{db})));
  router.post('/review-requests',productionReviewGate(),endpoint(req=>createReviewRequest(req.body,req.user,{db}),201));
  router.get('/review-requests/:id',endpoint(req=>getReview(req.params.id,req.user,{db})));
  router.put('/review-requests/:id',productionReviewGate(),endpoint(req=>updateReview(req.params.id,req.body,req.user,{db})));
  router.post('/review-requests/:id/annotations',productionReviewGate(),endpoint(req=>annotateReview(req.params.id,req.body,req.user,{db}),201));
  router.post('/review-requests/:id/messages',productionReviewGate(),endpoint(req=>replyToReview(req.params.id,req.body,req.user,{db}),201));
  router.post('/review-requests/:id/feedback',productionReviewGate(),endpoint(req=>feedbackReview(req.params.id,req.body,req.user,{db})));
  router.post('/drafts/:id/finalize',endpoint(req=>finalizeDraft(req.params.id,req.body,req.user,{db})));

  router.get('/notifications',endpoint(async req=>{const result=await listNotifications(db,req.user.id,req.query);return req.query.limit||req.query.cursor?result:result.items;}));
  router.put('/notifications/read-all',endpoint(req=>db.notification.updateMany({where:{userId:req.user.id,read:false},data:{read:true}})));
  router.put('/notifications/:id/read',endpoint(async req=>{
    if(!z.string().uuid().safeParse(req.params.id).success)throw Object.assign(new Error('Invalid notification.'),{status:400});
    const result=await db.notification.updateMany({where:{notificationId:req.params.id,userId:req.user.id},data:{read:true}});
    if(!result.count)throw Object.assign(new Error('Notification not found.'),{status:404});return {ok:true,unreadCount:await db.notification.count({where:{userId:req.user.id,read:false}})};
  }));

  return router;
}

