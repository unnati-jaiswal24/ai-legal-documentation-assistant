# Step 7 delivery — Approved legal retrieval foundation

Implemented the relational-first knowledge index and hybrid retriever from roadmap
sections 26–33. No AI explanation/recommendation or final agreement behavior changed.
Grounded explanation integration follows in step 8.

Files: schema.prisma, migration 202611180008_legal_knowledge; ai/retrieval modules for
indexing, embedding transport, scope-safe SQL and citation allowlisting; indexing CLI
and package script; Compose/CI pgvector images; disposable migration/Studio tests;
retrieval unit tests; README, architecture and retrieval documentation.

The migration adds pgvector plus LegalKnowledgeChunk with context identity, hashes,
citations and optional embedding/model. No legal data or snapshots are rewritten.
Only published active templates and approved clause pins/frozen sources are eligible.
ActSection has no approval flag, so arbitrary statute rows are deliberately excluded.
This is approval in template/clause context, not invented corpus approval policy.

Retrieval filters current approval, document type, jurisdiction and clause language
context before direct-source/full-text/vector ranking. Raw SQL is schema-qualified;
tests caught and fixed Prisma adapter raw SQL not inheriting its model schema.
Citation helpers reject IDs outside the retrieved set. Embeddings are local/configured,
bounded and validated; cloud tags are rejected in production. Indexing skips unchanged
chunks, requires explicit rebuild for model changes and prepares vectors before writes.

Verification: baseline 117 server / 50 client tests; final 120 server / 50 client tests,
all passing, no DB skips. Client build, Prisma generate/validate and changed-code lint
passed. PostgreSQL tests cover unchanged indexing, direct-source priority, current
archive exclusion, language/state/type filters, real vector distance retrieval,
model-change rejection and failed rebuild preserving the index. Unit tests cover
embedding request/output contracts, citation rejection and schema injection rejection.
Golden legal text/snapshot/provenance/approval regressions still pass. Existing pg
query deprecation warnings remain nonfailing. No browser check was needed for this
backend-only delivery.

Local migration/status and index build were executed: 56 chunks created, zero embeddings because no embedding model is configured. pgvector 0.8.6 was already
installed. No model downloaded or live embedding benchmark run; synthetic vectors
exercise transport/storage/ranking only. All nine migrations are current. See
legal-retrieval.md for prerequisites, exact CLI, bounded-candidate limitations,
source-language semantics and future caller ownership requirements. Production
rollout and semantic-quality evaluation are not claimed.

Next: wire approved retrieval context and citation validation into grounded clause
explanations. Preserve deterministic legal assembly and snapshot independence.
