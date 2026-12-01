-- Historical text cannot be recovered. Existing versions intentionally remain NULL.
ALTER TABLE "document_versions"
  ADD COLUMN "content_text" TEXT,
  ADD COLUMN "content_json" JSONB,
  ADD COLUMN "content_hash" VARCHAR(64),
  ADD COLUMN "template_id" INTEGER,
  ADD COLUMN "template_version_no" INTEGER,
  ADD COLUMN "generated_by_user_id" UUID;

ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_snapshot_complete"
CHECK (
  ("content_text" IS NULL AND "content_json" IS NULL AND "content_hash" IS NULL
    AND "template_id" IS NULL AND "template_version_no" IS NULL AND "generated_by_user_id" IS NULL)
  OR
  ("content_text" IS NOT NULL AND "content_json" IS NOT NULL AND "content_hash" IS NOT NULL
    AND "template_id" IS NOT NULL AND "template_version_no" IS NOT NULL AND "template_version_no" > 0 AND "generated_by_user_id" IS NOT NULL
    AND "content_hash" ~ '^[a-f0-9]{64}$'
    AND jsonb_typeof("content_json") = 'object')
);

-- Application APIs expose no update operation; also guard direct SQL/ORM updates.
-- Existing draft/user cascade deletion semantics are deliberately preserved.
CREATE FUNCTION prevent_document_snapshot_update() RETURNS trigger AS $$
BEGIN
  IF OLD.content_hash IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Generated document snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER document_snapshot_immutable
BEFORE UPDATE ON "document_versions"
FOR EACH ROW EXECUTE FUNCTION prevent_document_snapshot_update();
