CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
CREATE TABLE legal_knowledge_chunks (
 chunk_id SERIAL PRIMARY KEY, stable_key TEXT NOT NULL UNIQUE,
 template_id INTEGER NOT NULL REFERENCES templates(template_id) ON DELETE CASCADE,
 clause_id INTEGER NOT NULL REFERENCES clauses(clause_id) ON DELETE RESTRICT,
 clause_version_id INTEGER NOT NULL REFERENCES clause_versions(clause_version_id) ON DELETE RESTRICT,
 source_type TEXT NOT NULL CHECK(source_type IN ('ACT_SECTION','APPROVED_CLAUSE_VERSION')),
 source_id TEXT NOT NULL, jurisdiction_code TEXT NOT NULL, language_code TEXT NOT NULL,
 content TEXT NOT NULL, content_hash TEXT NOT NULL, citation_json JSONB NOT NULL,
 approved BOOLEAN NOT NULL DEFAULT true, embedding public.vector, embedding_model TEXT,
 created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((embedding IS NULL)=(embedding_model IS NULL))
);
CREATE INDEX legal_knowledge_filters ON legal_knowledge_chunks(template_id,jurisdiction_code,language_code);
CREATE INDEX legal_knowledge_fts ON legal_knowledge_chunks USING GIN(to_tsvector('simple',content));
