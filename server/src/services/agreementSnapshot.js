import { createHash } from "node:crypto";
import { z } from "zod";
import { legalSourceSnapshotSchema } from "./legalSourceSnapshot.js";

const positiveId = z.number().int().positive();
const sourceSchema = legalSourceSnapshotSchema.extend({ note: z.string().nullable().optional() });

export const agreementSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  draftId: z.string().uuid(),
  template: z.object({
    templateId: positiveId,
    versionNo: positiveId,
    documentTypeId: positiveId,
    documentType: z.string(),
  }),
  language: z.string().min(1),
  fields: z.record(z.string(), z.string()),
  fieldProvenance: z.record(z.string(),z.object({source:z.enum(['USER','USER_CONFIRMED_AI','IMPORT','TEMPLATE_DEFAULT']),confirmedAt:z.string().datetime().nullable(),suggestionId:z.string().uuid().nullable(),aiRunId:z.string().uuid().nullable()})).optional(),
  clauseSelections: z.array(z.object({
    clauseId: positiveId,
    isIncluded: z.boolean(),
    customText: z.string().nullable(),
  })),
  clauses: z.array(z.object({
    id: positiveId,
    clauseId: positiveId,
    templateClause: z.object({ templateId: positiveId, clauseId: positiveId }),
    // Optional for Phase 1 snapshots; all newly generated clauses carry a pin.
    clauseVersionId: positiveId.optional(),
    clauseVersionNo: positiveId.optional(),
    clauseCode: z.string(),
    position: z.number().int(),
    isOptional: z.boolean(),
    title: z.string(),
    legalText: z.string(),
    plainText: z.string(),
    source: z.string().nullable(),
    citationExcerpt: z.string().nullable(),
    sourceIds: z.array(positiveId),
    sources: z.array(sourceSchema),
  })),
  ruleEvaluation: z.object({
    matchedRules: z.array(z.object({ name: z.string(), effect: z.string(), targetClauseId: positiveId.nullable(), message: z.string(), priority: z.number().int() })),
    decisions: z.array(z.object({ clauseId: positiveId, effect: z.string(), reasons: z.array(z.object({ name: z.string(), effect: z.string(), targetClauseId: positiveId.nullable(), message: z.string(), priority: z.number().int() })) })),
  }).optional(),
  contentText: z.string(),
  generatedAt: z.string().datetime(),
});

// JSONB does not preserve object key order. Canonicalize recursively for hashing.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hashSnapshot(snapshot) {
  return createHash("sha256").update(canonicalJson(snapshot), "utf8").digest("hex");
}

export function createAgreementSnapshot(assembled, generatedAt) {
  return agreementSnapshotSchema.parse({
    schemaVersion: 1,
    draftId: assembled.draftId,
    template: {
      templateId: assembled.templateId,
      versionNo: assembled.versionNo,
      documentTypeId: assembled.documentTypeId,
      documentType: assembled.templateTitle,
    },
    language: assembled.languageCode,
    fields: assembled.fields,
    fieldProvenance: assembled.fieldProvenance,
    ruleEvaluation: assembled.ruleEvaluation,
    clauseSelections: assembled.clauseSelections,
    clauses: assembled.clauses.map((clause) => ({
      ...clause,
      clauseId: clause.id,
      sourceIds: clause.sources.map((source) => source.sectionId),
    })),
    contentText: assembled.fullDocumentText,
    generatedAt: generatedAt.toISOString(),
  });
}
