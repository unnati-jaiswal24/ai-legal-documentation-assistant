import { pinnedClauseMaterial } from "./clauseVersionService.js";
import { validateTemplateRules } from "./templateRuleEngine.js";
import { assembleAgreementData } from "./templateEngine.js";

export function templatePreviewData(template, values = {}, includedClauseIds = []) {
  return {
    draftId: "preview", templateId: template.templateId, languageCode: template.languageCode, template,
    fieldValues: template.fields.filter((f) => values[f.fieldKey] !== undefined).map((field) => ({ fieldId: field.fieldId, field, value: String(values[field.fieldKey]) })),
    draftClauses: template.clauses.map((c) => ({ clauseId: c.clauseId, isIncluded: !c.isOptional || includedClauseIds.includes(c.clauseId), customText: null })),
  };
}

export function validateTemplate(template) {
  const errors = [...validateTemplateRules(template)], warnings = [];
  if (!template.documentType?.active) errors.push("An active document type is required.");
  if (!Number.isInteger(template.versionNo) || template.versionNo < 1) errors.push("Invalid version number.");
  if (!template.title?.trim()) errors.push("A template title is required.");
  if (!template.states.length) errors.push("Configure at least one jurisdiction.");
  const keys = template.fields.map((f) => f.fieldKey);
  if (new Set(keys).size !== keys.length) errors.push("Duplicate field keys.");
  if (new Set(template.fields.map((f) => f.displayOrder)).size !== keys.length) errors.push("Duplicate field positions.");
  const used = new Set();
  for (const f of template.fields) {
    if (!/^[a-z][a-z0-9_]{0,79}$/.test(f.fieldKey)) errors.push(`Invalid field key: ${f.fieldKey}`);
    if (!f.labels.some((l) => l.languageCode === template.languageCode && l.labelPlain.trim())) errors.push(`Label missing: ${f.fieldKey}`);
    if (!["text", "textarea", "number", "amount", "date", "boolean", "select"].includes(f.dataType)) errors.push(`Unsupported field type: ${f.fieldKey}`);
    if (f.dataType === "select" && !f.options.length) errors.push(`Options required: ${f.fieldKey}`);
    if (f.dataType !== "select" && f.options.length) errors.push(`Only select fields can have options: ${f.fieldKey}`);
    if (new Set(f.options.map((o) => o.value)).size !== f.options.length) errors.push(`Duplicate options: ${f.fieldKey}`);
    if (f.defaultValue != null && f.defaultValue !== "") {
      if (["number", "amount"].includes(f.dataType) && (!Number.isFinite(Number(f.defaultValue)) || Number(f.defaultValue) <= 0)) errors.push(`Invalid numeric default: ${f.fieldKey}`);
      if (f.dataType === "boolean" && !["true", "false"].includes(f.defaultValue)) errors.push(`Invalid boolean default: ${f.fieldKey}`);
      if (f.dataType === "date" && Number.isNaN(new Date(f.defaultValue).getTime())) errors.push(`Invalid date default: ${f.fieldKey}`);
      if (f.dataType === "select" && !f.options.some((o) => o.value === f.defaultValue)) errors.push(`Invalid select default: ${f.fieldKey}`);
    }
  }
  if (!template.clauses.some((c) => !c.isOptional)) errors.push("At least one mandatory clause is required.");
  if (new Set(template.clauses.map((c) => c.position)).size !== template.clauses.length) errors.push("Duplicate clause positions.");
  for (const link of template.clauses) {
    try {
      const material = pinnedClauseMaterial(link);
      if (material.version.status !== "APPROVED") errors.push(`Select an approved current version: ${link.clause.clauseCode}`);
      if (!material.sources.length) errors.push(`Legal sources required: ${link.clause.clauseCode}`);
      const localized = material.texts.find((t) => t.languageCode === template.languageCode);
      if (!localized) errors.push(`Clause language missing: ${link.clause.clauseCode}`);
      for (const text of material.texts) {
        for (const m of text.legalText.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
          used.add(m[1]);
          if (!keys.includes(m[1])) errors.push(`Unknown placeholder: ${m[1]}`);
        }
        if (/[{}]/.test(text.legalText.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, ""))) errors.push(`Malformed placeholder: ${link.clause.clauseCode}`);
      }
    } catch { errors.push(`Invalid clause version/source: ${link.clauseId}`); }
  }
  for (const fieldKey of keys.filter((k) => !used.has(k))) warnings.push(`Field is not referenced by clause placeholders: ${fieldKey}`);
  if (!errors.length) {
    try {
      const samples = Object.fromEntries(template.fields.map((f) => [f.fieldKey, f.defaultValue ?? (f.dataType === "boolean" ? "false" : "Sample")]));
      assembleAgreementData(templatePreviewData(template, samples, template.clauses.map((c) => c.clauseId)), template.languageCode);
    } catch { errors.push("Preview could not assemble successfully."); }
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)], warnings };
}
