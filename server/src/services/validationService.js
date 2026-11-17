import { isAnswerTrusted } from './answerProvenance.js';
import { prisma } from "../lib/db.js";
import { loadAgreementDraft, assembleAgreementData } from "./templateEngine.js";

/**
 * Deterministic validation engine for Indian legal contracts.
 * Evaluates required fields, data types, and cross-field legal consistency.
 *
 * @param {string} draftId
 */
export async function validateDraft(draftId, { db = prisma } = {}) {
  const draft = await loadAgreementDraft(draftId, db);

  return validateDraftData(draft);
}

export function validateDraftData(draft, assembled = assembleAgreementData(draft, draft.languageCode)) {
  const draftId = draft.draftId;
  const errors = [];
  const warnings = [];
  const valueMap = new Map(draft.template.fields.filter((f) => f.defaultValue != null).map((f) => [f.fieldId, f.defaultValue]));
  for (const fv of draft.fieldValues) {
    if(isAnswerTrusted(fv))valueMap.set(fv.fieldId,fv.value);
    else {
      valueMap.delete(fv.fieldId);
      errors.push({fieldId:fv.fieldId,code:'unconfirmed_ai_value',message:'An AI value has no valid confirmation receipt. Confirm a current suggestion or enter the answer manually.'});
    }
  }

  // 1. Completeness & Type Checks
  for (const field of draft.template.fields) {
    const rawValue = valueMap.get(field.fieldId);
    const label = (field.labels.find((l) => l.languageCode === draft.languageCode) || field.labels[0])?.labelPlain || field.fieldKey;

    if (field.isRequired && (rawValue === undefined || rawValue === null || String(rawValue).trim() === "")) {
      errors.push({
        fieldKey: field.fieldKey,
        fieldId: field.fieldId,
        code: (draft.fieldSuggestions||[]).some(s=>s.fieldId===field.fieldId&&s.status==='PENDING')?'pending_ai_suggestion':'required_field_missing',
        message: (draft.fieldSuggestions||[]).some(s=>s.fieldId===field.fieldId&&s.status==='PENDING')?`Review and confirm the suggestion for "${label}", or enter an answer manually.`:`"${label}" is required to generate a legally sound agreement.`,
      });
      continue;
    }

    if (rawValue !== undefined && rawValue !== null && String(rawValue).trim() !== "") {
      const val = String(rawValue).trim();

      if (field.dataType === "number" || field.dataType === "amount") {
        const num = Number(val);
        if (!Number.isFinite(num) || num <= 0) {
          errors.push({
            fieldKey: field.fieldKey,
            fieldId: field.fieldId,
            message: `"${label}" must be a valid positive number.`,
          });
        }
      }

      if (field.dataType === "select" && !(field.options || []).some((o) => o.value === val)) {
        errors.push({ fieldKey: field.fieldKey, fieldId: field.fieldId, message: `"${label}" must be an allowed option.` });
      }
      if (field.dataType === "boolean" && !["true", "false"].includes(val)) {
        errors.push({ fieldKey: field.fieldKey, fieldId: field.fieldId, message: `"${label}" must be Yes or No.` });
      }
      if (field.dataType === "date") {
        const parsedDate = new Date(val);
        if (Number.isNaN(parsedDate.getTime())) {
          errors.push({
            fieldKey: field.fieldKey,
            fieldId: field.fieldId,
            message: `"${label}" must be a valid date.`,
          });
        }
      }
    }
  }

  // 2. Cross-Field Logical Checks
  const answersByKey = {};
  for (const field of draft.template.fields) {
    answersByKey[field.fieldKey] = valueMap.get(field.fieldId);
  }

  // Check payment timeline
  if (answersByKey["payment_days"]) {
    const days = parseInt(answersByKey["payment_days"], 10);
    if (days > 90) {
      warnings.push("Payment window exceeds 90 days. Standard freelance terms in India usually stipulate 15 to 45 days.");
    }
  }

  // Check notice period
  if (answersByKey["notice_days"]) {
    const notice = parseInt(answersByKey["notice_days"], 10);
    if (notice === 0) {
      warnings.push("A 0-day notice period allows immediate termination without cause, which increases contract risk.");
    }
  }

  const selected = new Map(draft.draftClauses.map(c => [c.clauseId, c.isIncluded]));
  for (const d of assembled.ruleEvaluation.decisions) {
    if (d.effect === 'REQUIRE_CLAUSE' && selected.get(d.clauseId) !== true) errors.push({ clauseId: d.clauseId, code: 'required_clause_missing', message: `Select the required clause: ${draft.template.clauses.find(c => c.clauseId === d.clauseId).clause.clauseCode}. ${d.reasons.filter(r => r.effect === d.effect).map(r => r.message).join(' ')}` });
    if (d.effect === 'MANDATORY' && selected.get(d.clauseId) === false) errors.push({ clauseId: d.clauseId, code: 'mandatory_clause_removed', message: 'Mandatory clauses cannot be removed.' });
    if (d.effect === 'EXCLUDE_CLAUSE' && selected.get(d.clauseId) === true) errors.push({ clauseId: d.clauseId, code: 'excluded_clause_selected', message: `Deselect the excluded clause. ${d.reasons.filter(r => r.effect === d.effect).map(r => r.message).join(' ')}` });
  }
  for (const { fieldKey, clauseId } of assembled.unresolvedFields) errors.push({ fieldKey, clauseId, code: 'unresolved_placeholder', message: fieldKey ? `Provide a value for ${fieldKey} used in the selected clause.` : 'The selected clause contains a malformed placeholder.' });
  if (/\{\{|\}\}/.test(assembled.fullDocumentText)) errors.push({ code: 'unresolved_placeholder', message: 'The assembled agreement contains unresolved placeholder markers. Review the saved answers and selected clauses.' });
  warnings.push(...assembled.ruleEvaluation.matchedRules.filter(r => r.effect === 'WARNING').map(r => r.message));
  const isValid = errors.length === 0;
  const newStatus = isValid ? "VALIDATED" : "IN_PROGRESS";

  return {
    draftId,
    status: newStatus,
    isValid,
    errors,
    warnings,
    ruleEvaluation: assembled.ruleEvaluation,
  };
}

