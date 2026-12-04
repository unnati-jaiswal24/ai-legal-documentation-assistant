# AI architecture and boundaries

## Current subsystem (broad step 5)

AI feature services now use one bounded, audited, schema-constrained gateway.
Production rejects cloud providers/models, intake proposals require explicit UI
confirmation, and explanation routes load pinned material from owned drafts.
Deterministic validation/rules/assembly remain independent of inference. See the
[current subsystem](ai-subsystem.md) and [delivery report](phase-5-report.md) for
configuration, exact boundaries and remaining provenance/RAG work.

## Step 6 provenance

Validated intake proposals now persist separately from accepted answers. Owned
confirmation atomically saves the exact value and source/confirmation receipt;
stale proposals cannot overwrite changed answers. Consent v3 covers proposal values
and short evidence quotes. Unconfirmed/invalid provenance stays out of rules and
generation, and new snapshots freeze accepted provenance. See
[field provenance](field-provenance.md) and the [step 6 report](phase-6-report.md).

## Historical baseline

`server/src/services/aiService.js` handles local intake/explanation and optional
Gemini batch explanations/questionnaire guidance. `config/aiConfig.js` wraps
Ollama's chat endpoint with JSON output, temperature 0.1, and a request timeout.
The configured local default is `llama3.2:3b`.

`reportService.js` has both a LangChain Gemini implementation and an Ollama branch
(selected with AI_PROVIDER=ollama and no API key/injected model). LangChain is
therefore used in the current code. Gemini configuration can enable cloud paths;
the current Docker Compose even enables Gemini feature flags. Production cloud
isolation still needs future work; it is not provided by Phase 0/1.

The browser AI client provides consent checks, sensitive-identifier scanning,
mock adapters and feature flags. AI routes also check consent and apply in-memory
rate limits. Current AI routes are not uniformly authenticated or scoped to owned
drafts. The questionnaire currently applies extracted fields directly into edits;
confirmation/provenance remains a later phase.

There is no implemented retrieval pipeline, citation allowlisting, embeddings
index, or evaluation harness. Do not treat ungrounded model output as legal facts.

## Preserved invariants

- AI is advisory. It cannot author final clause language, approve templates, or
  determine validation/workflow outcomes.
- `templateEngine.js` is deterministic; `validationService.js` uses code rules.
- Consent and PII guards must remain in place.
- Future assistance must use approved server-selected legal sources and validated
  structured output, with user confirmation for field/clause suggestions.
- The deterministic generation/export path must work without any model service.
- No model, provider, prompt, RAG or intake behavior changes are in Phase 0/1.

## Data flow

Browser answers go to Express and PostgreSQL. AI requests go through browser and
server checks to local Ollama or existing explicitly enabled Gemini features.
Generated legal text is assembled from DB clauses and answers; it never needs an
AI call. Phase 1 snapshots will retain personal agreement details in PostgreSQL,
so access controls and backups must protect them like draft answers. Retention,
deletion, reviewer access, and backup policy require owner/legal decisions; this
document does not invent those policies.

## Step 7 retrieval foundation

Approved template/clause contexts now have a relational/full-text index with optional
local pgvector expansion and citation allowlisting. No inference consumer is changed
yet. See [legal retrieval](legal-retrieval.md) for approval boundaries and deployment.

## Step 8 grounded explanation

Owned single-clause explanations now retrieve pinned clause text and frozen direct
source relationships, validate structured citation IDs, and show source excerpts.
Missing legal-source context is explicitly disclosed as clause-only. No AI output
changes legal text or workflow. See [step 8 report](phase-8-report.md).

## Step 9 optional-clause advice

Owned, consented recommendations use saved trusted non-identifier fields and an
allowlist of approved optional clauses from the draft template. Deterministic rules
remove ineligible candidates; AI never saves a selection. Users explicitly choose
and save through the normal clause workflow. See [step 9 report](phase-9-report.md).

## Step 10 saved-version pre-review

Consented advisory findings use an owned integrity-verified immutable snapshot,
redacted saved clauses/fields and frozen source context. Deterministic consistency
checks run before inference. Findings must reference allowed saved clauses, fields
and citations; results cannot change legal text or workflow. AiRun records the exact
version ID/hash without raw output. Empty findings do not establish legal validity.
See the [step 10 report](phase-10-report.md) for deployment and limits.
