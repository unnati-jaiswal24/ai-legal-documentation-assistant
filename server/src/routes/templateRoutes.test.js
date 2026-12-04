import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { createTemplateRouter } from "./templateRoutes.js";
import { agreementDraft } from "../services/fixtures/agreementFixture.js";

test("template catalog returns pinned approved text and sources with additive version metadata", async () => {
  const template = agreementDraft().template;
  Object.assign(template, { status: "APPROVED", states: [] });
  template.clauses[0].clause.texts[0].legalText = "Unversioned text must not be returned";
  const app = express();
  app.use("/api", createTemplateRouter({ db: { template: { findMany: async () => [template] } } }));
  const response = await request(app).get("/api/templates?lang=hi");
  assert.equal(response.status, 200);
  assert.equal(response.body[0].clauses[0].legalText, "{{client_name}} shall pay INR {{fee_amount}}.");
  assert.equal(response.body[0].clauses[0].clauseVersionId, 40);
  assert.equal(response.body[0].clauses[0].source, "Fixture Act (1872), Section 73");
});

test("catalog refuses missing pins instead of serving legacy text", async () => {
  const template = agreementDraft().template;
  Object.assign(template, { status: "APPROVED", states: [] });
  template.clauses[0].clauseVersionId = null;
  const app = express();
  app.use("/api", createTemplateRouter({ db: { template: { findMany: async () => [template] } } }));
  const response = await request(app).get("/api/templates");
  assert.equal(response.status, 409);
  assert.equal(response.body.code, "invalid_clause_version");
  assert.doesNotMatch(response.text, /shall pay/);
});
