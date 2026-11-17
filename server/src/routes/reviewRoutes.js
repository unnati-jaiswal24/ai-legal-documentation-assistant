import { Router } from "express";
import { z } from "zod";
import { prisma, audit } from "../lib/db.js";
import { requireAuth } from "../middlewares/authMiddleware.js";

const createReviewRequestSchema = z.object({
  documentId: z.string().uuid().optional().nullable(),
  draftId: z.string().uuid().optional().nullable(),
  studentId: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(5, "Description must be at least 5 characters"),
  requestedCompletionAt: z.string().optional().nullable(),
  documentTitle: z.string().optional().nullable(),
});

const updateReviewRequestSchema = z.object({
  status: z.enum(["pending", "accepted", "completed", "rejected"]),
  summary: z.string().optional(),
  rating: z.number().int().min(1).max(5).optional(),
});

export function createReviewRouter() {
  const router = Router();

  // Public/Authenticated: GET /api/students - List verified law students
  router.get("/students", async (_req, res) => {
    try {
      const profiles = await prisma.studentProfile.findMany({
        where: { verificationStatus: "VERIFIED" },
        include: {
          user: {
            select: {
              userId: true,
              fullName: true,
              email: true,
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
          email: sp.user.email,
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
      console.error("List students error:", err);
      return res.status(500).json({ error: "Failed to list law students." });
    }
  });

  // All subsequent review and notification routes require authentication
  router.use(requireAuth);

  // GET /api/review-requests - List review requests for current user
  router.get("/review-requests", async (req, res) => {
    try {
      const userId = req.user.id;
      const isStudent = req.user.roles.includes("LAW_STUDENT");

      let whereClause;
      if (isStudent) {
        // If student, find their profile first
        const studentProfile = await prisma.studentProfile.findUnique({
          where: { userId },
        });
        whereClause = {
          OR: [
            { studentId: studentProfile ? studentProfile.studentId : undefined },
            { studentId: null, status: "pending" },
          ],
        };
      } else {
        // Client: requests they created
        whereClause = { clientId: userId };
      }

      const requests = await prisma.reviewRequest.findMany({
        where: whereClause,
        include: {
          client: {
            select: { userId: true, fullName: true, email: true },
          },
          student: {
            include: {
              user: { select: { fullName: true, email: true } },
            },
          },
          draft: {
            include: {
              template: { include: { documentType: true } },
            },
          },
          review: true,
        },
        orderBy: { requestedAt: "desc" },
      });

      return res.json(
        requests.map((r) => ({
          id: r.requestId,
          clientId: r.clientId,
          clientName: r.client?.fullName || "Client",
          studentId: r.studentId,
          studentName: r.student?.user?.fullName || null,
          documentId: r.draftId || r.requestId,
          documentTitle: r.documentTitle || r.draft?.template?.documentType?.typeName || "Legal Agreement",
          status: r.status,
          description: r.description,
          requestedAt: r.requestedAt.toISOString(),
          requestedCompletionAt: r.requestedCompletionAt ? r.requestedCompletionAt.toISOString() : null,
          review: r.review
            ? {
                id: r.review.reviewId,
                summary: r.review.summary,
                rating: r.review.rating,
                completedAt: r.review.completedAt.toISOString(),
              }
            : null,
        }))
      );
    } catch (err) {
      console.error("List review requests error:", err);
      return res.status(500).json({ error: "Failed to load review requests." });
    }
  });

  // POST /api/review-requests - Create a new review request
  router.post("/review-requests", async (req, res) => {
    const parse = createReviewRequestSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { draftId, documentId, studentId, description, requestedCompletionAt, documentTitle } = parse.data;
    const targetDraftId = draftId || documentId;

    try {
      let title = documentTitle;
      if (!title && targetDraftId) {
        const draft = await prisma.draft.findUnique({
          where: { draftId: targetDraftId },
          include: { template: { include: { documentType: true } } },
        });
        if (draft) {
          title = draft.template.documentType.typeName;
        }
      }

      const request = await prisma.reviewRequest.create({
        data: {
          clientId: req.user.id,
          draftId: targetDraftId || null,
          studentId: studentId || null,
          documentTitle: title || "Freelance Service Agreement",
          description,
          requestedCompletionAt: requestedCompletionAt ? new Date(requestedCompletionAt) : null,
          status: "pending",
        },
        include: {
          client: true,
          student: { include: { user: true } },
        },
      });

      // Notify the student if a specific student was selected
      if (studentId) {
        const studentProfile = await prisma.studentProfile.findUnique({ where: { studentId } });
        if (studentProfile) {
          await prisma.notification.create({
            data: {
              userId: studentProfile.userId,
              title: "New Review Request",
              message: `${req.user.fullName} requested a review of "${request.documentTitle}".`,
            },
          });
        }
      }

      await audit(prisma, req.user.id, "REVIEW_REQUESTED", "ReviewRequest", request.requestId);

      return res.status(201).json({
        id: request.requestId,
        clientId: request.clientId,
        clientName: req.user.fullName,
        studentId: request.studentId,
        studentName: request.student?.user?.fullName || null,
        documentId: request.draftId,
        documentTitle: request.documentTitle,
        status: request.status,
        description: request.description,
        requestedAt: request.requestedAt.toISOString(),
        requestedCompletionAt: request.requestedCompletionAt?.toISOString() || null,
      });
    } catch (err) {
      console.error("Create review request error:", err);
      return res.status(500).json({ error: "Failed to submit review request." });
    }
  });

  // PUT /api/review-requests/:id - Accept, reject, or complete a review request
  router.put("/review-requests/:id", async (req, res) => {
    const parse = updateReviewRequestSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid status" });
    }

    const { status, summary, rating } = parse.data;
    const { id } = req.params;

    try {
      const existing = await prisma.reviewRequest.findUnique({
        where: { requestId: id },
        include: { client: true },
      });

      if (!existing) {
        return res.status(404).json({ error: "Review request not found." });
      }

      // If user is a student accepting it, link their student profile
      let studentId = existing.studentId;
      if (status === "accepted" && !studentId) {
        const sp = await prisma.studentProfile.findUnique({ where: { userId: req.user.id } });
        if (sp) studentId = sp.studentId;
      }

      const updated = await prisma.reviewRequest.update({
        where: { requestId: id },
        data: {
          status,
          studentId,
        },
      });

      // If completed, record review summary
      if (status === "completed" && studentId && summary) {
        await prisma.review.create({
          data: {
            requestId: id,
            studentId,
            summary,
            rating: rating || 5,
          },
        });

        // Increment student completedReviews count
        await prisma.studentProfile.update({
          where: { studentId },
          data: { completedReviews: { increment: 1 } },
        });
      }

      // Notify the client
      await prisma.notification.create({
        data: {
          userId: existing.clientId,
          title: `Review ${status}`,
          message: `Your review request for "${existing.documentTitle}" was marked as ${status}.`,
        },
      });

      await audit(prisma, req.user.id, `REVIEW_${status.toUpperCase()}`, "ReviewRequest", id);

      return res.json({ ok: true, status: updated.status });
    } catch (err) {
      console.error("Update review request error:", err);
      return res.status(500).json({ error: "Failed to update review request." });
    }
  });

  // GET /api/notifications - User's notifications
  router.get("/notifications", async (req, res) => {
    try {
      const list = await prisma.notification.findMany({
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
      console.error("Fetch notifications error:", err);
      return res.status(500).json({ error: "Failed to load notifications." });
    }
  });

  // PUT /api/notifications/:id/read - Mark notification as read
  router.put("/notifications/:id/read", async (req, res) => {
    try {
      await prisma.notification.updateMany({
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

