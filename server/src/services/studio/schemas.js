import { z } from "zod";
import { ruleSchema } from "../templateRuleEngine.js";
export const id = z.coerce.number().int().positive();
export const key = z.string().regex(/^[a-z][a-z0-9_]{0,79}$/);
export const code = z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/);
export const option = z.object({ value: z.string().min(1).max(200), label: z.string().min(1).max(200), displayOrder: id }).strict();
export const field = z.object({
  fieldKey: key, dataType: z.enum(["text", "textarea", "number", "amount", "date", "boolean", "select"]),
  isRequired: z.boolean(), displayOrder: id, label: z.string().min(1).max(200), helpText: z.string().max(2000).default(""),
  placeholder: z.string().max(500).default(""), defaultValue: z.string().max(5000).nullable().default(null),
  options: z.array(option).max(100).default([]),
  translations: z.array(z.object({ languageCode: z.string().min(1).max(20), labelPlain: z.string().min(1).max(200), helpText: z.string().max(2000).nullable().optional() }).strict()).max(50).default([]),
}).strict();
export const assignment = z.object({ clauseId: id, clauseVersionId: id, position: id, isOptional: z.boolean() }).strict();
export const templateConfig = z.object({
  title: z.string().trim().min(1).max(200), description: z.string().max(4000).default(""),
  languageCode: z.string().min(1).max(20).default("en"), changeSummary: z.string().max(2000).default(""),
  jurisdictions: z.array(z.string().min(1).max(10)).max(50), fields: z.array(field).max(200), clauses: z.array(assignment).max(100),
  rules: z.array(ruleSchema).max(100).default([]),
}).strict();
export const typeCreate = z.object({ code, typeName: z.string().trim().min(1).max(200), description: z.string().max(4000), specializationId: id, active: z.boolean().default(true) }).strict();
export const typePatch = typeCreate.omit({ code: true }).partial().strict();
export const text = z.object({ languageCode: z.string().min(1).max(20), title: z.string().min(1).max(500), legalText: z.string().min(1).max(50000), plainText: z.string().max(50000) }).strict();
export const clauseInput = z.object({ clauseCode: code, changeSummary: z.string().min(1).max(2000), texts: z.array(text).min(1).max(20), sources: z.array(z.object({ sectionId: id, note: z.string().max(2000).nullable().optional() }).strict()).max(100) }).strict();
export const previewInput = z.object({ values: z.record(key, z.union([z.string().max(10000), z.number().finite(), z.boolean()])), includedClauseIds: z.array(id).default([]) }).strict();
export const decision = z.object({ outcome: z.enum(["APPROVED", "CHANGES_REQUESTED"]), comments: z.string().trim().min(1).max(4000) }).strict();
export const importSchema = z.object({
  schemaVersion: z.literal(1), documentType: z.object({ code }).strict(), template: templateConfig.omit({ clauses: true }).extend({ rules: z.array(ruleSchema.omit({ targetClauseId: true }).extend({ targetClauseCode: code.nullable() })).max(100).default([]) }),
  clauses: z.array(z.object({ clauseCode: code, clauseVersion: id, position: id, optional: z.boolean() }).strict()).max(100),
}).strict();
