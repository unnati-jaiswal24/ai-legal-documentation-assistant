import {log} from '../observability/logger.js';
import { Router } from "express";
import { z } from "zod";
import { prisma, audit } from "../lib/db.js";
import { requireAuth } from "../middlewares/authMiddleware.js";

const createConsultationSchema = z.object({
  draftId: z.string().uuid(),
  expertId: z.coerce.number().int().positive().optional(),
  query: z.string().trim().min(5, "Query must be at least 5 characters"),
});

const postMessageSchema = z.object({
  messageText: z.string().trim().min(1, "Message text is required"),
});

export function createConsultationRouter() {
  const router = Router();

  // All consultation and expert routes require authentication
  router.use(["/experts", "/consultations"], requireAuth);

  // GET /api/experts
  router.get("/experts", async (_req, res) => {
    try {
      const experts = await prisma.expert.findMany({
        where: { verificationStatus: "VERIFIED", user: { deletedAt: null } },
        include: {
          user: true,
          specializations: { include: { specialization: true } },
          languages: true,
        },
      });

      return res.json(
        experts.map((e) => ({
          id: e.expertId,
          name: e.user.fullName,
          barCouncilId: e.barCouncilId,
          specialization: e.specializations.map((s) => s.specialization.specializationName).join(", "),
          isAvailable: e.isAvailable,
          languages: e.languages.map((l) => l.languageCode),
        }))
      );
    } catch (err) {
      log('error',"Fetch experts error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to fetch advocates." });
    }
  });

  // GET /api/consultations
  router.get("/consultations", async (req, res) => {
    try {
      const consultations = await prisma.consultation.findMany({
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

  // POST /api/consultations
  router.post("/consultations", async (req, res) => {
    const parse = createConsultationSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { draftId, expertId, query } = parse.data;

    try {
      const draft = await prisma.draft.findFirst({
        where: { draftId, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Associated draft not found." });
      }

      // If no expert was chosen, pick an available verified expert
      let assignedExpertId = expertId;
      if (!assignedExpertId) {
        const defaultExpert = await prisma.expert.findFirst({
          where: { verificationStatus: "VERIFIED", isAvailable: true },
        });
        assignedExpertId = defaultExpert?.expertId;
      }

      const consultation = await prisma.consultation.create({
        data: {
          draftId,
          expertId: assignedExpertId || null,
          status: assignedExpertId ? "ASSIGNED" : "OPEN",
          messages: {
            create: [
              {
                senderUserId: req.user.id,
                messageText: query,
              },
            ],
          },
        },
        include: {
          expert: { include: { user: true } },
          messages: { include: { sender: true } },
        },
      });

      await audit(prisma, req.user.id, "CONSULTATION_REQUESTED", "Consultation", consultation.consultationId);

      return res.status(201).json({
        id: consultation.consultationId,
        draftId: consultation.draftId,
        status: consultation.status.toLowerCase(),
        expert: consultation.expert
          ? {
              id: consultation.expert.expertId,
              name: consultation.expert.user.fullName,
            }
          : null,
        messages: consultation.messages.map((m) => ({
          id: m.messageId,
          senderId: m.senderUserId,
          senderName: m.sender.fullName,
          text: m.messageText,
          sentAt: m.sentAt.toISOString(),
        })),
      });
    } catch (err) {
      log('error',"Create consultation error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to create consultation." });
    }
  });

  // POST /api/consultations/:id/messages
  router.post("/consultations/:id/messages", async (req, res) => {
    const parse = postMessageSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid message text" });
    }

    const consultationId = parseInt(req.params.id, 10);
    if (Number.isNaN(consultationId)) {
      return res.status(400).json({ error: "Invalid consultation ID" });
    }

    try {
      const consultation = await prisma.consultation.findUnique({
        where: { consultationId },
        include: {
          draft: true,
          expert: true,
        },
      });

      if (!consultation) {
        return res.status(404).json({ error: "Consultation not found" });
      }

      // Check authorization (must be draft owner or assigned expert)
      const isOwner = consultation.draft.userId === req.user.id;
      const isAssignedExpert = consultation.expert?.userId === req.user.id;

      if (!isOwner && !isAssignedExpert) {
        return res.status(403).json({ error: "You are not a participant in this consultation." });
      }

      const message = await prisma.consultationMessage.create({
        data: {
          consultationId,
          senderUserId: req.user.id,
          messageText: parse.data.messageText,
        },
        include: { sender: true },
      });

      // Update consultation status if expert replied
      if (isAssignedExpert && consultation.status !== "ANSWERED") {
        await prisma.consultation.update({
          where: { consultationId },
          data: { status: "ANSWERED" },
        });
      }

      return res.status(201).json({
        id: message.messageId,
        consultationId: message.consultationId,
        senderId: message.senderUserId,
        senderName: message.sender.fullName,
        text: message.messageText,
        sentAt: message.sentAt.toISOString(),
      });
    } catch (err) {
      log('error',"Post message error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to send message." });
    }
  });

  return router;
}

