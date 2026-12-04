ALTER TABLE ai_runs ADD COLUMN document_version_id INTEGER REFERENCES document_versions(version_id) ON DELETE SET NULL ON UPDATE CASCADE,
 ADD COLUMN document_content_hash TEXT;
CREATE INDEX ai_runs_document_version_id_idx ON ai_runs(document_version_id);
