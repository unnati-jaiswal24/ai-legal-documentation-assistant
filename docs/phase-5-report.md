# Step 5 delivery — Bounded AI subsystem

## Summary and roadmap mapping

Implemented broad dependency step 5 (the original roadmap's section 19 / named
Phase 4): a single audited AI boundary with local provider policy, versioned prompts,
JSON Schema output, Zod and semantic checks, safe failures and bounded requests.
Existing feature-service imports remain compatibility facades. All legal-core rule,
validation, approval, assembly and immutable export behavior remains deterministic.

The UI now requires confirmation before applying intake proposals. This minimal
part of step 6 was necessary to preserve the roadmap's non-negotiable confirmation
invariant while changing the intake contract. Database field provenance / confirmedAt
and persisted pending suggestions remain the next delivery. No RAG, recommendation,
pre-review, agents, training or evaluation/model-selection product was added.

## Files changed

- `server/src/ai/config/modelConfig.js`, `questionnaireFields.js`: validated model,
  timeout/size/history/context settings and generic field descriptions.
- `server/src/ai/gateway/modelGateway.js`, `ollamaGateway.js`, `errors.js`: single
  inference boundary, Ollama HTTP transport, provider policy, exact-tag health,
  bounded response reading, abort/deadline, no inference failover/retries, safe errors
  and required metadata audit. Gemini SDK creation is lazy and development-only.
- `server/src/ai/prompts/promptRegistry.js`: the sole production system-prompt source
  with feature-specific prompt/schema versions.
- `server/src/ai/schemas/intakeSchema.js`, `explanationSchema.js`, `reportSchema.js`:
  strict schemas shared by model constraints and server validation.
- `server/src/ai/guards/piiGuard.js`, `scopeGuard.js`: common identifier guards,
  report redaction, field allowlists/type coercion and user-evidence validation.
- `server/src/ai/services/intakeService.js`, `explanationService.js`,
  `reportSummaryService.js`: bounded feature orchestration, no provider SDK calls,
  answer writes, workflow writes, fabricated explanations or parser fallback.
- `server/src/config/aiConfig.js`, `services/aiService.js`, `reportService.js`:
  compatibility facades after relocating the actual behavior.
- `server/prisma/schema.prisma`, migration `202611170006_ai_runs`: metadata model.
- `server/src/routes/aiRoutes.js`: authenticated owned-draft intake/explanation,
  strict request schemas, server-selected pins/sources, rate limits, abort signals,
  safe health, no-store and local feature-flag support for existing generic routes.
- `client/src/api/ai/client.js`, `config.js`, `hooks/useAiAssistant.js`: explicit
  suggestion contract, authenticated requests, no implicit failure-to-mock path,
  production mock prohibition, bounded history and consent version v2.
- `client/src/components/ai/AiFieldSuggestions.jsx`, `AiChatbox.jsx`,
  `AiConsentDialog.jsx`, `AiStatusIndicator.jsx`, `ClauseExplanationPanel.jsx`:
  separate proposal review, explicit confirmation/dismissal, truthful data-flow
  consent, retained unsent message at consent, and identifiers-only explanation.
- `client/src/pages/FillQuestions.jsx`, `Preview.jsx`, `AssistantUnavailable.jsx`:
  proposals stay separate from answers until confirmation; provider-neutral consent;
  unscoped standalone legal chat replaced with navigation to an owned agreement.
- Server/client environment examples and `docker-compose.yml`: local flags/models,
  legacy aliases and disabled production Gemini flags.
- New `server/src/ai/gateway/modelGateway.test.js`, `ai.integration.test.js`,
  `client/src/__tests__/boundedAi.test.js`; existing AI/report/consent tests updated
  for the moved services, stricter semantics, metadata injection and truthful copy.
- Snapshot/clause integration fixtures apply migration 006. README and architecture/
  lifecycle docs link current subsystem documentation and this report.

## Migration and deployment

The additive migration creates ai_runs with UUID identity, feature, optional verified
actor/draft references, provider/model, prompt/schema versions, status, duration,
input hash, source IDs, nullable structured output, safe error code and creation
time. Actor/draft deletion nulls references without rewriting legal snapshots.
Indexes support actor/draft plus time. Existing rows, snapshots and legal material
are untouched; no seeds changed.

Prisma generate/validate, local migrate deploy and migrate status passed. All seven
migrations are current. Deploy generate/migrations before the API. No legal corpus
or model download was performed. Prefer a forward fix rather than dropping run
metadata. Model-service availability is independent of deterministic generation.

## APIs and runtime changes

Intake requires authentication, owned draftId, explicit consent, strict user/assistant
history and bounded message. It returns fieldSuggestions (known key, coerced value,
confidence and verbatim user evidence), missingFieldKeys and nextQuestion. It no
longer returns authoritative extracted_fields or guesses an effective date. Unknown,
duplicate, type-invalid, fabricated-evidence or PII output rejects the whole result.
No service writes questionnaire values or draft status.

Single-clause explanation requires owned draftId and an assigned clauseId. The server
loads pinned reviewed unfilled text and frozen sources; client title/legalText and
foreign assignments are rejected. Interpolated answers and custom overrides are not
sent. A provider failure returns unavailable instead of invented legal prose.

Generic questionnaire help and report retain consent/strict input/rate limits and
response shapes. They remain anonymous compatibility routes with null actor/draft
run metadata. Reports redact identifiers/name fields. New local feature flags enable
them independently of old Gemini names; explicit generic flags enable production
local guidance while the legacy dev flag remains development-only. No output-history
API or persisted AI output was added.

All provider calls pass through the gateway. Ollama is the default even when an API
key exists; intake/single explanation always use Ollama. Explicit development Gemini
compatibility uses the same output/audit boundary. Production rejects Gemini before
network access and rejects public Ollama URLs, cloud tags or remote model metadata
before sending agreement content. Health requires the exact installed tag and does
not expose provider URLs/errors. Production browser builds disable mocks; network,
HTTP and provider failures do not silently produce demo responses.

## Tests and results

| Check | Baseline | Final |
| --- | --- | --- |
| Server RUN_DATABASE_TESTS=true npm test | 90 passing | 105 passing, no skips |
| Client npm test | 43 passing | 47 passing |
| Client production build | passing | passing |
| Prisma validate/generate | available | passing |
| Local migration deploy/status | through 005 | 006 applied; current |
| Targeted changed-code lint | clean | passing |
| docker compose config --quiet | valid | valid |
| Git whitespace check | clean | passing |

Coverage includes schema transmission and server-owned prompts, configured model/
context bounds, malformed/truncated/oversized/unknown-field outputs, semantic IDs,
PII, input/history limits, master switch/config errors, no retries/failover, safe
provider error mapping, cancellation and timeout against an uncooperative transport,
exact model health, public/cloud-model production rejection before payload transfer,
required audit failures, prompt/schema provenance and absence of raw inputs/outputs.

A disposable DB and real local HTTP provider transport verify authentication,
ownership, malformed history/consent/system-prompt injection, known typed suggestions,
no draft/answer/version writes, semantic failure metadata, server-selected clause pins/
sources, anonymous generic/report paths, redaction and database audit failure before
inference. Existing snapshot/hash/PDF, immutable versions, approval/rule and golden
agreement regressions continue passing. Client tests verify production mock blocking,
HTTP/network propagation, cookies, identifiers-only explanations, proposal rendering
without application, escaping and agreement-scoped navigation. The existing pg
query deprecation warning remains nonfailing. A new SSR test initially imported a
CommonJS router through the Vite evaluator; using the normal package import fixed
the test harness, and the suite was rerun successfully.

## Browser verification

Started the actual API/frontend against a disposable seeded PostgreSQL schema and
a deterministic HTTP Ollama-compatible fixture on separate ports. Real CLIENT login,
consent v2, owned draft, schema transport and PostgreSQL audit were used. A synthetic
INR 5000 message produced a separate proposal/evidence panel while the fee answer
remained blank. Opening proposal review closed the docked chat; Confirm value changed
only the form edit to 5000 and removed the proposal. A fresh owned-draft API read
still had zero saved answers. No runtime browser errors were reported. Desktop
layout was visually inspected (`/tmp/saraldocs-phase5-suggestion.png`).

Hot reload reset the open chat during copy updates; references were refreshed and
the final scenario repeated. The browser was closed, fixture services stopped, and
its exact isolated schema removed. No synthetic user/legal records entered the
working database. The normal development services were left running.

A real local Ollama check failed because no service listened on 127.0.0.1:11434.
Therefore no live inference quality, real model response or cloud provider call was
verified. Transport/service/UI correctness tests use explicit fixtures. This is a
recorded verification limitation, not a reason to invent fallback results.

## Security, compatibility and limitations

- Required metadata writes fail closed before output can be returned. AiRun stores
  no raw prompts, messages, prepared inputs or outputJson. Input hashes are not
  anonymization; low-entropy values can be guessed. Retention policy is undecided.
  A crash can leave PENDING metadata; reconciliation is later observability work.
- PII checks and semantic bindings are heuristic. Typed schema/evidence matching
  does not establish factual/legal correctness or prove a proposed value matches
  the user's intent. Explicit confirmation remains essential. Natural-language
  output can still contain unsupported claims; full retrieval/citation validation
  and model evaluation are later work.
- The application cannot attest to a compromised local model service. Network
  isolation and egress controls remain deployment responsibilities. The initial
  production URL allowlist supports loopback, Docker `ollama`, and private IPv4;
  other internal DNS/private IPv6 hosts need a later reviewed configuration option.
- No arbitrary field keys, system prompts, final legalText, approval or workflow
  changes are accepted from a model. Deterministic rules/generation are unchanged.
- Existing client/service call sites migrate together. Intake's response and the
  single-clause request intentionally tighten their contracts; old callers sending
  legalText or no owned draft now receive errors. Generic/report response shapes
  and the main aiService/reportService module imports remain compatible. Internal
  callOllamaChat/config constants are replaced by the unified gateway.
- Confirmation changes an edit only; a normal save persists it as existing user
  data. Durable field source/confirmation provenance and pending proposals are not
  yet represented in DraftFieldValue and are the next delivery. AI proposals never
  enter saved required-field validation automatically.
- Anonymous generic/report endpoints retain existing in-memory rate limiting;
  shared limits, broad security hardening, audit access/retention UI and legal review
  governance remain later work. No raw-output persistence or review authority was
  introduced in this delivery.

## Manual verification and next delivery

Generate/migrate, configure the local model endpoint and exact installed chat tag,
then check /api/ai/status. Sign in, open a draft questionnaire, consent to intake,
request a proposal, confirm/dismiss it, then save normally. Unknown fields, forged
system history and foreign draft IDs must not reach inference. Request a clause
explanation in preview and verify the server ignores no submitted wording: such
payloads must be rejected. Stop the model service; AI must show unavailable and
manual filling, rule validation, generation and saved exports must still work.
Inspect AiRun metadata in an isolated environment and confirm outputs/conversations
are absent. In production configuration, cloud provider/model attempts must fail
before agreement data is transmitted.

Next: broad step 6, durable AI field confirmation/provenance and validation of saved
confirmation state, followed by legal retrieval/RAG. No model-quality or
production-readiness claim is made by this refactor.
