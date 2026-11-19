import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { generateDocumentVersion, getDocumentVersionSnapshot, generatePdfBuffer } from "./documentExportService.js";
import { draftId, ownerId, otherId } from "./fixtures/agreementFixture.js";

test("PostgreSQL migration, historical integrity, concurrency and rollback", {
  skip: process.env.RUN_DATABASE_TESTS !== "true" ? "Set RUN_DATABASE_TESTS=true with DATABASE_URL to test in an isolated schema" : false,
}, async (t) => {
  // Only disposable, uniquely named schemas are created/dropped. Public data is untouched.
  const schema = `snapshot_test_${randomUUID().replaceAll("-", "")}`;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  let db;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(await readFile(new URL("../../prisma/migrations/0_init/migration.sql", import.meta.url), "utf8"));
    // Seed a pre-migration version to prove additive upgrade compatibility.
    await client.query(`
      INSERT INTO languages VALUES ('en', 'English');
      INSERT INTO users (user_id, full_name, email, password_hash) VALUES
        ('${ownerId}', 'Synthetic Owner', 'owner@example.invalid', 'not-a-login-hash'),
        ('${otherId}', 'Synthetic Other', 'other@example.invalid', 'not-a-login-hash');
      INSERT INTO specializations VALUES (1, 'Synthetic');
      INSERT INTO document_types VALUES (1, 'Synthetic Agreement', 'Integration fixture', 1);
      INSERT INTO templates (template_id, document_type_id, version_no, status) VALUES (1, 1, 1, 'APPROVED');
      INSERT INTO clauses VALUES (4, 'FEES_AND_PAYMENT');
      INSERT INTO clause_texts VALUES (4, 'en', 'Fees', '{{client_name}} shall pay INR {{fee_amount}}.', 'Payment summary');
      INSERT INTO acts VALUES (2, 'Synthetic Act', 1872);
      INSERT INTO act_sections VALUES (7, 2, 'Section 73', 'Synthetic excerpt', '2026-01-01');
      INSERT INTO clause_sources VALUES (4, 7);
      INSERT INTO template_clauses VALUES (1, 4, 1, false);
      INSERT INTO template_fields VALUES (1, 1, 'client_name', 'text', true, 1), (2, 1, 'fee_amount', 'amount', true, 2);
      INSERT INTO drafts (draft_id, user_id, template_id) VALUES ('${draftId}', '${ownerId}', 1);
      INSERT INTO draft_field_values VALUES ('${draftId}', 1, 'Original Client'), ('${draftId}', 2, '80000');
      INSERT INTO document_versions (draft_id, version_no) VALUES ('${draftId}', 1);
    `);
    await client.query(await readFile(new URL("../../prisma/migrations/202611170001_document_snapshots/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170002_clause_versions/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170003_clause_pin_guards/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170004_template_studio/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170005_template_rules/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170006_ai_runs/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170007_field_provenance/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180008_legal_knowledge/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180009_pre_review_version/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180010_version_reviews/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180011_session_security/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180012_password_recovery/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180013_user_administration/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611180014_account_settings/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611190015_unify_experts/migration.sql", import.meta.url), "utf8"));
    db = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });

    await t.test("legacy metadata remains intact and cannot masquerade as historical content", async () => {
      const legacy = await db.documentVersion.findFirst({ where: { draftId, versionNo: 1 } });
      assert.equal(legacy.contentJson, null);
      assert.equal(legacy.contentHash, null);
      await assert.rejects(getDocumentVersionSnapshot(draftId, 1, ownerId, { db }), { code: "snapshot_unavailable" });
    });

    const first = await generateDocumentVersion(draftId, ownerId, { db });
    const original = await getDocumentVersionSnapshot(draftId, first.versionNo, ownerId, { db });
    const originalPdf = await generatePdfBuffer(draftId, first.versionNo, ownerId, { db });
    await t.test("stored JSONB roundtrip and original PDF survive live DB edits", async () => {
      await db.clauseText.update({ where: { clauseId_languageCode: { clauseId: 4, languageCode: "en" } }, data: { legalText: "Changed clause" } });
      await assert.rejects(db.template.update({ where: { templateId: 1 }, data: { versionNo: 2 } }), /immutable/);
      await db.documentType.update({ where: { documentTypeId: 1 }, data: { typeName: "Changed title" } });
      await db.draftFieldValue.update({ where: { draftId_fieldId: { draftId, fieldId: 1 } }, data: { value: "Changed Client" } });
      await db.actSection.update({ where: { sectionId: 7 }, data: { excerpt: "Changed excerpt" } });
      assert.deepEqual(await getDocumentVersionSnapshot(draftId, first.versionNo, ownerId, { db }), original);
      assert.deepEqual(await generatePdfBuffer(draftId, first.versionNo, ownerId, { db }), originalPdf);
      await assert.rejects(getDocumentVersionSnapshot(draftId, first.versionNo, otherId, { db }), { status: 404 });
    });

    await t.test("database trigger prevents content, provenance and version identity updates", async () => {
      for (const data of [{ contentText: "Tamper" }, { contentHash: "a".repeat(64) }, { versionNo: 90 }, { generatedByUserId: otherId }, { contentJson: { schemaVersion: 1 } }]) {
        await assert.rejects(db.documentVersion.update({ where: { versionId: original.versionId }, data }), /immutable/);
      }
      assert.deepEqual(await getDocumentVersionSnapshot(draftId, first.versionNo, ownerId, { db }), original);
    });

    await t.test("concurrent generations allocate distinct sequential version numbers", async () => {
      const versions = await Promise.all([
        generateDocumentVersion(draftId, ownerId, { db }),
        generateDocumentVersion(draftId, ownerId, { db }),
        generateDocumentVersion(draftId, ownerId, { db }),
      ]);
      assert.deepEqual(versions.map((v) => v.versionNo).sort(), [3, 4, 5]);
      assert.equal(await db.documentVersion.count({ where: { draftId } }), 5);
      assert.equal(await db.auditLog.count({ where: { action: "DOCUMENT_GENERATED" } }), 4);
    });

    await t.test("database constraint rejects partial snapshots", async () => {
      await assert.rejects(client.query("INSERT INTO document_versions (draft_id, version_no, content_text) VALUES ($1, 99, 'Partial')", [draftId]), /snapshot_complete/);
      assert.equal(await db.documentVersion.count({ where: { draftId } }), 5);
    });

    await t.test("failed audit SQL rolls back version, file rows and draft status", async () => {
      await db.draft.update({ where: { draftId }, data: { status: "IN_PROGRESS" } });
      await client.query(`CREATE FUNCTION reject_test_audit() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END; $$ LANGUAGE plpgsql;
        CREATE TRIGGER reject_test_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_test_audit();`);
      await assert.rejects(generateDocumentVersion(draftId, ownerId, { db }), /Synthetic audit failure/);
      assert.equal(await db.documentVersion.count({ where: { draftId } }), 5);
      assert.equal(await db.documentFile.count(), 8);
      assert.equal((await db.draft.findUnique({ where: { draftId } })).status, "IN_PROGRESS");
    });
  } finally {
    if (db) await db.$disconnect();
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
