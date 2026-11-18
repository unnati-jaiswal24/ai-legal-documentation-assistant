ALTER TABLE review_requests ADD COLUMN document_version_id INTEGER REFERENCES document_versions(version_id) ON DELETE RESTRICT,
 ADD COLUMN content_hash TEXT, ADD COLUMN outcome TEXT;
CREATE UNIQUE INDEX one_active_version_review_per_draft ON review_requests(draft_id) WHERE document_version_id IS NOT NULL AND status IN ('pending','accepted');
CREATE TABLE pre_review_results (
 result_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), run_id UUID NOT NULL UNIQUE REFERENCES ai_runs(run_id) ON DELETE CASCADE,
 document_version_id INTEGER NOT NULL REFERENCES document_versions(version_id) ON DELETE CASCADE,
 result_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX pre_review_results_document_version_id_idx ON pre_review_results(document_version_id);
CREATE TABLE review_annotations (
 annotation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), request_id UUID NOT NULL REFERENCES review_requests(request_id) ON DELETE CASCADE,
 document_version_id INTEGER NOT NULL, clause_id INTEGER NOT NULL, clause_code TEXT NOT NULL,
 annotation_type TEXT NOT NULL CHECK(annotation_type IN ('COMMENT','ISSUE','SUGGESTED_CHANGE','QUESTION')),
 comment TEXT NOT NULL, suggested_text TEXT, created_by UUID NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX review_annotations_request_id_idx ON review_annotations(request_id);
CREATE TABLE ai_feedback (
 feedback_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), request_id UUID NOT NULL REFERENCES review_requests(request_id) ON DELETE CASCADE,
 ai_run_id UUID NOT NULL REFERENCES ai_runs(run_id) ON DELETE CASCADE, reviewer_user_id UUID NOT NULL, finding_id TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('ACCEPTED','REJECTED','PARTIALLY_CORRECT','EDITED')), corrected_data TEXT,
 approved_for_evaluation BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(request_id,ai_run_id,finding_id,reviewer_user_id)
);
CREATE FUNCTION protect_review_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.document_version_id IS NOT NULL AND
 (NEW.document_version_id IS DISTINCT FROM OLD.document_version_id OR NEW.content_hash IS DISTINCT FROM OLD.content_hash OR NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.draft_id IS DISTINCT FROM OLD.draft_id)
 THEN RAISE EXCEPTION 'Review version identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_identity_immutable BEFORE UPDATE ON review_requests FOR EACH ROW EXECUTE FUNCTION protect_review_identity();
