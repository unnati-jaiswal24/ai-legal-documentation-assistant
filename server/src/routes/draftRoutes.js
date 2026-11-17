import { Router } from "express";
import { z } from "zod";
import { prisma, audit } from "../lib/db.js";
import { requireAuth } from "../middlewares/authMiddleware.js";
import { draftAnswers, evaluateTemplateRules } from "../services/templateRuleEngine.js";
import { assembleAgreement } from "../services/templateEngine.js";
import { validateDraft } from "../services/validationService.js";
import { generateDocumentVersion, getDocumentVersionSnapshot, renderSnapshotPdf } from "../services/documentExportService.js";

const createDraftSchema = z.object({
  templateId: z.coerce.number().int().positive(),
  languageCode: z.string().optional(),
});

const saveValuesSchema = z.object({
  values: z.array(
    z.object({
      fieldId: z.coerce.number().int().positive(),
      value: z.union([z.string(), z.number(), z.boolean()]),
    })
  ),
});

const saveClausesSchema = z.object({
  clauses: z.array(
    z.object({
      clauseId: z.coerce.number().int().positive(),
      isIncluded: z.boolean(),
      customText: z.string().max(50000).optional(),
    })
  ),
});

export function createDraftRouter({ db = prisma, authenticate = requireAuth } = {}) {
  const router = Router();

  // All draft routes require authentication
  router.use(authenticate);

  // GET /api/drafts
  router.get("/", async (req, res) => {
    try {
      const drafts = await db.draft.findMany({
        where: { userId: req.user.id },
        orderBy: { updatedAt: "desc" },
        include: {
          template: {
            include: { documentType: true },
          },
          fieldValues: {
            include: { field: true },
          },
        },
      });

      return res.json(
        drafts.map((d) => {
          const clientNameVal = d.fieldValues?.find((fv) => fv.field?.fieldKey === "client_name")?.value;
          const scopeVal = d.fieldValues?.find((fv) => fv.field?.fieldKey === "scope_description")?.value;
          const title = clientNameVal
            ? `${clientNameVal} - ${d.template.documentType.typeName}`
            : (scopeVal ? `${scopeVal} Agreement` : d.template.documentType.typeName);

          return {
            id: d.draftId,
            userId: d.userId,
            templateId: d.templateId,
            status: d.status.toLowerCase(),
            createdAt: d.createdAt.toISOString(),
            updatedAt: d.updatedAt.toISOString(),
            template: {
              id: d.template.templateId,
              title,
              typeName: d.template.documentType.typeName,
              version: `${d.template.versionNo}.0`,
            },
          };
        })
      );
    } catch (err) {
      console.error("Fetch drafts error:", err);
      return res.status(500).json({ error: "Failed to fetch drafts." });
    }
  });

  // DELETE /api/drafts/:id
  router.delete("/:id", async (req, res) => {
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      await db.draft.delete({
        where: { draftId: req.params.id },
      });

      await audit(db, req.user.id, "DRAFT_DELETED", "Draft", req.params.id);

      return res.json({ success: true, message: "Draft deleted successfully." });
    } catch (err) {
      console.error("Delete draft error:", err);
      return res.status(500).json({ error: "Failed to delete draft." });
    }
  });

  // POST /api/drafts
  router.post("/", async (req, res) => {
    const parse = createDraftSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { templateId, languageCode } = parse.data;

    try {
      const template = await db.template.findUnique({
        where: { templateId },
        include: { documentType: true },
      });

      if (!template || (template.status !== "APPROVED" || !template.documentType.active)) {
        return res.status(400).json({ error: "Drafts can only be created from an APPROVED template." });
      }

      const draft = await db.draft.create({
        data: {
          userId: req.user.id,
          templateId,
          languageCode: languageCode || template.languageCode || req.user.languageCode || "en",
          status: "IN_PROGRESS",
        },
        include: {
          template: {
            include: { documentType: true },
          },
        },
      });

      await audit(db, req.user.id, "DRAFT_CREATED", "Draft", draft.draftId);

      return res.status(201).json({
        id: draft.draftId,
        userId: draft.userId,
        templateId: draft.templateId,
        status: draft.status.toLowerCase(),
        createdAt: draft.createdAt.toISOString(),
        updatedAt: draft.updatedAt.toISOString(),
        template: {
          id: draft.template.templateId,
          title: draft.template.documentType.typeName,
          version: `${draft.template.versionNo}.0`,
        },
      });
    } catch (err) {
      console.error("Create draft error:", err);
      return res.status(500).json({ error: "Failed to create draft." });
    }
  });

  // GET /api/drafts/:id
  router.get("/:id", async (req, res) => {
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
        include: {
          template: {
            include: {
              documentType: true,
              rules: true,
              clauses: { orderBy: { position: "asc" }, include: { clause: true, clauseVersion: { include: { texts: true } } } },
              fields: {
                orderBy: { displayOrder: "asc" },
                include: {
                  options: { orderBy: { displayOrder: "asc" } },
                  labels: true,
                },
              },
            },
          },
          fieldValues: true,
          draftClauses: true,
        },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const formattedFields = draft.template.fields.map((f) => {
        const label = f.labels.find((l) => l.languageCode === draft.languageCode) || f.labels.find((l) => l.languageCode === "en") || f.labels[0];
        return {
          id: f.fieldId,
          fieldKey: f.fieldKey,
          dataType: f.dataType,
          isRequired: f.isRequired,
          displayOrder: f.displayOrder,
          labelPlain: label?.labelPlain || f.fieldKey,
          helpText: label?.helpText || "",
          placeholder: f.placeholder, defaultValue: f.defaultValue, options: f.options,
        };
      });

      return res.json({
        id: draft.draftId,
        status: draft.status.toLowerCase(),
        template: {
          id: draft.template.templateId,
          title: draft.template.documentType.typeName,
          version: `${draft.template.versionNo}.0`,
          fields: formattedFields,
          clauses: draft.template.clauses.map(c => ({ clauseId: c.clauseId, clauseCode: c.clause.clauseCode, isOptional: c.isOptional,
            title: (c.clauseVersion?.texts.find(t => t.languageCode === draft.languageCode) || c.clauseVersion?.texts.find(t => t.languageCode === 'en'))?.title || c.clause.clauseCode })),
        },
        values: draft.fieldValues.map((fv) => ({
          fieldId: fv.fieldId,
          value: fv.value,
        })),
        ruleEvaluation: evaluateTemplateRules(draft.template, draftAnswers(draft)),
        clauses: draft.draftClauses.map((dc) => ({
          clauseId: dc.clauseId,
          isIncluded: dc.isIncluded,
          customText: dc.customText,
        })),
      });
    } catch (err) {
      console.error("Get draft error:", err);
      return res.status(500).json({ error: "Failed to fetch draft." });
    }
  });

  // PUT /api/drafts/:id/values
  router.put("/:id/values", async (req, res) => {
    const parse = saveValuesSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid values format" });
    }

    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const fieldIds = parse.data.values.map((v) => v.fieldId);
      if (new Set(fieldIds).size !== fieldIds.length || await db.templateField.count({ where: { templateId: draft.templateId, fieldId: { in: fieldIds } } }) !== fieldIds.length) {
        return res.status(400).json({ error: "Values must refer to unique fields in this draft template." });
      }
      // Upsert each field value inside a transaction
      await db.$transaction(
        parse.data.values.map((item) =>
          db.draftFieldValue.upsert({
            where: {
              draftId_fieldId: {
                draftId: draft.draftId,
                fieldId: item.fieldId,
              },
            },
            update: {
              value: String(item.value),
            },
            create: {
              draftId: draft.draftId,
              fieldId: item.fieldId,
              value: String(item.value),
            },
          })
        )
      );

      // Touch updated_at
      await db.draft.update({
        where: { draftId: draft.draftId },
        data: { updatedAt: new Date() },
      });

      return res.json({ values: parse.data.values });
    } catch (err) {
      console.error("Save draft values error:", err);
      return res.status(500).json({ error: err.message || "Failed to save answers." });
    }
  });

  // PUT /api/drafts/:id/clauses
  router.put("/:id/clauses", async (req, res) => {
    const parse = saveClausesSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid clauses format" });
    }

    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
        include: { template: { include: { clauses: true } } },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const assignments = draft.template.clauses;
      if (new Set(parse.data.clauses.map(c => c.clauseId)).size !== parse.data.clauses.length || parse.data.clauses.some(c => !assignments.some(a => a.clauseId === c.clauseId) || (!c.isIncluded && assignments.some(a => a.clauseId === c.clauseId && !a.isOptional)))) return res.status(400).json({ error: "Choose distinct clauses from this template; mandatory clauses cannot be removed." });

      await db.$transaction(
        parse.data.clauses.map((item) =>
          db.draftClause.upsert({
            where: {
              draftId_clauseId: {
                draftId: draft.draftId,
                clauseId: item.clauseId,
              },
            },
            update: {
              isIncluded: item.isIncluded,
              customText: item.customText || null,
            },
            create: {
              draftId: draft.draftId,
              clauseId: item.clauseId,
              isIncluded: item.isIncluded,
              customText: item.customText || null,
            },
          })
        )
      );

      return res.json({ status: "updated", clauses: parse.data.clauses });
    } catch (err) {
      console.error("Save draft clauses error:", err);
      return res.status(500).json({ error: err.message || "Failed to update clause selections." });
    }
  });

  // POST /api/drafts/:id/validate
  router.post("/:id/validate", async (req, res) => {
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const result = await validateDraft(draft.draftId, { db });
      return res.json(result);
    } catch (err) {
      console.error("Validate draft error:", err);
      return res.status(500).json({ error: "Validation failed." });
    }
  });

  // GET /api/drafts/:id/clauses
  router.get("/:id/clauses", async (req, res) => {
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const assembled = await assembleAgreement(draft.draftId, draft.languageCode, { db });
      return res.json(assembled.clauses);
    } catch (err) {
      console.error("Assemble draft clauses error:", err);
      return res.status(500).json({ error: "Failed to assemble clauses." });
    }
  });

  // POST /api/drafts/:id/generate
  router.post("/:id/generate", async (req, res) => {
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
      });

      if (!draft) {
        return res.status(404).json({ error: "Draft not found." });
      }

      const result = await generateDocumentVersion(draft.draftId, req.user.id, { db });
      return res.status(201).json(result);
    } catch (err) {
      console.error("Generate document error:", { code: err.code || "generation_failed" });
      return res.status(err.status || 500).json({ error: err.status === 422 ? err.message : "Failed to generate document version.", code: err.code || "generation_failed", ...(err.status === 422 ? { details: err.details } : {}) });
    }
  });

  // GET /api/drafts/:id/documents
  router.get("/:id/documents", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const draft = await db.draft.findFirst({
        where: { draftId: req.params.id, userId: req.user.id },
        select: { draftId: true },
      });
      if (!draft) return res.status(404).json({ error: "Draft not found." });
      const versions = await db.documentVersion.findMany({
        where: { draftId: req.params.id, draft: { userId: req.user.id } },
        orderBy: { versionNo: "desc" },
        omit: { contentJson: true, contentText: true },
        include: { files: true },
      });

      return res.json(
        versions.map((v) => {
          const pdfFile = v.files.find((f) => f.fileFormat === "PDF") || v.files[0];
          return {
            id: v.versionId,
            draftId: v.draftId,
            versionNo: v.versionNo,
            generatedAt: v.generatedAt.toISOString(),
            contentHash: v.contentHash,
            snapshotAvailable: Boolean(v.contentHash),
            contentUrl: `/api/drafts/${v.draftId}/documents/${v.versionNo}`,
            format: pdfFile?.fileFormat.toLowerCase() || "pdf",
            fileUrl: pdfFile?.fileUrl || `/api/drafts/${v.draftId}/download/${v.versionNo}/pdf`,
            files: v.files.map((f) => ({
              format: f.fileFormat.toLowerCase(),
              fileUrl: f.fileUrl,
            })),
          };
        })
      );
    } catch (err) {
      console.error("Fetch draft versions error:", err);
      return res.status(500).json({ error: "Failed to fetch document versions." });
    }
  });

  // Historical browser preview: the editable /clauses endpoint stays live.
  router.get("/:id/documents/:versionNo", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const version = await getDocumentVersionSnapshot(req.params.id, Number(req.params.versionNo), req.user.id, { db });
      return res.json({
        id: version.versionId, draftId: version.draftId, versionNo: version.versionNo,
        generatedAt: version.generatedAt.toISOString(), contentHash: version.contentHash,
        contentText: version.contentText, contentJson: version.contentJson,
      });
    } catch (err) {
      return res.status(err.status || 500).json({
        error: err.status ? err.message : "Failed to retrieve document version.",
        code: err.code || "snapshot_failed",
      });
    }
  });

  // GET /api/drafts/:id/download/:versionNo/:format
  router.get("/:id/download/:versionNo/:format", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const { id, format, versionNo } = req.params;
      const lowerFormat = (format || "").toLowerCase();
      if (!["pdf", "docx", "txt"].includes(lowerFormat)) {
        return res.status(400).json({ error: "Unsupported document format.", code: "invalid_format" });
      }
      const version = await getDocumentVersionSnapshot(id, Number(versionNo), req.user.id, { db });

      if (lowerFormat === "pdf") {
        const pdfBuffer = await renderSnapshotPdf(version.contentJson, version.versionNo);
        const filename = `Agreement_${id.slice(0, 8)}.pdf`;
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.setHeader("Content-Type", "application/pdf");
        return res.send(pdfBuffer);
      }

      const content = version.contentText;
      const ext = lowerFormat === "docx" ? "docx" : "txt";
      const filename = `Agreement_${id.slice(0, 8)}.${ext}`;
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Type", lowerFormat === "docx" ? "application/msword; charset=utf-8" : "text/plain; charset=utf-8");
      return res.send(content);
    } catch (err) {
      if (!err.status || err.status >= 500) console.error("Download error:", { code: err.code || "export_failed" });
      return res.status(err.status || 500).json({
        error: err.status ? err.message : "Failed to export document.",
        code: err.code || "export_failed",
      });
    }
  });

  return router;
}

