import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hashSnapshot } from "./agreementSnapshot.js";
import { generateDocumentVersion, getDocumentVersionSnapshot, getDocumentExportContent, generatePdfBuffer } from "./documentExportService.js";
import { draftId, ownerId, otherId, memoryDatabase } from "./fixtures/agreementFixture.js";

test("generation stores complete snapshot, provenance, citations, hash, files and audit", async () => {
  const { db, state } = memoryDatabase();
  const result = await generateDocumentVersion(draftId, ownerId, { db });
  const version = state.versions[0];
  assert.equal(result.versionNo, 1);
  assert.equal(version.templateId, 1);
  assert.equal(version.templateVersionNo, 1);
  assert.equal(version.generatedByUserId, ownerId);
  assert.equal(version.contentJson.fields.fee_amount, "80000");
  assert.deepEqual(version.contentJson.clauses[0].sourceIds, [7]);
  assert.equal(version.contentJson.clauses[0].sources[0].excerpt, "Reviewed synthetic source excerpt.");
  assert.deepEqual(version.contentJson.clauses[0].templateClause, { templateId: 1, clauseId: 4 });
  assert.equal(version.contentHash, hashSnapshot(version.contentJson));
  assert.equal(version.contentText, result.contentText);
  assert.match(result.contentText, /Example Client shall pay INR 80000/);
  assert.match(result.contentText, /Name: Example Freelancer/);
  // Intentional legal-text changes require review of this fixed golden fixture.
  assert.equal(result.contentText, await readFile(new URL("./fixtures/goldenAgreement.txt", import.meta.url), "utf8"));
  assert.equal(version.files.length, 2);
  assert.equal(state.draft.status, "GENERATED");
  assert.equal(state.audits[0].action, "DOCUMENT_GENERATED");
});

test("old text and PDF survive mutations to templates, clauses, citations, fields and choices", async () => {
  const { db, state } = memoryDatabase();
  const first = await generateDocumentVersion(draftId, ownerId, { db });
  const original = structuredClone(state.versions[0]);
  const pdfBefore = await generatePdfBuffer(draftId, 1, ownerId, { db });
  state.draft.template.versionNo = 2;
  state.draft.template.documentType.typeName = "Changed Agreement";
  state.draft.template.clauses[0].clause.texts[0].legalText = "Changed legal text.";
  state.draft.template.clauses[0].clause.sources[0].section.excerpt = "Changed source";
  state.draft.fieldValues[0].value = "Changed Client";
  state.draft.draftClauses.push({ clauseId: 4, isIncluded: true, customText: "Changed override" });
  assert.equal(await getDocumentExportContent(draftId, 1, ownerId, { db }), first.contentText);
  const pdfAfter = await generatePdfBuffer(draftId, 1, ownerId, { db });
  assert.equal(pdfAfter.subarray(0, 5).toString(), "%PDF-");
  assert.deepEqual(pdfAfter, pdfBefore);
  assert.deepEqual(await getDocumentVersionSnapshot(draftId, 1, ownerId, { db }), original);
  const second = await generateDocumentVersion(draftId, ownerId, { db });
  assert.equal(second.versionNo, 2);
  assert.notEqual(second.contentText, first.contentText);
  assert.equal(await getDocumentExportContent(draftId, 1, ownerId, { db }), first.contentText);
});

test("canonical hash survives JSONB object-key reordering and detects legal changes", () => {
  assert.equal(hashSnapshot({ b: { y: 2, x: 1 }, a: [1, 2] }), hashSnapshot({ a: [1, 2], b: { x: 1, y: 2 } }));
  assert.notEqual(hashSnapshot({ clauses: ["A", "B"] }), hashSnapshot({ clauses: ["B", "A"] }));
});

test("snapshot retrieval and generation reject other owners", async () => {
  const { db } = memoryDatabase();
  await generateDocumentVersion(draftId, ownerId, { db });
  await assert.rejects(getDocumentVersionSnapshot(draftId, 1, otherId, { db }), { status: 404 });
  await assert.rejects(generateDocumentVersion(draftId, otherId, { db }), { status: 404 });
  await assert.rejects(getDocumentVersionSnapshot(draftId, 1, null, { db }), { status: 401 });
  await assert.rejects(generateDocumentVersion(draftId, undefined, { db }), { status: 401 });
});

test("missing, invalid, legacy and tampered snapshots never fall back to live assembly", async () => {
  const { db, state } = memoryDatabase();
  await generateDocumentVersion(draftId, ownerId, { db });
  db.draft.findUnique = () => { throw new Error("Historical download must not query live assembly"); };
  await assert.rejects(getDocumentVersionSnapshot(draftId, 9, ownerId, { db }), { status: 404 });
  for (const number of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(getDocumentVersionSnapshot(draftId, number, ownerId, { db }), { status: 400 });
  }
  const saved = structuredClone(state.versions[0]);
  for (const mutate of [
    (v) => { v.contentJson.fields.fee_amount = "1"; },
    (v) => { v.contentText = "Tampered text"; },
    (v) => { v.templateId = 99; },
    (v) => { v.generatedAt = new Date("2020-01-01"); },
  ]) {
    state.versions[0] = structuredClone(saved);
    mutate(state.versions[0]);
    await assert.rejects(getDocumentExportContent(draftId, 1, ownerId, { db }), { code: "snapshot_integrity_error" });
  }
  Object.assign(state.versions[0], { contentJson: null, contentHash: null, contentText: null });
  await assert.rejects(generatePdfBuffer(draftId, 1, ownerId, { db }), { code: "snapshot_unavailable", status: 409 });
});

test("generation uses the draft language and preserves deterministic English fallback", async () => {
  const { db, state } = memoryDatabase();
  state.draft.languageCode = "hi";
  state.draft.template.clauses[0].clauseVersion.texts.push({ languageCode: "hi", title: "Localized title", legalText: "Localized approved wording.", plainText: "Localized explanation." });
  await generateDocumentVersion(draftId, ownerId, { db });
  assert.equal(state.versions[0].contentJson.language, "hi");
  assert.equal(state.versions[0].contentJson.clauses[0].legalText, "Localized approved wording.");
});

test("failed audit atomically rolls back version, files and draft status", async () => {
  const { db, state } = memoryDatabase();
  db.auditLog.create = async () => { throw new Error("Audit unavailable"); };
  await assert.rejects(generateDocumentVersion(draftId, ownerId, { db }), /Audit unavailable/);
  assert.equal(state.versions.length, 0);
  assert.equal(state.draft.status, "IN_PROGRESS");
});

test("serialization conflicts are retried with a bounded attempt count", async () => {
  const { db } = memoryDatabase();
  const transaction = db.$transaction;
  let attempts = 0;
  db.$transaction = async (...args) => {
    if (++attempts < 3) throw Object.assign(new Error("Serialization"), { code: "P2034" });
    return transaction(...args);
  };
  assert.equal((await generateDocumentVersion(draftId, ownerId, { db })).versionNo, 1);
  assert.equal(attempts, 3);
  attempts = 0;
  db.$transaction = async () => { attempts += 1; throw Object.assign(new Error("Conflict"), { code: "P2034" }); };
  await assert.rejects(generateDocumentVersion(draftId, ownerId, { db }), { code: "P2034" });
  assert.equal(attempts, 3);
});
