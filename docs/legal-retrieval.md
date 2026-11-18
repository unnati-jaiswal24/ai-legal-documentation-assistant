# Approved legal retrieval — step 7

The retrieval layer indexes only APPROVED templates of active document types, their
APPROVED pinned ClauseVersions, and their frozen ClauseVersionSource excerpts.
An ActSection review date is not treated as general legal approval. No user answers,
contracts, student comments, model outputs or internet content are indexed. Source
excerpts inherit the reviewed clause/template context; they are not independently
approved statutes or translated excerpts. Language filters identify the reviewed
clause context, not a claim that a source excerpt was translated into that language.

Each logical unit retains template/version, clause/version, jurisdiction, language,
source identity, citation metadata and content hash. Keys are stable within that
context. Retrieval first returns direct ClauseSource context for requested clauses,
then approved clause context and lexical matches; optional vectors expand results.
Filters for document type, optional exact template, jurisdiction, language and current
approval are applied before ranking. Archived sources/templates cannot leak from an
old index. Results expose stable K<chunkId> IDs, text and server-owned citations.
sourceContext formats context; validateCitations rejects unknown/duplicate/empty
citation sets. These helpers do not prove factual support for prose. Grounded
explanation integration is the next delivery, not silently enabled here.

Migration 202611180008_legal_knowledge requires pgvector in the public schema. It
creates a relational knowledge table, filter/GIN full-text indexes and an optional
vector column. Local pgvector 0.8.6 was already available. Compose and CI now use
pgvector/pgvector:pg16 rather than stock PostgreSQL; see the
[upstream installation instructions](https://github.com/pgvector/pgvector#installation).
Existing PostgreSQL installations must install the compatible extension binaries
before running migrations. Do not replace/delete a database volume to install it.
The migration fails explicitly if extension files/permissions are unavailable.
retrievalReadiness reports extension/model configuration; no mandatory startup
inference or model download is performed.

Run `npm run ai:index-knowledge` in server/. Unchanged chunks are skipped. New or
changed chunks are normalized/hashed and, when OLLAMA_EMBEDDING_MODEL is configured,
embedded via local /api/embed with truncate:false. Embeddings are validated for
finite nonzero values and dimensions. Production rejects remote/cloud model tags
before sending content. Timeout, input/output limits and private endpoint policy
come from the shared server configuration. No cloud failover or inference retries.
The index stores model/hash so incompatible vectors are not mixed.

Changing/removing an existing embedding model requires `--rebuild`. Changed vectors
are prepared before transactional writes; an embedding failure leaves the index
intact. Rebuild is explicit and never runs on startup. Deleted/archived material is
pruned on indexing, with runtime approval checks providing immediate exclusion.
With no embedding model, relational/full-text indexing works without Ollama. A
query embedding failure preserves relational/lexical results. Vector expansion uses
a bounded 200-row scoped candidate set and exact distance scan, not an ANN index.
This is appropriate for this initial small corpus, not a measured scalability claim.

No embedding model was selected or downloaded. Benchmarks of mxbai-embed-large,
qwen3-embedding and embeddinggemma-2 remain unmeasured without installed models.
Set an exact local model after evaluation; changing it requires rebuilding. Synthetic
vectors verified real PostgreSQL distance ordering and model guards, not semantic
quality. Long legal units exceeding the configured input bound fail indexing instead
of being silently truncated; source-preserving splitting remains future work.

Index material is derived, not the authority for legal text. Template/ClauseVersion
and frozen source records remain authoritative, and generated snapshots are unchanged.
Retrieval is an internal API requiring explicit scope; no general public legal-chat
or search endpoint was added. Future callers must construct scope from an owned draft,
not trust arbitrary browser jurisdiction/template claims. Custom Prisma clients must
pass their schema explicitly; raw SQL uses validated, quoted schema identifiers to
avoid crossing test/tenant schemas.
