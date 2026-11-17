import { prisma } from "../lib/db.js";

/**
 * Assembles legal contract clauses deterministically from reviewed templates.
 * Interpolates user answers into {{field_key}} placeholders.
 * Enforces optional clause inclusion rules.
 *
 * @param {string} draftId
 * @param {string} [languageCode='en']
 */
export async function assembleAgreement(draftId, languageCode = "en", { db = prisma } = {}) {
  const draft = await db.draft.findUnique({
    where: { draftId },
    include: {
      template: {
        include: {
          documentType: true,
          fields: true,
          clauses: {
            orderBy: { position: "asc" },
            include: {
              clause: {
                include: {
                  texts: true,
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
      },
      fieldValues: {
        include: { field: true },
      },
      draftClauses: true,
    },
  });

  if (!draft) {
    throw new Error(`Draft ${draftId} not found`);
  }

  // Build answer map by field_key
  const answers = {};
  for (const fv of draft.fieldValues) {
    answers[fv.field.fieldKey] = fv.value;
  }

  // Build draft clauses map
  const clauseChoices = {};
  for (const dc of draft.draftClauses) {
    clauseChoices[dc.clauseId] = {
      isIncluded: dc.isIncluded,
      customText: dc.customText,
    };
  }

  const lang = languageCode || draft.languageCode || "en";
  const assembledClauses = [];

  for (const tc of draft.template.clauses) {
    const clauseId = tc.clauseId;
    const isOptional = tc.isOptional;
    const choice = clauseChoices[clauseId];

    // If optional and explicitly excluded or not selected, skip
    if (isOptional && (!choice || choice.isIncluded === false)) {
      continue;
    }

    // Get localized text or fallback to English
    const texts = tc.clause.texts;
    const textObj = texts.find((t) => t.languageCode === lang) || texts.find((t) => t.languageCode === "en") || texts[0];
    const sourceObj = tc.clause.sources[0]?.section;

    const baseLegalText = choice?.customText || textObj?.legalText || "";
    const basePlainText = textObj?.plainText || "";
    const title = textObj?.title || tc.clause.clauseCode;

    // Interpolate placeholders {{field_key}}
    const interpolatedLegalText = interpolateVariables(baseLegalText, answers);

    assembledClauses.push({
      id: tc.clauseId,
      // TemplateClause has a composite identity in the existing schema.
      templateClause: { templateId: tc.templateId, clauseId: tc.clauseId },
      clauseCode: tc.clause.clauseCode,
      position: tc.position,
      isOptional,
      title,
      legalText: interpolatedLegalText,
      plainText: basePlainText,
      source: sourceObj ? `${sourceObj.act.actName} (${sourceObj.act.actYear}), ${sourceObj.sectionNo}` : null,
      citationExcerpt: sourceObj?.excerpt || null,
      sources: tc.clause.sources.map(({ section }) => ({
        sectionId: section.sectionId,
        actId: section.actId,
        actName: section.act.actName,
        actYear: section.act.actYear,
        sectionNo: section.sectionNo,
        excerpt: section.excerpt,
        lastReviewed: section.lastReviewed?.toISOString().slice(0, 10) || null,
      })),
    });
  }

  // Generate full contract document text
  const title = draft.template.documentType.typeName;
  const fullDocumentText = generateFullText(title, assembledClauses, answers);

  return {
    draftId: draft.draftId,
    templateId: draft.templateId,
    documentTypeId: draft.template.documentTypeId,
    templateTitle: title,
    versionNo: draft.template.versionNo,
    languageCode: lang,
    fields: answers,
    clauseSelections: draft.draftClauses.map(({ clauseId, isIncluded, customText }) => ({
      clauseId, isIncluded, customText,
    })),
    clauses: assembledClauses,
    fullDocumentText,
  };
}

/**
 * Replaces {{field_key}} with answer values.
 */
function interpolateVariables(templateText, answers) {
  return templateText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = answers[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      // Format boolean if applicable
      if (val === "true" || val === true) return "Yes";
      if (val === "false" || val === false) return "No";
      return String(val);
    }
    return `[${key.replace(/_/g, " ").toUpperCase()}]`;
  });
}

/**
 * Formats complete legal contract text with standard preamble and signature blocks.
 */
function generateFullText(title, clauses, answers) {
  const dateStr = answers["effective_date"] || "the Effective Date";
  const client = answers["client_name"] || "[CLIENT NAME]";
  const freelancer = answers["freelancer_name"] || "[FREELANCER NAME]";

  const header = `# ${title.toUpperCase()}\n\n*Executed under the Indian Contract Act, 1872*\n\n---\n`;

  const body = clauses
    .map((c, i) => `### ${i + 1}. ${c.title}\n\n${c.legalText}\n`)
    .join("\n");

  const footer = `\n---\n### SIGNED AND DELIVERED\n\n**For the Client:**\nName: ${client}\nSignature: ___________________________\nDate: ${dateStr}\n\n**For the Freelancer:**\nName: ${freelancer}\nSignature: ___________________________\nDate: ${dateStr}\n`;

  return `${header}\n${body}\n${footer}`;
}

