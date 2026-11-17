import { Router } from "express";
import { prisma } from "../lib/db.js";

export function createTemplateRouter() {
  const router = Router();

  // GET /api/document-types
  router.get("/document-types", async (_req, res) => {
    try {
      const types = await prisma.documentType.findMany({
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
      console.error("Fetch document types error:", err);
      return res.status(500).json({ error: "Failed to fetch document types." });
    }
  });

  // GET /api/templates
  router.get("/templates", async (req, res) => {
    const lang = (req.query.lang || "en").toString();

    try {
      const templates = await prisma.template.findMany({
        where: { status: "APPROVED" },
        include: {
          documentType: true,
          states: { include: { state: true } },
          fields: {
            orderBy: { displayOrder: "asc" },
            include: {
              labels: {
                where: { languageCode: { in: [lang, "en"] } },
              },
            },
          },
          clauses: {
            orderBy: { position: "asc" },
            include: {
              clause: {
                include: {
                  texts: {
                    where: { languageCode: { in: [lang, "en"] } },
                  },
                  sources: {
                    include: {
                      section: { include: { act: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const formatted = templates.map((t) => {
        const fields = t.fields.map((f) => {
          // Prefer requested language, fallback to english
          const label = f.labels.find((l) => l.languageCode === lang) || f.labels[0];
          return {
            id: f.fieldId,
            fieldKey: f.fieldKey,
            dataType: f.dataType,
            isRequired: f.isRequired,
            displayOrder: f.displayOrder,
            labelPlain: label?.labelPlain || f.fieldKey,
            helpText: label?.helpText || "",
          };
        });

        const clauses = t.clauses.map((tc) => {
          const text = tc.clause.texts.find((tx) => tx.languageCode === lang) || tc.clause.texts[0];
          const src = tc.clause.sources[0]?.section;
          return {
            id: tc.clauseId,
            clauseCode: tc.clause.clauseCode,
            position: tc.position,
            isOptional: tc.isOptional,
            title: text?.title || tc.clause.clauseCode,
            legalText: text?.legalText || "",
            plainText: text?.plainText || "",
            source: src ? `${src.act.actName} (${src.act.actYear}), ${src.sectionNo}` : null,
          };
        });

        return {
          id: t.templateId,
          documentTypeId: t.documentTypeId,
          title: t.documentType.typeName,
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
      console.error("Fetch templates error:", err);
      return res.status(500).json({ error: `Failed to fetch templates: ${err.message || "Database query failed"}` });
    }
  });

  return router;
}

