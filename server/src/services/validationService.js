import { prisma } from "../lib/db.js";

/**
 * Deterministic validation engine for Indian legal contracts.
 * Evaluates required fields, data types, and cross-field legal consistency.
 *
 * @param {string} draftId
 */
export async function validateDraft(draftId) {
  const draft = await prisma.draft.findUnique({
    where: { draftId },
    include: {
      template: {
        include: {
          fields: {
            orderBy: { displayOrder: "asc" },
            include: { labels: true },
          },
        },
      },
      fieldValues: true,
    },
  });

  if (!draft) {
    throw new Error(`Draft ${draftId} not found`);
  }

  const errors = [];
  const warnings = [];
  const valueMap = new Map();
  for (const fv of draft.fieldValues) {
    valueMap.set(fv.fieldId, fv.value);
  }

  // 1. Completeness & Type Checks
  for (const field of draft.template.fields) {
    const rawValue = valueMap.get(field.fieldId);
    const label = field.labels[0]?.labelPlain || field.fieldKey;

    if (field.isRequired && (rawValue === undefined || rawValue === null || String(rawValue).trim() === "")) {
      errors.push({
        fieldKey: field.fieldKey,
        fieldId: field.fieldId,
        message: `"${label}" is required to generate a legally sound agreement.`,
      });
      continue;
    }

    if (rawValue !== undefined && rawValue !== null && String(rawValue).trim() !== "") {
      const val = String(rawValue).trim();

      if (field.dataType === "number" || field.dataType === "amount") {
        const num = Number(val);
        if (Number.isNaN(num) || num <= 0) {
          errors.push({
            fieldKey: field.fieldKey,
            fieldId: field.fieldId,
            message: `"${label}" must be a valid positive number.`,
          });
        }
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

  const isValid = errors.length === 0;
  const newStatus = isValid ? "VALIDATED" : "IN_PROGRESS";

  return {
    draftId,
    status: newStatus,
    isValid,
    errors,
    warnings,
  };
}

