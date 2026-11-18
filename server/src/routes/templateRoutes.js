import {log} from '../observability/logger.js';
import { Router } from "express";
import { prisma } from "../lib/db.js";
import { pinnedClauseMaterial } from "../services/clauseVersionService.js";

export function createTemplateRouter({ db = prisma } = {}) {
  const router = Router();

  // GET /api/document-types
  router.get("/document-types", async (_req, res) => {
    try {
      const types = await db.documentType.findMany({
        where: { active: true },
        include: { specialization: true },
      });
      return res.json(
        types.map((t) => ({
          id: t.documentTypeId,
          name: t.typeName,
          description: t.description,
          specialization: t.specialization?.specializationName,
        }))
      );
    } catch (err) {
      log('error',"Fetch document types error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to fetch document types." });
    }
  });

  // GET /api/templates
  router.get("/templates", async (req, res) => {
    const lang = (req.query.lang || "en").toString();

    try {
      const templates = await db.template.findMany({
        where: { status: "APPROVED", documentType: { active: true } },
        include: {
          documentType: true,
          states: { include: { state: true } },
          fields: {
            orderBy: { displayOrder: "asc" },
            include: {
              options: { orderBy: { displayOrder: "asc" } },
              labels: true,
            },
          },
          clauses: {
            orderBy: { position: "asc" },
            include: {
              clause: true,
              clauseVersion: { include: { texts: true, sources: true } },
            },
          },
        },
      });

      const formatted = templates.map((t) => {
        const fields = t.fields.map((f) => {
          // Prefer requested language, fallback to english
          const label = f.labels.find((l) => l.languageCode === lang) || f.labels.find((l) => l.languageCode === t.languageCode) || f.labels[0];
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

        const clauses = t.clauses.map((tc) => {
          const { texts, sources, version } = pinnedClauseMaterial(tc);
          const text = texts.find((tx) => tx.languageCode === lang) || texts.find((tx) => tx.languageCode === "en") || texts[0];
          const src = sources[0];
          return {
            id: tc.clauseId,
            clauseVersionId: version.clauseVersionId,
            clauseVersionNo: version.versionNo,
            clauseCode: tc.clause.clauseCode,
            position: tc.position,
            isOptional: tc.isOptional,
            title: text?.title || tc.clause.clauseCode,
            legalText: text?.legalText || "",
            plainText: text?.plainText || "",
            source: src ? `${src.actName} (${src.actYear}), ${src.sectionNo}` : null,
          };
        });

        return {
          id: t.templateId,
          documentTypeId: t.documentTypeId,
          title: t.title || t.documentType.typeName,
          version: `${t.versionNo}.0`,
          status: t.status,
          isActive: t.status === "APPROVED",
          states: t.states.map((s) => s.stateCode),
          fields,
          clauses,
        };
      });

      return res.json(formatted);
    } catch (err) {
      log('error',"Fetch templates error:", { code: err.code || "template_fetch_failed" });
      return res.status(err.status || 500).json({ error: "Failed to fetch templates.", code: err.code || "template_fetch_failed" });
    }
  });

  return router;
}

