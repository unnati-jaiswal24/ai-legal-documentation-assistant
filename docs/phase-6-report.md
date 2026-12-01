# Step 6 delivery — Durable field confirmation and provenance

Completed on 2026-11-18. This implements broad dependency step 6 and the original
roadmap's sections 24–25. Typed intake suggestions now survive refresh as separate
owned records. Explicit confirmation atomically saves the exact value and source/
confirmation receipt. Unconfirmed suggestions never become authoritative answers.
Existing template rules, legal text, review policy and historical exports remain
independent of AI.

## Files changed

- `server/prisma/schema.prisma` and additive migration
  `202611170007_field_provenance`: answer provenance/revisions and durable proposals,
  ownership/reference constraints, immutable receipts and safe cascading deletion.
- `server/src/services/fieldProvenanceService.js`: strict manual writes, persistence,
  owned reads, confirmation/dismissal, stale-revision checks and transactional audit.
- `server/src/services/answerProvenance.js`: pure receipt trust and snapshot metadata.
- `server/src/ai/gateway/modelGateway.js`, `ai/services/intakeService.js` and
  `routes/aiRoutes.js`: internal run-receipt return, mandatory consent v3, verified
  intake-to-proposal persistence and public opaque proposal identities.
- `server/src/routes/draftRoutes.js`: owned pending-proposal APIs, canonical answer
  metadata and manual-answer writes through the provenance service.
- `server/src/services/templateRuleEngine.js`, `templateEngine.js`,
  `validationService.js`, `agreementSnapshot.js`: unconfirmed-value exclusion,
  deterministic receipt checks, pending-required feedback and frozen provenance.
- `client/src/components/AnswerProvenance.jsx`, `components/ai/AiFieldSuggestions.jsx`,
  `pages/FillQuestions.jsx`, `pages/Review.jsx`: restored proposals, explicit durable
  decisions, stale-state UI, provenance labels, conflict recovery and revision-aware
  saves that preserve other edits. Draft-specific component state prevents reuse
  across opened drafts. Partial Save progress works independently of final checks.
- `client/src/api/client.js`, `api/drafts.js`, `api/ai/client.js`, `api/ai/config.js`,
  `components/ai/AiConsentDialog.jsx`, `AiChatbox.jsx`: authenticated real proposal/
  answer requests, consent version v3 and updated persistence/action disclosures.
- `server/src/services/answerProvenance.test.js`, expanded `ai/ai.integration.test.js`,
  existing migration/gateway tests, client consent/bounded-AI/start-flow tests:
  provenance, persistence, ownership, injection, concurrency and failure regressions.
- README and architecture/lifecycle/subsystem docs, `field-provenance.md` and this
  report: deployment, semantics, privacy, compatibility and next delivery.

## Migration and compatibility

DraftFieldValue gains source (USER, AI_SUGGESTED, USER_CONFIRMED_AI, IMPORT), nullable
confirmedAt, integer revision and nullable suggestionId. Existing values retain
USER/revision 1 with null confirmation time; their original entry method cannot be
reconstructed. The UI labels them “Previously saved answer,” not newly confirmed
manual/AI entries. No historical timestamps, clause pins or snapshot JSON are inferred.

AiFieldSuggestion stores the draft/field/successful owned intake run, immutable typed
value, confidence, short evidence quote, consent version, observed base revision,
status and creation/decision times. One pending row per draft/field is enforced.
Only pending decisions may transition to CONFIRMED, DISMISSED or SUPERSEDED. Material
and finalized decisions are immutable. Source/reference/time constraints and an
exact-receipt trigger protect AI-confirmed answers. Answer material updates increment
revision, including direct DB edits. A deferred proposal reference preserves normal
draft deletion alongside cascade cleanup; deletion integration coverage passes.

Prisma generate/validate and local migrate deploy/status passed. All eight migrations
are current. Deploy generate/migrations before the API and matching client. No seed,
model or legal corpus changes were required. Prefer a forward fix; dropping proposal/
provenance data would destroy receipts. Older clients' manual writes without
expectedRevision remain supported as explicit manual writes, but cannot author AI
source metadata. Old intake consent payloads are deliberately rejected.

## APIs and user behavior

Owned draft detail now returns source/time/revision/proposal reference for answers
and pending fieldSuggestions. New owned APIs list pending proposals and explicitly
confirm/dismiss by opaque ID. Confirmation accepts only expectedRevision; the client
cannot replace the proposal value, author a source/time, select another field or
inject an actor/status. Invalid bodies return 400, foreign owners/IDs 404 and stale/
already-decided conflicts 409. Reads/actions use no-store and real server calls.

Confirmation locks the owned draft, checks the exact pending proposal and base
answer revision, records the decision, saves USER_CONFIRMED_AI with server time and
receipt ID, and inserts required audit inside one Serializable transaction. Repeated
matching confirmation returns the original receipt without duplicate writes/audit.
Repeated dismissal is idempotent. Superseded/dismissed proposals cannot be applied,
and a confirmed receipt cannot be reapplied after a manual change.

Manual saves accept unique assigned field IDs, values and optional expectedRevision.
The current UI always supplies expected revisions. Any stale item rolls back the
entire batch. Changed values become USER and clear the applied receipt; exactly
unchanged saves preserve source/time/revision. IMPORT is reserved, not an added import
workflow. All new writes/decisions have required audit. Audit failure rolls back value,
receipt, revision and draft timestamp.

Pending proposals stay separate from accepted answers, including during refresh and
later model requests. A newer proposal supersedes pending rows for the same field
only. If an answer changes while inference runs, the saved returned proposal is
stale and cannot overwrite it. Existing valid answers remain usable while a proposal
is pending. Missing required answers with pending proposals produce a clear review/
confirm-or-enter-manually error. Defensive AI_SUGGESTED rows and invalid/forged AI
receipts stay out of rule evaluation/interpolation and block generation, including
when a template default would otherwise supply a value.

The UI restores pending decisions from the server. Confirm and save value saves only
that answer; unrelated local edits remain unsaved. Dismiss is durable. Stale controls
are disabled with an explanation. Provenance appears in the questionnaire and Review;
confirmation time is available. Manual edits show unsaved status, then manual source
after saving. Partial Save progress now bypasses browser native required validation;
Continue and deterministic server validation/generation retain the required checks.
Development mock proposals cannot acquire fabricated AI confirmation provenance.

## Privacy and snapshots

Consent v3 explicitly describes stored proposal values, supporting quotes and request
metadata; its exact version is required before inference and recorded per proposal.
Full conversation history and AiRun.outputJson are still not stored. Evidence quotes
can include names and are private owned-draft product data. Pending/finalized quotes
are retained with that draft; retention duration remains a product decision. Draft
deletion removes answers/proposals through existing owned deletion behavior.

New snapshot schemaVersion 1 adds optional fieldProvenance per key: source,
confirmedAt, suggestionId and aiRunId. Reviewed defaults are marked TEMPLATE_DEFAULT.
Old JSON/hashes remain untouched and valid; historical downloads never query live
suggestions or reevaluate confirmation. Golden contract text and existing PDF/hash/
clause-version invariants continue passing.

## Verification results

| Check | Baseline | Final |
| --- | --- | --- |
| Server RUN_DATABASE_TESTS=true npm test | 105 passing | 117 passing, no skips |
| Client npm test | 47 passing | 50 passing |
| Client production build | passing | passing |
| Prisma validate/generate | available | passing |
| Local migration deploy/status | through 006 | 007 applied; current |
| Targeted changed-code lint | clean | passing |
| Git whitespace check | clean | passing |

New unit checks cover exact AI receipt identity/value/time/revision, unconfirmed/unknown
provenance, exclusion from rules/defaults/interpolation, pending-required behavior,
transactional generation rejection and frozen snapshot references.

Real HTTP + disposable PostgreSQL tests cover owned pending reads, consent version,
provenance injection, immutable proposal values/decisions, exact/idempotent confirmation,
unchanged-save retention, manual reset, historical snapshot independence, answer changes
during inference, durable dismissal, supersession, whole-batch stale rollback, audit
failure rollback, concurrent confirmation/manual-save revision conflicts, forged/cross-
draft receipts, defensive unconfirmed rows and cascading deletion with confirmed values.

Client contracts cover opaque-ID/revision-only confirmation, cookies, failure propagation,
consent v3, disabled stale/mocked proposals, provenance labels without invented legacy
history and real answer read/save metadata. The existing pg deprecation warning remains.
Tests exposed native UPSERT's INSERT-trigger interaction for an existing AI answer;
confirmation now explicitly updates an existing row or creates a new row. The expanded
suite initially consumed the fixture's real AI rate limit, so additional provenance
scenarios use a separate test router bucket; production limits were not relaxed.

## Browser verification

Used real login, frontend/API and a disposable seeded PostgreSQL schema, with a
controlled local HTTP model. Prepared a proposal through authenticated intake. A
fresh questionnaire showed the pending proposal while the fee was blank. Confirm
and save value saved fee 5000 with source USER_CONFIRMED_AI, time, receipt and revision 1;
an unrelated unsaved client-name edit remained unsaved. Reload preserved both the
confirmed answer and unrelated local edit without resurrecting a removed proposal.

A normal manual edit/save changed fee to 6500, source USER, no receipt, revision 2.
Another proposal was prepared, then the saved answer changed independently. Reload
showed stale feedback and disabled confirmation while keeping the current answer.
Dismiss followed by reload kept the proposal absent and the answer unchanged. Desktop
and 390px mobile output were checked; mobile had no horizontal overflow. The mobile
stale-state screenshot was inspected at /tmp/saraldocs-phase6-stale-mobile.png. Browser
runtime errors were empty. Browser/fixture services stopped and its isolated schema
was dropped. No synthetic records entered the working public database.

This verifies persistence/workflow behavior using an explicit fixture, not live model
quality. No live Ollama inference or production rollout was performed in this delivery.

## Limitations and next delivery

Confirmation proves an authenticated owner's explicit API action, not human presence
against an automated client or privileged DB operator. Owners may still enter any
manual answer. Earlier accepted answers may have unknown historical AI involvement;
this migration does not manufacture that provenance or force a new policy on all
legacy documents. Legacy manual clients omitting revisions retain last-write behavior;
the current UI and confirmation API enforce revisions.

PII detection/evidence matching remain heuristic; typed suggestions still require
review for meaning. Pending suggestions have no independent expiry and stay until
confirmed, dismissed, superseded or the draft is deleted. There is no full proposal-
history/audit administration UI or retention policy. Durable full conversation and
model outputs are not introduced. Template defaults remain valid reviewed defaults.

Next: broad step 7, legal retrieval/RAG over approved sources and pinned clause
material. Keep proposal/provenance and deterministic generation boundaries intact.
