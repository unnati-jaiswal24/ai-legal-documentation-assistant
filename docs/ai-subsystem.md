# Bounded AI subsystem

Broad implementation step 5 replaces feature-owned provider calls with one
server-owned, audited boundary. It does not add RAG, clause recommendation,
pre-review or AI authority over legal content or workflow.

## Runtime boundary

Feature services under `server/src/ai/services` validate consent/input and prepare
minimal context. `gateway/modelGateway.js` owns provider policy, versioned system
prompts, JSON Schema conversion, inference bounds, cancellation, Zod output checks,
semantic checks, PII output screening and required AiRun metadata writes.
`gateway/ollamaGateway.js` owns the local HTTP transport. Features do not import a
provider SDK or call provider endpoints directly. Existing aiService/reportService
module paths remain compatibility facades.

Prompts are defined only in promptRegistry.js: intake:v3, clause-explanation:v4,
reviewed-explanations:v2, questionnaire-help:v2 and report-summary:v2. Each has a
schema version recorded in AiRun. The browser cannot supply a system prompt,
model, provider or output schema. History roles are user/assistant only.

Each feature has a strict Zod output schema. Its JSON Schema is passed as Ollama's
`format`, then the returned JSON is parsed, checked with Zod and checked for
feature-specific identity/type constraints. This follows the provider's
[structured-output API](https://ollama.com/blog/structured-outputs). A schema does
not establish legal accuracy: untrusted values remain data, and no AI response
enters deterministic validation, template approval or legal-text assembly.

Inference uses temperature 0.1, bounded context/output, no application retries and
one configured SDK attempt. Request cancellation and timeout bound even injected
transports that ignore cancellation. Provider bodies/errors are never returned or
logged. Health checks require the exact installed model tag, not a matching prefix.
There is no fabricated explanation, rule-parser fallback, cloud failover or implicit
browser mock fallback when an inference fails.

## Provider policy

Ollama is the default, regardless of whether a Gemini API key happens to exist.
Intake and single-clause explanation always use Ollama. Generic guidance and
redacted report summaries use the configured provider. Explicit Gemini remains a
development compatibility path; every cloud call is rejected in production.

Production Ollama URLs are restricted to loopback, Docker hostname `ollama`, or
private IPv4 addresses. Public hosts are rejected. Before sending agreement data,
production inference fetches model tags and rejects missing tags, remote_host /
remote_model entries and cloud-tagged models. Operators must still isolate the
model service and control egress: these checks do not attest to a malicious proxy
or provide infrastructure-level privacy guarantees. Other internal DNS names and
private IPv6 endpoints are not supported by this initial production allowlist.

## Configuration

| Setting | Default / behavior |
| --- | --- |
| AI_ENABLED | true for compatibility; false blocks inference and health checks |
| AI_PROVIDER | ollama; gemini is explicit and development-only |
| OLLAMA_BASE_URL | http://127.0.0.1:11434 |
| OLLAMA_CHAT_MODEL | OLLAMA_MODEL compatibility alias, then llama3.2:3b |
| OLLAMA_EMBEDDING_MODEL | optional reserved config; no embeddings requested yet |
| AI_REQUEST_TIMEOUT_MS | 30000; range 100–120000 |
| AI_MAX_INPUT_CHARS | 12000 across prepared input and history; range 100–100000 |
| AI_MAX_HISTORY_MESSAGES | 8; range 0–30; excess rejected, not silently trusted |
| AI_MAX_OUTPUT_CHARS | 16000; range 100–100000; HTTP envelope also bounded |
| AI_CONTEXT_SIZE | 8192; range 1024–32768 |
| AI_MAX_OUTPUT_TOKENS | 2048; range 128–8192 |
| AI_GENERIC_EXPLANATIONS_ENABLED | explicit flag; legacy GEMINI_GENERIC_EXPLANATIONS_ENABLED fallback in services |
| AI_REPORT_GENERATION_ENABLED | explicit flag; legacy GEMINI_REPORT_GENERATION_ENABLED fallback |

Invalid limits/provider/URL/master flag fail closed. Generic questionnaire routes
are enabled by the new generic flag, or the legacy development-only
ENABLE_DEV_AI_ROUTE when the new flag is absent. Existing Gemini model/key settings
remain server-only and are never exposed by health responses. Compose enables the
local feature flags and disables legacy Gemini flags. Production browser builds
always disable mocks; development mocks require explicit VITE_AI_MOCK_MODE=true.

## Context and APIs

`POST /api/ai/intake-chat` requires authentication, an owned draft UUID, explicit
consent, a bounded message and bounded history. It loads the template's fields,
types and select options on the server. All supplied history is scanned for common
identifiers, including assistant history supplied by a client.

Intake returns fieldSuggestions, missingFieldKeys and nextQuestion. Suggestions
must reference known fields, have unique keys, type-compatible values and verbatim
evidence present in a user turn. Unknown keys, duplicates, unsupported types,
invalid options/dates and fabricated evidence reject the whole output. Missing-key
lists are advisory; the deterministic validator remains authoritative. Evidence
matching does not prove that a model interpreted the statement correctly.

AI inference never writes DraftFieldValue or workflow status. Step 6 now persists
validated proposals separately with consent v3. An owned explicit confirmation
transaction saves the exact answer and provenance; pending proposals cannot satisfy
required fields. Dismiss leaves answers unchanged. Model confidence is not displayed
as calibrated accuracy. See [field provenance](field-provenance.md).

`POST /api/ai/explain-clause` now accepts only draftId, clauseId and consent and
requires ownership. It loads the pinned ClauseVersion's unfilled reviewed text
and frozen source excerpts; submitted legalText/title are rejected. It does not
send interpolated personal answers or custom legal-text overrides. The explanation
is of reviewed template wording, not a review of a user's edited agreement.
Server source IDs are recorded with the run. This is pinned-source context, not the
later retrieval/citation-validation pipeline.

`GET /api/ai/status` reports safe configuration/model readiness without provider
URLs or raw errors. Generic questionnaire-help and report-content retain their
strict consent schemas and rate limits; they remain anonymous compatibility APIs.
Questionnaire help sends only allowlisted generic descriptions. Report summaries
redact name/identifier fields and common identifiers before inference. Their runs
have null user/draft IDs and outputs are not persisted or exposed in history APIs.

## Audit, privacy and failure behavior

Migration 202611170006_ai_runs adds feature, actor/draft references where verified,
provider/model, prompt/schema versions, status, duration, SHA-256 input hash,
source IDs, nullable output JSON and safe error code. An audit row is created before
inference; completion/failure updates are required before returning an output.
Audit failure returns unavailable. No feature persists raw prompts, full conversation,
prepared input or AiRun.outputJson. Step 6 stores the validated proposal value and
short user-evidence quote separately as owned product data with consent v3. Input hashes are metadata, not anonymization; low
entropy inputs can be guessed. No retention policy was invented. A process crash
may leave PENDING metadata; reconciliation is future observability work.

Generic and report responses keep their previous ready/unavailable shapes. Intake
uses the explicit suggestion contract instead of extracted_fields. The browser
propagates authentication, missing-route, disabled-service, provider and network
failures. Explicit development mock mode is distinct from provider failure.

PII detection/redaction is heuristic and not exhaustive. Prompts/schema/semantic
bindings cannot guarantee absence of unsupported legal statements inside prose.
Consent version v3 additionally describes durable proposal values/quotes and is
required by intake before inference; other disclosures retain detection limits
and explicit confirmation. Provider-neutral user disclosures replace hardcoded Gemini claims.
None of these checks constitutes legal approval or regulatory compliance advice.

## Deployment and verification

Run server db:generate and db:migrate:deploy before serving the new API. All eight
migrations were applied to the local development DB. Use the exact installed
Ollama tag. If the model is absent/unreachable, AI returns unavailable and manual
questionnaire/rule validation/snapshot generation remains functional.

The automated suites use a deterministic local HTTP model fixture and disposable
PostgreSQL schemas. The browser check used real application/authentication and the
same isolated model transport. A live local Ollama check could not run because
nothing was listening on 127.0.0.1:11434. No provider/model-quality evaluation,
cloud inference or production deployment is claimed by those tests.


## Intake reliability update (2026-11-19)

The chat accepts up to 8,000 characters per message instead of 1,000. The textarea does not silently truncate oversized pastes: it keeps the text, explains the processing limit, and disables sending until the user splits or shortens it. The server retains its 10,000-character request-message validation and 12,000-character prepared-input budget, including template metadata and selected user history. Oldest complete user turns are trimmed to fit; assistant text is not used as factual intake history. Every supplied history turn is still scanned for personal identifiers before trimming. Explicit retries reuse the failed message without adding another bubble or re-sending it as history.

A server-owned intake normalizer handles schema-valid proposals individually before the gateway's final strict schema and semantic checks. It normalizes explicit yes/no booleans and explicit calendar dates, and retains only values supported by a verbatim user quote and an allowed template field/type. It may recover a quote for a text value only if that exact whole value actually occurs in user text. Unsupported proposals are discarded; an entirely unsupported nonempty response still fails. Malformed root responses, personal identifiers and audit failures still fail closed. No cloud or canned-answer fallback was introduced. Proposals remain pending until individually confirmed.

A live local Ollama `llama3.2:3b` route check processed the 1,075-character fictional cafe scenario in about 16 seconds, persisted ten validated suggestions covering every required field, and saved zero answers automatically. The optional NDA choice was not returned in that run; the user can supply a follow-up or set it manually. This is a functional smoke test, not an accuracy benchmark or model promotion. Follow-up prompts are generated from missing required template fields and saved answers rather than using model-invented workflow questions. Error messages preserve the server's failure code, explain model/budget/timeout failures, and wrap in the chat instead of being clipped.


## Clause explanation citation update (2026-11-19)

The explanation prompt is now `clause-explanation:v4`. Its generated JSON Schema constrains clause identity to the requested clause and citation IDs to the server-selected frozen sources. Responses must still cite the reviewed clause and, when available, at least one legal source; unknown and duplicate citations fail validation.

A prose mention of a section or article is allowed only when its number and kind match an ACT_SECTION source actually included in the response's sourceIds. Unknown references, ranges implying uncited intervening provisions, mismatched article/section references, URLs, opaque source IDs in prose and definitive validity/enforceability claims remain blocked. This replaces an overly broad style check that rejected every section number, including the first template clause's supplied Section 10 citation. Reference matching is a grounding check, not proof of legal correctness.

Live local `llama3.2:3b` checks returned source-grounded explanations for three reviewed template clauses in approximately 3–4 seconds each. These checks used unfilled reviewed wording, not the user's completed agreement. Failed inference still shows an error without a fabricated fallback. The browser preserves failure codes, explains model validation/availability/timeout failures, cancels requests on panel close or clause changes, and shows the AI-generated badge only after successful generation.
