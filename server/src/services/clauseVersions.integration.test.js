import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import express from "express";
import request from "supertest";
import { createClauseDraftVersion } from "./clauseVersionService.js";
import { assembleAgreement } from "./templateEngine.js";
import { generateDocumentVersion, getDocumentVersionSnapshot } from "./documentExportService.js";
import { createTemplateRouter } from "../routes/templateRoutes.js";
import { agreementSnapshotSchema, createAgreementSnapshot, hashSnapshot } from "./agreementSnapshot.js";
import { draftId, ownerId, otherId, memoryDatabase } from "./fixtures/agreementFixture.js";

const databaseEnabled = process.env.RUN_DATABASE_TESTS === "true";
const runFile = promisify(execFile);

test("PostgreSQL clause version backfill, immutability and draft authoring", {
  skip: !databaseEnabled && "Set RUN_DATABASE_TESTS=true for isolated PostgreSQL tests",
}, async (t) => {
  const schema = `clause_test_${randomUUID().replaceAll("-", "")}`;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  let db;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(await readFile(new URL("../../prisma/migrations/0_init/migration.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../../prisma/migrations/202611170001_document_snapshots/migration.sql", import.meta.url), "utf8"));
    await client.query(`
      INSERT INTO languages VALUES ('en','English'), ('hi','Hindi'), ('kn','Kannada');
      INSERT INTO roles VALUES (1,'ADMIN'), (2,'CLIENT');
      INSERT INTO users (user_id, full_name, email, password_hash) VALUES
        ('${ownerId}','Synthetic Admin','admin@example.invalid','not-a-login-hash'),
        ('${otherId}','Synthetic Client','client@example.invalid','not-a-login-hash');
      INSERT INTO user_roles VALUES ('${ownerId}',1), ('${otherId}',2);
      INSERT INTO specializations VALUES (1,'Synthetic');
      INSERT INTO document_types VALUES (1,'Synthetic Agreement','Test only',1);
      INSERT INTO templates (template_id,document_type_id,version_no,status) VALUES (1,1,1,'APPROVED'), (2,1,2,'DRAFT');
      INSERT INTO clauses VALUES (4,'PAYMENT'), (5,'UNREVIEWED'), (6,'EMPTY_UNUSED');
      INSERT INTO clause_texts VALUES
        (4,'en','Payment','{{client_name}} pays INR {{fee_amount}}.','Payment summary'),
        (4,'hi','Localized title','Localized approved text.','Localized explanation'),
        (5,'en','Unreviewed','Unreviewed text.','Unreviewed explanation');
      INSERT INTO acts VALUES (2,'Synthetic Act',1872);
      INSERT INTO act_sections VALUES (7,2,'Section 7','Original source seven','2026-01-01'),
        (8,2,'Section 8','Original source eight','2026-01-01'), (9,2,'Section 9','New reviewed source','2026-01-01');
      INSERT INTO clause_sources VALUES (4,7), (4,8);
      INSERT INTO template_clauses VALUES (1,4,1,false), (2,5,1,false);
      INSERT INTO template_fields VALUES (1,1,'client_name','text',true,1), (2,1,'fee_amount','amount',true,2);
      INSERT INTO drafts (draft_id,user_id,template_id) VALUES ('${draftId}','${ownerId}',1);
      INSERT INTO draft_field_values VALUES ('${draftId}',1,'Original Client'), ('${draftId}',2,'80000');
    `);
    // Save through the same Prisma writer Phase 1 used, before clause migrations.
    db = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });
    const oldSnapshot = createAgreementSnapshot(await assembleAgreement(draftId, "en", { db: memoryDatabase().db }), new Date("2026-11-17T00:00:00.000Z"));
    delete oldSnapshot.fieldProvenance;
    delete oldSnapshot.ruleEvaluation;
    delete oldSnapshot.clauses[0].clauseVersionId;
    delete oldSnapshot.clauses[0].clauseVersionNo;
    delete oldSnapshot.clauses[0].sources[0].note;
    const oldHash = hashSnapshot(oldSnapshot);
    await db.documentVersion.create({ data: {
      draftId, versionNo: 1, generatedAt: new Date(oldSnapshot.generatedAt),
      contentText: oldSnapshot.contentText, contentJson: oldSnapshot, contentHash: oldHash,
      templateId: 1, templateVersionNo: 1, generatedByUserId: ownerId,
    } });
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
    const first = await db.clauseVersion.findFirst({ where: { clauseId: 4, versionNo: 1 }, include: { texts: true, sources: true } });
    const baseInput = { clauseId: 4, fromVersionId: first.clauseVersionId, createdByUserId: ownerId, changeSummary: "Synthetic change" };

    await t.test("pre-migration Phase 1 snapshots retain their exact JSON and hash", async () => {
      const row = await db.documentVersion.findFirst({ where: { draftId, versionNo: 1 } });
      assert.equal(agreementSnapshotSchema.safeParse(row.contentJson).success, true, "Snapshot schema");
      assert.equal(hashSnapshot(row.contentJson), row.contentHash, "Stored hash");
      assert.equal(row.generatedAt.toISOString(), oldSnapshot.generatedAt, "Generation timestamp");
      assert.equal(row.templateId, oldSnapshot.template.templateId, "Template identity");
      assert.equal(row.templateVersionNo, oldSnapshot.template.versionNo, "Template version");
      const old = await getDocumentVersionSnapshot(draftId, 1, ownerId, { db });
      assert.equal(old.contentHash, oldHash);
      assert.deepEqual(old.contentJson, oldSnapshot);
      assert.equal(old.contentText, oldSnapshot.contentText);
    });

    await t.test("migration copies every language/source and inherits only recorded approval", async () => {
      assert.equal(await db.clauseVersion.count(), 3);
      assert.equal(first.status, "APPROVED");
      assert.equal(first.createdByUserId, null);
      assert.equal(first.approvedByUserId, null);
      assert.equal(first.approvedAt, null);
      assert.equal(first.texts.length, 2);
      assert.equal(first.sources.length, 2);
      assert.equal(first.sources.find((s) => s.sectionId === 7).sourceSnapshot.excerpt, "Original source seven");
      assert.equal((await db.clauseVersion.findFirst({ where: { clauseId: 5 } })).status, "DRAFT");
      assert.equal((await db.clauseVersion.findFirst({ where: { clauseId: 6 } })).status, "DRAFT");
      const pin = await db.templateClause.findUnique({ where: { templateId_clauseId: { templateId: 1, clauseId: 4 } } });
      assert.equal(pin.clauseVersionId, first.clauseVersionId);
      assert.equal(await db.templateClause.count({ where: { clauseVersionId: null } }), 0);
    });

    const assembled = await assembleAgreement(draftId, "en", { db });
    const generated = await generateDocumentVersion(draftId, ownerId, { db });
    const saved = await getDocumentVersionSnapshot(draftId, generated.versionNo, ownerId, { db });
    await t.test("live legacy/source edits cannot change pinned assembly or public catalog", async () => {
      await db.clauseText.update({ where: { clauseId_languageCode: { clauseId: 4, languageCode: "en" } }, data: { legalText: "Changed unversioned text" } });
      await db.actSection.update({ where: { sectionId: 7 }, data: { excerpt: "Changed live source" } });
      await db.act.update({ where: { actId: 2 }, data: { actName: "Changed live act" } });
      assert.deepEqual(await assembleAgreement(draftId, "en", { db }), assembled);
      const app = express();
      app.use("/api", createTemplateRouter({ db }));
      const catalog = await request(app).get("/api/templates?lang=en");
      assert.equal(catalog.status, 200);
      assert.equal(catalog.body.length, 1);
      assert.equal(catalog.body[0].clauses[0].legalText, "{{client_name}} pays INR {{fee_amount}}.");
      assert.equal(catalog.body[0].clauses[0].clauseVersionId, first.clauseVersionId);
      assert.match(catalog.body[0].clauses[0].source, /Synthetic Act/);
      assert.equal((await assembleAgreement(draftId, "hi", { db })).clauses[0].legalText, "Localized approved text.");
    });

    await t.test("approved version, every language and source are immutable against SQL/ORM writes", async () => {
      for (const data of [{ changeSummary: "Tamper" }, { status: "DRAFT" }, { versionNo: 99 }, { approvedByUserId: otherId }]) {
        await assert.rejects(db.clauseVersion.update({ where: { clauseVersionId: first.clauseVersionId }, data }), /immutable/);
      }
      await assert.rejects(db.clauseVersion.delete({ where: { clauseVersionId: first.clauseVersionId } }), /immutable/);
      const textKey = { clauseVersionId_languageCode: { clauseVersionId: first.clauseVersionId, languageCode: "en" } };
      await assert.rejects(db.clauseVersionText.update({ where: textKey, data: { legalText: "Tampered" } }), /immutable/);
      await assert.rejects(db.clauseVersionText.delete({ where: textKey }), /immutable/);
      await assert.rejects(db.clauseVersionText.create({ data: { clauseVersionId: first.clauseVersionId, languageCode: "kn", title: "T", legalText: "L", plainText: "P" } }), /immutable/);
      const sourceKey = { clauseVersionId_sectionId: { clauseVersionId: first.clauseVersionId, sectionId: 7 } };
      await assert.rejects(db.clauseVersionSource.update({ where: sourceKey, data: { note: "Tamper" } }), /immutable/);
      await assert.rejects(db.clauseVersionSource.update({ where: sourceKey, data: { sourceSnapshot: {} } }), /immutable/);
      await assert.rejects(db.clauseVersionSource.delete({ where: sourceKey }), /immutable/);
      await assert.rejects(db.clauseVersionSource.create({ data: { clauseVersionId: first.clauseVersionId, sectionId: 9, sourceSnapshot: {} } }), /immutable/);
      await assert.rejects(db.clauseVersion.create({ data: { clauseId: 4, versionNo: 90, status: "APPROVED" } }), /start as DRAFT/);
      await assert.rejects(db.clause.update({ where: { clauseId: 4 }, data: { clauseCode: "RENAMED_APPROVED" } }), /immutable/);
    });

    const copied = await createClauseDraftVersion(baseInput, { db });
    const edited = await createClauseDraftVersion({ ...baseInput,
      texts: [{ languageCode: "en", title: "Updated approved later", legalText: "Revised {{client_name}} fee INR {{fee_amount}}.", plainText: "Updated summary" }],
      sources: [{ sectionId: 9, note: "Synthetic review note" }],
    }, { db });

    await t.test("editing creates distinct DRAFTs with copied frozen sources and server-built new sources", async () => {
      assert.equal(copied.versionNo, 2);
      assert.equal(copied.status, "DRAFT");
      assert.equal(copied.createdByUserId, ownerId);
      assert.equal(copied.approvedAt, null);
      assert.equal(copied.texts.length, first.texts.length);
      assert.equal(copied.sources.find((s) => s.sectionId === 7).sourceSnapshot.excerpt, "Original source seven");
      assert.equal(edited.versionNo, 3);
      assert.equal(edited.sources[0].sourceSnapshot.sectionId, 9);
      assert.equal(edited.sources[0].sourceSnapshot.actName, "Changed live act");
      assert.equal(edited.sources[0].note, "Synthetic review note");
      assert.deepEqual(await assembleAgreement(draftId, "en", { db }), assembled);
      assert.equal(await db.auditLog.count({ where: { action: "CLAUSE_VERSION_CREATED" } }), 2);
    });

    await t.test("authoring checks admin role, version ownership and server-owned source/language IDs", async () => {
      await assert.rejects(createClauseDraftVersion({ ...baseInput, createdByUserId: otherId }, { db }), { status: 403 });
      await assert.rejects(createClauseDraftVersion({ ...baseInput, clauseId: 5 }, { db }), { status: 404 });
      await assert.rejects(createClauseDraftVersion({ ...baseInput, sources: [{ sectionId: 900 }] }, { db }), { code: "invalid_source" });
      await assert.rejects(createClauseDraftVersion({ ...baseInput, texts: [{ languageCode: "unknown", title: "T", legalText: "L", plainText: "P" }] }, { db }), { code: "invalid_language" });
      assert.equal(await db.clauseVersion.count({ where: { clauseId: 4 } }), 3);
    });

    await t.test("pins reject missing, draft, cross-clause and published-template reassignment", async () => {
      await db.template.create({ data: { templateId: 3, documentTypeId: 1, versionNo: 3, status: "DRAFT" } });
      for (const data of [
        { templateId: 3, clauseId: 4, position: 1, clauseVersionId: null },
        { templateId: 3, clauseId: 4, position: 1, clauseVersionId: copied.clauseVersionId },
        { templateId: 3, clauseId: 5, position: 1, clauseVersionId: first.clauseVersionId },
      ]) await assert.rejects(db.templateClause.create({ data }), /require|matching/);
      await assert.rejects(db.templateClause.update({ where: { templateId_clauseId: { templateId: 1, clauseId: 4 } }, data: { clauseVersionId: copied.clauseVersionId } }), /immutable/);
      await assert.rejects(db.templateClause.delete({ where: { templateId_clauseId: { templateId: 1, clauseId: 4 } } }), /immutable/);
      await assert.rejects(db.templateClause.update({ where: { templateId_clauseId: { templateId: 1, clauseId: 4 } }, data: { templateId: 3 } }), /immutable/);
      await assert.rejects(db.template.update({ where: { templateId: 2 }, data: { status: "APPROVED" } }), /approved matching/);
    });

    await t.test("concurrent draft version allocation is sequential and audit failure rolls back", async () => {
      const versions = await Promise.all([1, 2, 3].map(() => createClauseDraftVersion(baseInput, { db })));
      assert.deepEqual(versions.map((v) => v.versionNo).sort(), [4, 5, 6]);
      await client.query(`CREATE FUNCTION reject_clause_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='CLAUSE_VERSION_CREATED' THEN RAISE EXCEPTION 'Synthetic clause audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql;
        CREATE TRIGGER reject_clause_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_clause_audit();`);
      await assert.rejects(createClauseDraftVersion(baseInput, { db }), /Synthetic clause audit failure/);
      assert.equal(await db.clauseVersion.count({ where: { clauseId: 4 } }), 6);
      await client.query("DROP TRIGGER reject_clause_audit ON audit_logs");
    });

    await t.test("new template can pin an explicitly approved revision while old templates/documents retain version 1", async () => {
      // Trusted synthetic legal approval for testing only; no approval API is introduced.
      await db.clauseVersion.update({ where: { clauseVersionId: edited.clauseVersionId }, data: { status: "APPROVED", approvedByUserId: ownerId, approvedAt: new Date() } });
      await db.templateClause.create({ data: { templateId: 3, clauseId: 4, position: 1, clauseVersionId: edited.clauseVersionId } });
      await db.templateField.createMany({ data: [
        { fieldId: 3, templateId: 3, fieldKey: "client_name", dataType: "text", displayOrder: 1 },
        { fieldId: 4, templateId: 3, fieldKey: "fee_amount", dataType: "amount", displayOrder: 2 },
      ] });
      await db.template.update({ where: { templateId: 3 }, data: { status: "APPROVED" } });
      const newDraftId = "44444444-4444-4444-8444-444444444444";
      await db.draft.create({ data: { draftId: newDraftId, userId: ownerId, templateId: 3,
        fieldValues: { create: [{ fieldId: 3, value: "New Client" }, { fieldId: 4, value: "90000" }] },
      } });
      assert.equal((await assembleAgreement(newDraftId, "en", { db })).clauses[0].legalText, "Revised New Client fee INR 90000.");
      assert.deepEqual(await assembleAgreement(draftId, "en", { db }), assembled);
      assert.deepEqual(await getDocumentVersionSnapshot(draftId, generated.versionNo, ownerId, { db }), saved);
    });

    await t.test("archiving freezes retained content and disallows new assignments", async () => {
      await db.clauseVersion.update({ where: { clauseVersionId: first.clauseVersionId }, data: { status: "ARCHIVED" } });
      assert.deepEqual(await assembleAgreement(draftId, "en", { db }), assembled);
      await assert.rejects(db.clauseVersion.update({ where: { clauseVersionId: first.clauseVersionId }, data: { status: "DRAFT" } }), /immutable/);
      await db.template.create({ data: { templateId: 4, documentTypeId: 1, versionNo: 4, status: "DRAFT" } });
      await assert.rejects(db.templateClause.create({ data: { templateId: 4, clauseId: 4, position: 1, clauseVersionId: first.clauseVersionId } }), /approved/);
      await assert.rejects(db.clauseVersion.delete({ where: { clauseVersionId: first.clauseVersionId } }), /immutable/);
    });
  } finally {
    if (db) await db.$disconnect();
    // Roll back a failed transactional migration before removing only this fixture schema.
    await client.query("ROLLBACK");
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});

test("fresh db:setup deploys migrations and seeds pinned versions without destroying existing data", {
  skip: !databaseEnabled && "Set RUN_DATABASE_TESTS=true for isolated PostgreSQL tests",
}, async () => {
  const schema = `seed_test_${randomUUID().replaceAll("-", "")}`;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    const testUrl = new URL(process.env.DATABASE_URL);
    testUrl.searchParams.set("schema", schema);
    const options = { cwd: new URL("../../", import.meta.url), env: { ...process.env, DATABASE_URL: testUrl.toString() }, timeout: 30000, maxBuffer: 2_000_000 };
    await runFile(process.execPath, ["src/scripts/setupDb.js"], options);
    const counts = (await client.query(`SELECT (SELECT count(*) FROM "${schema}".clause_versions WHERE status='APPROVED')::int AS versions,
      (SELECT count(*) FROM "${schema}".template_clauses WHERE clause_version_id IS NOT NULL)::int AS pins`)).rows[0];
    assert.deepEqual(counts, { versions: 7, pins: 7 });
    await client.query(`CREATE TABLE "${schema}".test_sentinel (value TEXT); INSERT INTO "${schema}".test_sentinel VALUES ('preserve me');`);
    await runFile(process.execPath, ["src/scripts/setupDb.js"], options);
    assert.equal((await client.query(`SELECT value FROM "${schema}".test_sentinel`)).rows[0].value, "preserve me");
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM "${schema}".clause_versions`)).rows[0].n, 7);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
