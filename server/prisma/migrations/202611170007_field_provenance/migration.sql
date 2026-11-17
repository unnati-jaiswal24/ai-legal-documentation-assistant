BEGIN;
ALTER TABLE draft_field_values ADD COLUMN source TEXT NOT NULL DEFAULT 'USER',
 ADD COLUMN confirmed_at TIMESTAMPTZ(6), ADD COLUMN revision INTEGER NOT NULL DEFAULT 1,
 ADD COLUMN suggestion_id UUID;
CREATE TABLE ai_field_suggestions (
 suggestion_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id UUID NOT NULL REFERENCES drafts(draft_id) ON DELETE CASCADE ON UPDATE CASCADE,
 field_id INTEGER NOT NULL REFERENCES template_fields(field_id) ON DELETE RESTRICT ON UPDATE CASCADE,
 ai_run_id UUID NOT NULL REFERENCES ai_runs(run_id) ON DELETE RESTRICT ON UPDATE CASCADE,
 value TEXT NOT NULL, consent_version TEXT NOT NULL, confidence DOUBLE PRECISION NOT NULL CHECK(confidence BETWEEN 0 AND 1), evidence TEXT NOT NULL,
 base_answer_revision INTEGER NOT NULL CHECK(base_answer_revision>=0),
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','CONFIRMED','DISMISSED','SUPERSEDED')),
 created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TIMESTAMPTZ(6),
 UNIQUE(ai_run_id,field_id), CHECK ((status='PENDING')=(decided_at IS NULL))
);
CREATE INDEX ai_field_suggestions_draft_id_status_idx ON ai_field_suggestions(draft_id,status);
CREATE UNIQUE INDEX ai_field_suggestions_one_pending ON ai_field_suggestions(draft_id,field_id) WHERE status='PENDING';
ALTER TABLE draft_field_values ADD CONSTRAINT draft_field_values_suggestion_id_fkey
 FOREIGN KEY(suggestion_id) REFERENCES ai_field_suggestions(suggestion_id) ON DELETE NO ACTION ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE draft_field_values ADD CONSTRAINT draft_field_value_provenance CHECK (
 revision>=1 AND source IN ('USER','AI_SUGGESTED','USER_CONFIRMED_AI','IMPORT') AND
 (source<>'AI_SUGGESTED' OR confirmed_at IS NULL) AND
 (source<>'USER_CONFIRMED_AI' OR (confirmed_at IS NOT NULL AND suggestion_id IS NOT NULL)) AND
 (source NOT IN ('USER','IMPORT') OR suggestion_id IS NULL)
);
CREATE FUNCTION protect_field_suggestion() RETURNS trigger AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PENDING' THEN RAISE EXCEPTION 'Suggestions must start pending'; END IF;
  IF NOT EXISTS (
   SELECT 1 FROM drafts d JOIN template_fields f ON f.template_id=d.template_id
    JOIN ai_runs r ON r.run_id=NEW.ai_run_id AND r.draft_id=d.draft_id AND r.user_id=d.user_id
   WHERE d.draft_id=NEW.draft_id AND f.field_id=NEW.field_id AND r.feature='intake' AND r.status='SUCCEEDED'
  ) THEN RAISE EXCEPTION 'Suggestion must reference an owned successful intake and assigned field'; END IF;
 ELSE
  IF (to_jsonb(NEW)-'status'-'decided_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'decided_at') THEN RAISE EXCEPTION 'Suggestion material is immutable'; END IF;
  IF NEW IS DISTINCT FROM OLD AND (OLD.status<>'PENDING' OR NEW.status NOT IN ('CONFIRMED','DISMISSED','SUPERSEDED')) THEN RAISE EXCEPTION 'Suggestion decision is immutable'; END IF;
 END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;
CREATE TRIGGER protect_field_suggestion BEFORE INSERT OR UPDATE ON ai_field_suggestions FOR EACH ROW EXECUTE FUNCTION protect_field_suggestion();
CREATE FUNCTION protect_answer_provenance() RETURNS trigger AS $$
BEGIN
 IF TG_OP='INSERT' THEN NEW.revision:=1;
 ELSE
  IF NEW.draft_id<>OLD.draft_id OR NEW.field_id<>OLD.field_id THEN RAISE EXCEPTION 'Answers cannot be moved'; END IF;
  IF (NEW.value,NEW.source,NEW.confirmed_at,NEW.suggestion_id) IS DISTINCT FROM (OLD.value,OLD.source,OLD.confirmed_at,OLD.suggestion_id) THEN NEW.revision:=OLD.revision+1;
  ELSE NEW.revision:=OLD.revision; END IF;
 END IF;
 IF NEW.source='USER_CONFIRMED_AI' AND NOT EXISTS (
  SELECT 1 FROM ai_field_suggestions s WHERE s.suggestion_id=NEW.suggestion_id AND s.draft_id=NEW.draft_id
   AND s.field_id=NEW.field_id AND s.status='CONFIRMED' AND s.value=NEW.value
   AND s.decided_at=NEW.confirmed_at AND s.base_answer_revision+1=NEW.revision
 ) THEN RAISE EXCEPTION 'Confirmed AI answers require an exact confirmation receipt'; END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;
CREATE TRIGGER protect_answer_provenance BEFORE INSERT OR UPDATE ON draft_field_values FOR EACH ROW EXECUTE FUNCTION protect_answer_provenance();
COMMIT;
