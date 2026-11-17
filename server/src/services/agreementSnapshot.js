import { createHash } from "node:crypto";
import { z } from "zod";

const positiveId = z.number().int().positive();
const sourceSchema = z.object({
  sectionId: positiveId,
  actId: positiveId,
  actName: z.string(),
  actYear: z.number().int(),
  sectionNo: z.string(),
  excerpt: z.string(),
  lastReviewed: z.string().nullable(),
});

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
  clauseSelections: z.array(z.object({
    clauseId: positiveId,
    isIncluded: z.boolean(),
    customText: z.string().nullable(),
  })),
  clauses: z.array(z.object({
    id: positiveId,
    clauseId: positiveId,
    templateClause: z.object({ templateId: positiveId, clauseId: positiveId }),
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
