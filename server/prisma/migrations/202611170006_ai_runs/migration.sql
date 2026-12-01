BEGIN;
CREATE TABLE ai_runs (
 run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), feature TEXT NOT NULL,
 user_id UUID REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
 draft_id UUID REFERENCES drafts(draft_id) ON DELETE SET NULL ON UPDATE CASCADE,
 provider TEXT NOT NULL, model_name TEXT NOT NULL, prompt_version TEXT NOT NULL, schema_version TEXT NOT NULL,
 status TEXT NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED')), duration_ms INTEGER CHECK(duration_ms>=0),
 input_hash TEXT NOT NULL, retrieved_source_ids JSONB NOT NULL DEFAULT '[]', output_json JSONB,
 error_code TEXT, created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_runs_user_id_created_at_idx ON ai_runs(user_id,created_at);
CREATE INDEX ai_runs_draft_id_created_at_idx ON ai_runs(draft_id,created_at);
COMMIT;
