import test from "node:test";
import assert from "node:assert/strict";
import { pinnedClauseMaterial, createClauseDraftVersion } from "./clauseVersionService.js";
import { assembleAgreement } from "./templateEngine.js";
import { generateDocumentVersion, getDocumentVersionSnapshot } from "./documentExportService.js";
import { hashSnapshot } from "./agreementSnapshot.js";
import { memoryDatabase, draftId, ownerId } from "./fixtures/agreementFixture.js";

test("pinned clause wording and sources ignore all legacy mutations", async () => {
  const { db, state } = memoryDatabase();
  const before = await assembleAgreement(draftId, "en", { db });
  const link = state.draft.template.clauses[0];
  link.clause.texts[0].legalText = "Unversioned replacement";
  link.clause.sources[0].section.excerpt = "Changed live excerpt";
  link.clause.sources[0].section.act.actName = "Changed live act";
  const after = await assembleAgreement(draftId, "en", { db });
  assert.deepEqual(after, before);
  assert.equal(after.clauses[0].clauseVersionId, 40);
  assert.equal(after.clauses[0].clauseVersionNo, 1);
});

test("absent, mismatched and unapproved version pins fail closed", async () => {
  for (const mutate of [
    (link) => { link.clauseVersionId = null; },
    (link) => { link.clauseVersion = null; },
    (link) => { link.clauseVersion.clauseId = 99; },
    (link) => { link.clauseVersion.clauseVersionId = 99; },
    (link) => { link.clauseVersion.status = "DRAFT"; },
  ]) {
    const { db, state } = memoryDatabase();
    mutate(state.draft.template.clauses[0]);
    await assert.rejects(assembleAgreement(draftId, "en", { db }), { code: "invalid_clause_version" });
  }
});

test("invalid frozen source data cannot enter assembly", () => {
  const { state } = memoryDatabase();
  const link = state.draft.template.clauses[0];
  link.clauseVersion.sources[0].sourceSnapshot.sectionId = 99;
  assert.throws(() => pinnedClauseMaterial(link), { code: "invalid_clause_source" });
});

test("archived versions remain readable by previously pinned templates", async () => {
  const { db, state } = memoryDatabase();
  state.draft.template.clauses[0].clauseVersion.status = "ARCHIVED";
  assert.match((await assembleAgreement(draftId, "en", { db })).fullDocumentText, /Example Client shall pay INR 80000/);
});

test("optional clause rules and deterministic interpolation remain unchanged", async () => {
  const { db, state } = memoryDatabase();
  state.draft.template.clauses[0].isOptional = true;
  assert.equal((await assembleAgreement(draftId, "en", { db })).clauses.length, 0);
  state.draft.draftClauses = [{ clauseId: 4, isIncluded: true, customText: null }];
  assert.equal((await assembleAgreement(draftId, "en", { db })).clauses[0].legalText, "Example Client shall pay INR 80000.");
});

test("new snapshots record clause pins while older Phase 1 snapshots remain readable", async () => {
  const { db, state } = memoryDatabase();
  await generateDocumentVersion(draftId, ownerId, { db });
  const stored = state.versions[0];
  assert.equal(stored.contentJson.clauses[0].clauseVersionId, 40);
  assert.equal(stored.contentJson.clauses[0].clauseVersionNo, 1);
  // Recreate the exact Phase 1 shape; reads must not require a backfill/hash rewrite.
  delete stored.contentJson.clauses[0].clauseVersionId;
  delete stored.contentJson.clauses[0].clauseVersionNo;
  delete stored.contentJson.clauses[0].sources[0].note;
  stored.contentHash = hashSnapshot(stored.contentJson);
  assert.equal((await getDocumentVersionSnapshot(draftId, 1, ownerId, { db })).contentHash, stored.contentHash);
});

test("draft authoring rejects invalid schemas, duplicates and caller-specified approval", async () => {
  const input = { clauseId: 4, fromVersionId: 40, createdByUserId: ownerId, changeSummary: "Synthetic edit" };
  for (const invalid of [
    { ...input, status: "APPROVED" },
    { ...input, approvedByUserId: ownerId },
    { ...input, fromVersionId: -1 },
    { ...input, sources: [{ sectionId: 7 }, { sectionId: 7 }] },
    { ...input, texts: [{ languageCode: "en", title: "T", legalText: "L", plainText: "P" }, { languageCode: "en", title: "T", legalText: "L", plainText: "P" }] },
  ]) {
    await assert.rejects(createClauseDraftVersion(invalid, { db: {} }), { code: "invalid_input" });
  }
});
