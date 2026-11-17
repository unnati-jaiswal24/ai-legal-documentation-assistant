import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createDraftRouter } from "./draftRoutes.js";
import { generateDocumentVersion } from "../services/documentExportService.js";
import { draftId, ownerId, otherId, memoryDatabase } from "../services/fixtures/agreementFixture.js";

export function draftTestApp(db) {
  const app = express();
  app.use(express.json());
  app.use("/api/drafts", createDraftRouter({ db, authenticate(req, res, next) {
    const id = req.get("X-Test-User");
    if (![ownerId, otherId].includes(id)) return res.status(401).json({ error: "Authentication required" });
    req.user = { id, languageCode: "en" };
    next();
  } }));
  return app;
}

test("document endpoints require authentication, including the default auth middleware", async () => {
  const app = express();
  app.use("/api/drafts", createDraftRouter());
  for (const path of ["documents", "documents/1", "download/1/pdf"]) {
    assert.equal((await request(app).get(`/api/drafts/${draftId}/${path}`)).status, 401);
  }
});

test("version list, snapshot and all downloads enforce ownership", async () => {
  const { db } = memoryDatabase();
  await generateDocumentVersion(draftId, ownerId, { db });
  const app = draftTestApp(db);
  for (const path of ["documents", "documents/1", "download/1/pdf", "download/1/docx", "download/1/txt"]) {
    const response = await request(app).get(`/api/drafts/${draftId}/${path}`).set("X-Test-User", otherId);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(response.text, /Example Client/);
  }
});

test("API generates a snapshot, lists metadata and returns the requested historical content/PDF", async () => {
  const { db, state } = memoryDatabase();
  const app = draftTestApp(db);
  const generated = await request(app).post(`/api/drafts/${draftId}/generate`).set("X-Test-User", ownerId);
  assert.equal(generated.status, 201);
  state.draft.template.clauses[0].clause.texts[0].legalText = "New wording";
  await generateDocumentVersion(draftId, ownerId, { db });
  const list = await request(app).get(`/api/drafts/${draftId}/documents`).set("X-Test-User", ownerId);
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 2);
  assert.equal(list.body[1].snapshotAvailable, true);
  assert.equal(list.body[1].contentText, undefined);
  const content = await request(app).get(list.body[1].contentUrl).set("X-Test-User", ownerId);
  assert.equal(content.body.contentText, generated.body.contentText);
  assert.equal(content.body.contentHash, generated.body.contentHash);
  const pdf = await request(app).get(generated.body.fileUrl).set("X-Test-User", ownerId);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["content-type"], /application\/pdf/);
  assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
  const text = await request(app).get(`/api/drafts/${draftId}/download/1/txt`).set("X-Test-User", ownerId);
  assert.equal(text.text, generated.body.contentText);
  const docx = await request(app).get(`/api/drafts/${draftId}/download/1/docx`).set("X-Test-User", ownerId);
  assert.equal(docx.text, generated.body.contentText);
});

test("API distinguishes missing, malformed, legacy and corrupt versions", async () => {
  const { db, state } = memoryDatabase();
  await generateDocumentVersion(draftId, ownerId, { db });
  const app = draftTestApp(db);
  for (const path of ["documents/99", "download/99/pdf"]) {
    assert.equal((await request(app).get(`/api/drafts/${draftId}/${path}`).set("X-Test-User", ownerId)).status, 404);
  }
  for (const path of ["documents/0", "documents/nope", "download/1.5/pdf", "download/1/exe"]) {
    assert.equal((await request(app).get(`/api/drafts/${draftId}/${path}`).set("X-Test-User", ownerId)).status, 400);
  }
  state.versions[0].contentJson.fields.client_name = "Tampered";
  const corrupt = await request(app).get(`/api/drafts/${draftId}/documents/1`).set("X-Test-User", ownerId);
  assert.equal(corrupt.status, 409);
  assert.equal(corrupt.body.code, "snapshot_integrity_error");
  Object.assign(state.versions[0], { contentJson: null, contentText: null, contentHash: null });
  const legacy = await request(app).get(`/api/drafts/${draftId}/download/1/pdf`).set("X-Test-User", ownerId);
  assert.equal(legacy.status, 409);
  assert.equal(legacy.body.code, "snapshot_unavailable");
});
