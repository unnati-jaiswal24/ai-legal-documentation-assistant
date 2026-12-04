BEGIN;

LOCK TABLE clauses, clause_texts, clause_sources, template_clauses, templates IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE "clause_versions" (
  "clause_version_id" SERIAL PRIMARY KEY,
  "clause_id" INTEGER NOT NULL REFERENCES "clauses"("clause_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version_no" INTEGER NOT NULL CHECK ("version_no" > 0),
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  "created_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approved_by_user_id" UUID,
  "approved_at" TIMESTAMPTZ(6),
  "change_summary" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "clause_versions_clause_id_version_no_key" UNIQUE ("clause_id", "version_no"),
  CONSTRAINT "clause_versions_clause_version_id_clause_id_key" UNIQUE ("clause_version_id", "clause_id")
);

CREATE TABLE "clause_version_texts" (
  "clause_version_id" INTEGER NOT NULL REFERENCES "clause_versions"("clause_version_id") ON DELETE CASCADE ON UPDATE CASCADE,
  "language_code" TEXT NOT NULL REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "legal_text" TEXT NOT NULL,
  "plain_text" TEXT NOT NULL,
  PRIMARY KEY ("clause_version_id", "language_code")
);

CREATE TABLE "clause_version_sources" (
  "clause_version_id" INTEGER NOT NULL REFERENCES "clause_versions"("clause_version_id") ON DELETE CASCADE ON UPDATE CASCADE,
  "section_id" INTEGER NOT NULL REFERENCES "act_sections"("section_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "note" TEXT,
  "source_snapshot" JSONB NOT NULL CHECK (jsonb_typeof("source_snapshot") = 'object'),
  PRIMARY KEY ("clause_version_id", "section_id")
);

ALTER TABLE "template_clauses" ADD COLUMN "clause_version_id" INTEGER;
ALTER TABLE "template_clauses" ADD CONSTRAINT "template_clauses_clause_version_id_clause_id_fkey"
  FOREIGN KEY ("clause_version_id", "clause_id") REFERENCES "clause_versions"("clause_version_id", "clause_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve recorded approval only where the old approved template already used
-- this material. Do not invent a reviewer/date or approve unused draft material.
INSERT INTO "clause_versions" ("clause_id", "version_no", "status", "change_summary")
SELECT c.clause_id, 1,
  CASE WHEN EXISTS (SELECT 1 FROM template_clauses tc JOIN templates t USING (template_id)
    WHERE tc.clause_id = c.clause_id AND t.status = 'APPROVED') THEN 'APPROVED' ELSE 'DRAFT' END,
  'Legacy version 1 imported from ClauseText/ClauseSource; approval, if present, inherited from an existing APPROVED template; historical actor/date unknown.'
FROM clauses c;

INSERT INTO "clause_version_texts" ("clause_version_id", "language_code", "title", "legal_text", "plain_text")
SELECT v.clause_version_id, t.language_code, t.title, t.legal_text, t.plain_text
FROM clause_texts t JOIN clause_versions v USING (clause_id);

INSERT INTO "clause_version_sources" ("clause_version_id", "section_id", "source_snapshot")
SELECT v.clause_version_id, cs.section_id, jsonb_build_object(
  'sectionId', s.section_id, 'actId', s.act_id, 'actName', a.act_name,
  'actYear', a.act_year, 'sectionNo', s.section_no, 'excerpt', s.excerpt,
  'lastReviewed', to_char(s.last_reviewed, 'YYYY-MM-DD'))
FROM clause_sources cs JOIN clause_versions v USING (clause_id)
JOIN act_sections s USING (section_id) JOIN acts a USING (act_id);

UPDATE template_clauses tc SET clause_version_id = v.clause_version_id
FROM clause_versions v WHERE v.clause_id = tc.clause_id AND v.version_no = 1;

-- Verify data equality and pin integrity before the application requires pins.
DO $$ BEGIN
  IF (SELECT count(*) FROM clauses) <> (SELECT count(*) FROM clause_versions WHERE version_no = 1)
    OR EXISTS (SELECT 1 FROM template_clauses WHERE clause_version_id IS NULL)
    OR EXISTS (
      (SELECT clause_id, language_code, title, legal_text, plain_text FROM clause_texts
       EXCEPT SELECT v.clause_id, t.language_code, t.title, t.legal_text, t.plain_text
       FROM clause_version_texts t JOIN clause_versions v USING (clause_version_id))
      UNION ALL
      (SELECT v.clause_id, t.language_code, t.title, t.legal_text, t.plain_text
       FROM clause_version_texts t JOIN clause_versions v USING (clause_version_id)
       EXCEPT SELECT clause_id, language_code, title, legal_text, plain_text FROM clause_texts))
    OR (SELECT count(*) FROM clause_sources) <> (SELECT count(*) FROM clause_version_sources)
  THEN RAISE EXCEPTION 'Clause version backfill integrity verification failed'; END IF;
END $$;

CREATE FUNCTION protect_clause_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'New clause versions must start as DRAFT'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'Approved or archived clause versions are immutable'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.clause_id <> OLD.clause_id OR NEW.version_no <> OLD.version_no OR NEW.clause_version_id <> OLD.clause_version_id THEN
    RAISE EXCEPTION 'Clause version identity is immutable';
  END IF;
  IF OLD.status <> 'DRAFT' AND NEW IS DISTINCT FROM OLD THEN
    -- Archival is the only allowed transition; retained text/sources stay frozen.
    IF NOT (OLD.status = 'APPROVED' AND NEW.status = 'ARCHIVED'
      AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status')) THEN
      RAISE EXCEPTION 'Approved or archived clause versions are immutable';
    END IF;
  END IF;
  IF OLD.status = 'DRAFT' AND NEW.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Only approved clause versions can be archived';
  END IF;
  IF OLD.status = 'DRAFT' AND NEW.status = 'APPROVED'
    AND NOT EXISTS (SELECT 1 FROM clause_version_texts WHERE clause_version_id = OLD.clause_version_id AND btrim(legal_text) <> '') THEN
    RAISE EXCEPTION 'Approval requires clause text';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER protect_clause_version BEFORE INSERT OR UPDATE OR DELETE ON clause_versions
FOR EACH ROW EXECUTE FUNCTION protect_clause_version();

CREATE FUNCTION protect_clause_version_material() RETURNS trigger AS $$
DECLARE target_id INTEGER; version_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.clause_version_id <> OLD.clause_version_id THEN
    RAISE EXCEPTION 'Clause version material cannot be moved between versions';
  END IF;
  IF TG_OP = 'DELETE' THEN target_id := OLD.clause_version_id; ELSE target_id := NEW.clause_version_id; END IF;
  -- Serialize material edits against approval, including inserts/deletes.
  SELECT status INTO version_status FROM clause_versions WHERE clause_version_id = target_id FOR UPDATE;
  IF version_status IS NOT NULL AND version_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Approved or archived clause version material is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER protect_clause_version_text BEFORE INSERT OR UPDATE OR DELETE ON clause_version_texts
FOR EACH ROW EXECUTE FUNCTION protect_clause_version_material();
CREATE TRIGGER protect_clause_version_source BEFORE INSERT OR UPDATE OR DELETE ON clause_version_sources
FOR EACH ROW EXECUTE FUNCTION protect_clause_version_material();

CREATE FUNCTION validate_template_clause_version() RETURNS trigger AS $$
DECLARE version_status TEXT; template_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT status INTO template_status FROM templates WHERE template_id = OLD.template_id FOR UPDATE;
    IF template_status IS NOT NULL AND template_status <> 'DRAFT' THEN RAISE EXCEPTION 'Published template clause assignments are immutable'; END IF;
    RETURN OLD;
  END IF;
  SELECT status INTO template_status FROM templates WHERE template_id = NEW.template_id FOR UPDATE;
  IF template_status <> 'DRAFT' AND (TG_OP = 'INSERT' OR NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Published template clause assignments are immutable; create a new template version';
  END IF;
  IF NEW.clause_version_id IS NULL THEN RAISE EXCEPTION 'Template clauses require an explicit clause version'; END IF;
  IF TG_OP = 'INSERT' OR NEW.clause_version_id IS DISTINCT FROM OLD.clause_version_id OR NEW.clause_id IS DISTINCT FROM OLD.clause_id THEN
    SELECT status INTO version_status FROM clause_versions
      WHERE clause_version_id = NEW.clause_version_id AND clause_id = NEW.clause_id FOR UPDATE;
    IF version_status IS DISTINCT FROM 'APPROVED' THEN
      RAISE EXCEPTION 'New template clause assignments require an approved matching clause version';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER validate_template_clause_version BEFORE INSERT OR UPDATE OR DELETE ON template_clauses
FOR EACH ROW EXECUTE FUNCTION validate_template_clause_version();

COMMIT;
