import {productionReviewGate} from '../security/requestSecurity.js';
import {log} from '../observability/logger.js';
import {listReviewRequests,createReviewRequest,getReview,updateReview,annotateReview,feedbackReview,finalizeDraft} from '../services/reviewWorkflowService.js';
import { Router } from "express";
import { prisma } from "../lib/db.js";
import { requireAuth } from "../middlewares/authMiddleware.js";

export function createReviewRouter({db=prisma,authenticate=requireAuth}={}) {
  const router = Router();

  // Public/Authenticated: GET /api/students - List verified law students
  router.get("/students", authenticate, productionReviewGate(), async (_req, res) => {
    try {
      const profiles = await db.studentProfile.findMany({
        where: { verificationStatus: "VERIFIED", user: { deletedAt: null } },
        include: {
          user: {
            select: {
              userId: true,
              fullName: true,
            },
          },
        },
        orderBy: { rating: "desc" },
      });

      return res.json(
        profiles.map((sp) => ({
          id: sp.studentId,
          userId: sp.userId,
          name: sp.user.fullName,
          university: sp.university,
          degree: sp.degree,
          academicYear: sp.academicYear,
          expertise: sp.expertise,
          verificationStatus: sp.verificationStatus.toLowerCase(),
          completedReviews: sp.completedReviews,
          rating: sp.rating,
        }))
      );
    } catch (err) {
      log('error',"List students error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to list law students." });
    }
  });

  // All subsequent review and notification routes require authentication
  router.use(authenticate);

  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
  const endpoint=(fn,status=200)=>async(req,res)=>{try{return res.status(status).json(await fn(req));}catch(e){return res.status(e.status|| (e.code==='P2002'?409:500)).json({error:e.status?e.message:e.code==='P2002'?'An active review already exists.':'Review operation failed.',code:e.status?e.code:'review_operation_failed'});}};
  router.get('/review-requests',endpoint(req=>listReviewRequests(req.user,{db})));
  router.post('/review-requests',productionReviewGate(),endpoint(req=>createReviewRequest(req.body,req.user,{db}),201));
  router.get('/review-requests/:id',endpoint(req=>getReview(req.params.id,req.user,{db})));
  router.put('/review-requests/:id',productionReviewGate(),endpoint(req=>updateReview(req.params.id,req.body,req.user,{db})));
  router.post('/review-requests/:id/annotations',productionReviewGate(),endpoint(req=>annotateReview(req.params.id,req.body,req.user,{db}),201));
  router.post('/review-requests/:id/feedback',productionReviewGate(),endpoint(req=>feedbackReview(req.params.id,req.body,req.user,{db})));
  router.post('/drafts/:id/finalize',endpoint(req=>finalizeDraft(req.params.id,req.body,req.user,{db})));

  // GET /api/notifications - User's notifications
  router.get("/notifications", async (req, res) => {
    try {
      const list = await db.notification.findMany({
        where: { userId: req.user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
      });

      return res.json(
        list.map((n) => ({
          id: n.notificationId,
          userId: n.userId,
          title: n.title,
          message: n.message,
          read: n.read,
          createdAt: n.createdAt.toISOString(),
        }))
      );
    } catch (err) {
      log('error',"Fetch notifications error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to load notifications." });
    }
  });

  // PUT /api/notifications/:id/read - Mark notification as read
  router.put("/notifications/:id/read", async (req, res) => {
    try {
      await db.notification.updateMany({
        where: {
          notificationId: req.params.id,
          userId: req.user.id,
        },
        data: { read: true },
      });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: "Failed to update notification." });
    }
  });

  return router;
}

