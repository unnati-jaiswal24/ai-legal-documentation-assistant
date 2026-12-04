import { snapshotLegalSource } from "../legalSourceSnapshot.js";

export const draftId = "11111111-1111-4111-8111-111111111111";
export const ownerId = "22222222-2222-4222-8222-222222222222";
export const otherId = "33333333-3333-4333-8333-333333333333";

export function agreementDraft() {
  const draft = {
    draftId, userId: ownerId, templateId: 1, languageCode: "en", status: "IN_PROGRESS",
    template: {
      templateId: 1, documentTypeId: 1, versionNo: 1,
      documentType: { typeName: "Fixture Service Agreement" },
      fields: [],
      clauses: [{
        templateId: 1, clauseId: 4, position: 1, isOptional: false,
        clause: {
          clauseCode: "FEES_AND_PAYMENT",
          texts: [{ languageCode: "en", title: "Fees and Payment", legalText: "{{client_name}} shall pay INR {{fee_amount}}.", plainText: "The agreed fee is payable." }],
          sources: [{ section: {
            sectionId: 7, actId: 2, sectionNo: "Section 73", excerpt: "Reviewed synthetic source excerpt.",
            lastReviewed: new Date("2026-01-01T00:00:00.000Z"),
            act: { actName: "Fixture Act", actYear: 1872 },
          } }],
        },
      }],
    },
    fieldValues: [
      { field: { fieldKey: "client_name" }, value: "Example Client" },
      { field: { fieldKey: "fee_amount" }, value: "80000" },
      { field: { fieldKey: "freelancer_name" }, value: "Example Freelancer" },
      { field: { fieldKey: "effective_date" }, value: "2026-11-17" },
    ],
    draftClauses: [],
  };
  draft.template.fields = draft.fieldValues.map((fv, i) => {
    fv.fieldId = i + 1;
    return { fieldId: i + 1, fieldKey: fv.field.fieldKey, dataType: i === 1 ? 'amount' : i === 3 ? 'date' : 'text', isRequired: true, labels: [], options: [], defaultValue: null };
  });
  const link = draft.template.clauses[0];
  link.clauseVersionId = 40;
  link.clauseVersion = {
    clauseVersionId: 40, clauseId: 4, versionNo: 1, status: "APPROVED",
    texts: structuredClone(link.clause.texts),
    sources: link.clause.sources.map(({ section }) => ({
      sectionId: section.sectionId, note: null, sourceSnapshot: snapshotLegalSource(section),
    })),
  };
  return draft;
}

/** Transaction-aware fake for fast regressions; PostgreSQL is tested separately. */
export function memoryDatabase() {
  const state = { draft: agreementDraft(), versions: [], audits: [] };
  const db = {
    draft: {
      async findFirst({ where }) {
        return where.draftId === state.draft.draftId && where.userId === state.draft.userId ? structuredClone(state.draft) : null;
      },
      async findUnique() { return structuredClone(state.draft); },
      async update({ data }) { Object.assign(state.draft, data); return structuredClone(state.draft); },
    },
    documentVersion: {
      async findFirst({ where }) {
        const matches = state.versions.filter((v) => v.draftId === where.draftId
          && (!where.versionNo || v.versionNo === where.versionNo)
          && (!where.draft || where.draft.userId === state.draft.userId));
        return structuredClone(matches.at(-1) || null);
      },
      async create({ data }) {
        const version = { ...structuredClone(data), versionId: state.versions.length + 1, files: structuredClone(data.files.create) };
        state.versions.push(version);
        return structuredClone(version);
      },
      async findMany({ where }) {
        return structuredClone(state.versions.filter((v) => v.draftId === where.draftId && where.draft.userId === state.draft.userId).reverse());
      },
    },
    auditLog: { async create({ data }) { state.audits.push(data); } },
    async $transaction(fn) {
      const before = structuredClone(state);
      try { return await fn(db); }
      catch (error) { Object.assign(state, before); throw error; }
    },
  };
  return { db, state };
}
