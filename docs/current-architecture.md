# Current architecture

Baseline inspected on 2026-11-17, after checkpoint `d38415c`. This describes the
working code, rather than treating every claim in the supplied summary as verified.

Phase 2 update: ClauseVersion, ClauseVersionText and ClauseVersionSource now
preserve versioned clause material. Template clauses pin a specific version;
assembly/catalog reads no longer use legacy ClauseText/ClauseSource. Approved
material and published clause assignments are protected by database triggers.
See [Phase 2 report](phase-2-report.md). The baseline account below is retained as
the historical Phase 0 checkpoint.

Phase 3 update: authenticated Admin Studio and verified-EXPERT review APIs/UI now
manage document types, draft template configuration, field options, clause drafts,
preview, validation, import/export, revision comparison, review and publishing.
Published template metadata/fields/options/labels/jurisdictions are immutable.
Approval receipts reference content hashes and revisions; edits invalidate review.
The owner selected verified EXPERT accounts as legal approvers. Configuration is
`LEGAL_REVIEW_ROLE=EXPERT`; unset disables approval/publishing. See the
[Phase 3 report](phase-3-report.md). The rule engine remains Phase 4.

## Runtime and data

SaralDocs is a JavaScript modular monolith: React 19/Vite 8/Tailwind 4 in `client/`,
Express 5 in `server/`, and PostgreSQL through Prisma 7 and its pg adapter.
Express serves `client/dist` when that directory exists. Development ports are
5173 (Vite), 4000 (Express), 5432 (PostgreSQL), and 11434 (Ollama).

The Prisma schema maps models to existing snake_case tables. Templates belong to
document types and have version numbers, fields with localized labels,
jurisdictions, and ordered clause assignments. A TemplateClause uses the composite
key `(templateId, clauseId)`; there is no single templateClauseId. ClauseText and
ClauseSource currently belong to a logical Clause, with no clause-version table.
Drafts store field values and optional clause choices separately.

## Main application paths

- Auth: JWT in an HttpOnly cookie, with Bearer/localStorage fallback; bcrypt
  passwords; role checks mostly inside routes. Password-reset email is not wired.
- Templates: public read-only catalog; new drafts require an APPROVED template.
- Drafts: authenticated creation, answer saving, optional clause choices,
  deterministic validation, clause preview, generation, version listing/download.
- Reviews: requests, assignment/status updates, text summaries, and notifications.
  Draft and review status machines are disconnected; no clause annotations.
- Dashboards: a mixture of API and mock data. REST clients can fall back to mocks
  on network errors; browser-only drafts are not authoritative DB records.

## Integrity and security gaps at baseline

DocumentVersion stores only metadata and DocumentFile stores route URLs.
Downloads reassemble current data, ignore the requested version number, and do not
check ownership. Version listing also lacks an ownership check. Generation is not
atomic with its status/audit updates and does not call validation internally.
These are directly relevant to Phase 1.

Other future work includes approved-template/clause immutability, explicit AI
field confirmation, CSRF, centralized RBAC, persistent/shared rate limits,
pagination, real DOCX, and legal/privacy governance. No production-readiness claim
is made by this baseline.

## Baseline verification

| Command | Result |
| --- | --- |
| `cd server && npm test` | 25/25 passing |
| `cd client && npm test` | 37/37 passing |
| `cd client && npm run build` | passing |

The sandbox initially prevented six HTTP tests from listening (`EPERM`). Running
the unchanged server suite with local-port permission passed all 25 tests.
These tests do not establish real database integration or production readiness.

See [AI architecture](ai-architecture.md), [template authoring](template-authoring.md),
and [document lifecycle](document-lifecycle.md). The complete supplied roadmap is
preserved in [CODEX_IMPLEMENTATION_PLAN.md](../CODEX_IMPLEMENTATION_PLAN.md).

## Phase 4 deterministic template controls

TemplateRule adds bounded typed conditions, nested groups, reviewed explanations
and optional-clause effects. The admin editor persists/copies/imports/exports these
with the template; legal approval hashes cover them and published rule rows are
immutable. User review exposes explicit clause choices and deterministic guidance.
Generation enforces rules, fields and placeholders atomically, with saved decision
provenance. No AI is called and existing snapshots remain independent of live rules.
See [template rules](template-rules.md) and the [Phase 4 report](phase-4-report.md).

## Step 5 bounded AI subsystem

AI feature logic lives under server/src/ai with a single audited model gateway,
versioned prompts, strict output schemas and semantic/PII guards. Ollama is the
default; cloud inference and cloud-backed model tags are blocked in production.
Owned intake/explanation APIs use server-selected template context. Intake proposals
require UI confirmation and a normal save. The additive AiRun table records metadata
without raw conversations or generated outputs. Existing legal snapshots/rules and
manual generation remain independent. See [AI subsystem](ai-subsystem.md).

## Step 6 durable field provenance

AiFieldSuggestion persists typed, owned pending proposals and short evidence quotes
under consent v3. DraftFieldValue now carries source, server confirmation time,
revision and applied proposal reference. Owned transactional confirmation saves one
exact proposal; stale revisions, provenance injection and unconfirmed generation
are rejected. New document snapshots retain accepted field provenance, while old
JSON/hashes remain unchanged. See [field provenance](field-provenance.md).

## Document–expert relationships (20 November 2026)

Saved-version reviews now belong to a persistent document expert connection. One
continuous chat covers its review rounds; later submissions default to the same
expert. Confirmed handovers interrupt unfinished rounds and revoke the former
expert’s access while preserving versions, formal feedback and client chat history.
Replacements receive a new invitation/chat and only explicitly shared completed
formal feedback. See [document collaborations](document-collaborations.md).
