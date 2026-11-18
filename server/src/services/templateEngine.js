import { fieldProvenance } from './answerProvenance.js';
import { prisma } from "../lib/db.js";
import { draftAnswers, evaluateTemplateRules } from "./templateRuleEngine.js";
import { pinnedClauseMaterial } from "./clauseVersionService.js";

/**
 * Assembles legal contract clauses deterministically from reviewed templates.
 * Interpolates user answers into {{field_key}} placeholders.
 * Enforces optional clause inclusion rules.
 *
 * @param {string} draftId
 * @param {string} [languageCode='en']
 */
export async function assembleAgreement(draftId, languageCode = "en", { db = prisma } = {}) {
  const draft = await loadAgreementDraft(draftId, db);
  return assembleAgreementData(draft, languageCode);
}

export async function loadAgreementDraft(draftId, db = prisma) {
  const draft = await db.draft.findUnique({
    where: { draftId },
    include: {
      template: {
        include: {
          documentType: true,
          states: true,
          rules: true,
          fields: { include: { labels: true, options: true } },
          clauses: {
            orderBy: { position: "asc" },
            include: {
              clause: true,
              clauseVersion: { include: { texts: true, sources: true } },
            },
          },
        },
      },
      fieldValues: {
        include: { field: true, suggestion: true },
      },
      fieldSuggestions: { where: { status: "PENDING" } },
      draftClauses: true,
    },
  });

  if (!draft) {
    throw new Error(`Draft ${draftId} not found`);
  }

  return draft;
}

/** Shared deterministic assembly for persisted drafts and admin previews. */
export function assembleAgreementData(draft, languageCode = "en") {
  const answers = draftAnswers(draft);
  const ruleEvaluation = evaluateTemplateRules(draft.template, answers);
  const unresolvedFields = [];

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

    const decision = ruleEvaluation.decisions.find(d => d.clauseId === clauseId);
    if (decision.effect === "EXCLUDE_CLAUSE") continue;

    // Optional clauses require an explicit user selection, including recommendations.
    if (isOptional && (!choice || choice.isIncluded === false)) {
      continue;
    }

    // Get localized text or fallback to English
    const { texts, sources, version } = pinnedClauseMaterial(tc);
    const textObj = texts.find((t) => t.languageCode === lang) || texts.find((t) => t.languageCode === "en") || texts[0];
    const sourceObj = sources[0];

    const baseLegalText = choice?.customText || textObj?.legalText || "";
    const basePlainText = textObj?.plainText || "";
    for (const match of baseLegalText.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
      if (!Object.hasOwn(answers, match[1]) || String(answers[match[1]] ?? "").trim() === "") unresolvedFields.push({ fieldKey: match[1], clauseId });
    }
    if (/[{}]/.test(baseLegalText.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, ""))) unresolvedFields.push({ fieldKey: null, clauseId });
    const title = textObj?.title || tc.clause.clauseCode;

    // Interpolate placeholders {{field_key}}
    const interpolatedLegalText = interpolateVariables(baseLegalText, answers);

    assembledClauses.push({
      id: tc.clauseId,
      clauseVersionId: version.clauseVersionId,
      clauseVersionNo: version.versionNo,
      // TemplateClause has a composite identity in the existing schema.
      templateClause: { templateId: tc.templateId, clauseId: tc.clauseId },
      clauseCode: tc.clause.clauseCode,
      position: tc.position,
      isOptional,
      title,
      legalText: interpolatedLegalText,
      plainText: basePlainText,
      source: sourceObj ? `${sourceObj.actName} (${sourceObj.actYear}), ${sourceObj.sectionNo}` : null,
      citationExcerpt: sourceObj?.excerpt || null,
      sources,
    });
  }

  // Generate full contract document text
  const title = draft.template.title || draft.template.documentType.typeName;
  const fullDocumentText = generateFullText(title, assembledClauses, answers);

  return {
    draftId: draft.draftId,
    templateId: draft.templateId,
    documentTypeId: draft.template.documentTypeId,
    templateTitle: title,
    versionNo: draft.template.versionNo,
    languageCode: lang,
    fields: answers,
    fieldProvenance: fieldProvenance(draft,answers),
    ruleEvaluation, unresolvedFields,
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
    const val = Object.hasOwn(answers, key) ? answers[key] : undefined;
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

