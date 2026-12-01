# Phase 0 and Phase 1 completion report

## Summary

Implemented only the first task specified in CODEX_IMPLEMENTATION_PLAN.md:
baseline/documentation and immutable document snapshots. No clause versioning,
admin authoring, RAG, new models, or legal-policy changes were introduced.

The original working tree was extensive. With explicit owner approval it was
committed separately as `d38415c` (86 files). Phase 0 was then committed as
`3f1b976`, containing the supplied plan and four architecture documents, with no
application behavior changes. Phase 1 is a separate implementation commit.

## Files changed

Phase 0:

- `CODEX_IMPLEMENTATION_PLAN.md`: complete supplied specification.
- `docs/current-architecture.md`: inspected runtime, schema, flows, baseline and gaps.
- `docs/ai-architecture.md`: actual provider paths and preserved AI boundaries.
- `docs/template-authoring.md`: existing schema/seed workflow and future constraints.
- `docs/document-lifecycle.md`: generation, history and compatibility decisions.

Phase 1:

- `server/prisma/schema.prisma`: nullable legacy-compatible snapshot/provenance fields.
- `server/prisma/migrations/202611170001_document_snapshots/migration.sql`: additive
  columns, all-or-none check and update-prevention trigger.
- `server/src/services/agreementSnapshot.js`: versioned snapshot schema, creation,
  canonical serialization and SHA-256 hashing.
- `server/src/services/templateEngine.js`: additive provenance/source/field output
  and optional transaction client; interpolation and clause-selection rules remain
  unchanged.
- `server/src/services/documentExportService.js`: atomic generation, owned/integrity
  checked historical reads and pure snapshot PDF rendering.
- `server/src/routes/draftRoutes.js`: ownership checks, actual version selection,
  historical content endpoint, metadata additions, safe errors/cache headers and
  injectable dependencies for route tests.
- `server/src/services/documentExportService.test.js`: eight snapshot regressions.
- `server/src/services/documentSnapshots.integration.test.js`: six PostgreSQL
  subtests under one opt-in integration test, using disposable isolated schemas.
- `server/src/services/fixtures/agreementFixture.js`: synthetic data and transactional
  fake for fast unit/route checks.
- `server/src/services/fixtures/goldenAgreement.txt`: reviewed-by-code-review
  regression fixture for existing deterministic output (synthetic, not legally approved).
- `server/src/routes/draftRoutes.test.js`: four HTTP authentication/ownership/export
  tests; default auth is tested for unauthenticated access, authenticated route
  tests inject a test identity while retaining actual route/service logic.
- `client/src/api/client.js`: exact historical-version request without mock fallback.
- `client/src/pages/Documents.jsx`: saved-version viewer and legacy unavailability.
- `client/src/__tests__/documentVersion.test.js`: two client contract/failure tests.
- `.github/workflows/ci.yml`: enable PostgreSQL integration tests in existing CI.
- `README.md`, `docs/document-lifecycle.md`, `docs/phase-0-1-report.md`: implementation
  status, deployment/manual verification and this completion report.

## Database migration

Added `content_text`, `content_json` (JSONB), `content_hash` (64-character SHA-256),
`template_id`, `template_version_no`, and `generated_by_user_id` to
`document_versions`. All are nullable solely for pre-existing metadata-only rows.
No tables/columns were renamed or dropped. No existing legal content was changed.
Template/user identity fields are historical scalar provenance, not mutable joins.

The constraint rejects partially populated snapshots. The trigger blocks changes
to a previously snapshot-backed DocumentVersion, including identity and provenance.
Existing cascade deletion remains unchanged. No false historical backfill occurs.

The migration was tested on both existing legacy data and new generation in an
isolated PostgreSQL schema, then applied successfully to local `saraldocs`.
`prisma generate` and `prisma validate` passed.

## API changes

Existing POST generation, GET version-list and GET download paths stay available.
Generation returns an additional `contentHash`; the list adds `snapshotAvailable`,
`contentHash` and `contentUrl`. New
`GET /api/drafts/:id/documents/:versionNo` returns stored text/JSON/hash/metadata.

Historical listing/reads/downloads now require draft ownership. Downloads honor
the requested version and reject unavailable/corrupt snapshots instead of
reassembling current data. All exposed historical responses disable caching.
No changes were made to authentication/consent middleware or AI APIs.

## Frontend changes

The versions page offers **View saved version** for stored snapshots, shows the
saved agreement as safely escaped text and explains unavailable legacy downloads.
The editable questionnaire/clause preview and optional AI report remain separate.
Historical fetches propagate errors rather than substituting mock/live content.

## Tests added

Tests cover complete snapshot/provenance/source capture, golden legal text, stable
hashes through JSONB key reordering, old PDF/text preservation after live changes,
independent document/template version numbers, draft language, authentication and
ownership, unknown/invalid versions, legacy rejection, tamper detection, atomic
audit rollback, and bounded serialization retries.

Real PostgreSQL tests apply both migrations into a unique schema, preserve a
pre-migration metadata row, mutate live data, enforce the immutable-row trigger,
generate three versions concurrently, reject partial inserts, and prove rollback
on an actual SQL audit failure. Cleanup removes only the created test schema.

## Tests executed and results

| Check | Baseline / Phase 0 | Phase 1 |
| --- | --- | --- |
| Server `npm test` | 25 passed | 37 passed; database test skips unless enabled |
| Server `RUN_DATABASE_TESTS=true npm test` | not previously present | 44 passed, no skips |
| Client `npm test` | 37 passed | 39 passed |
| Client `npm run build` | passed | passed |
| Prisma validate/generate | existing client available | passed |
| Migration deploy/status | baseline applied | snapshot migration applied |
| Git whitespace check | clean | clean |

An upstream Prisma/pg integration emits a pg deprecation warning about concurrent
queries on one client during relation loading; all DB assertions pass. This phase
does not upgrade those dependencies.

## Browser verification

Used the cached agent-browser CLI against the running local frontend/backend.
Created a disposable synthetic account and draft; saved all required values,
validated, generated version 1, changed the client field and generated version 2.
Verified version 1 retains original text/hash and downloads as a real PDF (200,
application/pdf). Clicked **View saved version** and checked the rendered original
client name while the edited name was absent. No runtime errors or Vite overlay
were present. Desktop screenshot inspected; 390px mobile viewport had no horizontal
overflow. The existing shared hero requires scrolling to reach the versions UI.
Only synthetic verification records were removed afterward; existing user data
was not modified. Existing running development servers were left running.

## Security implications

Closes the version-list/download ownership gaps and detects stored-content
corruption. New version fetches cannot silently fall back to mock data. Hashes
are integrity checks, not digital signatures. Generated data is private document
content in PostgreSQL and requires appropriate backup/access/retention policy.
No external AI call or new secret/dependency was added.

Generation audit is now required inside the transaction: audit failure aborts
generation rather than recording an unaudited/partial version. Expected export
errors expose safe messages; generation/export error logs use codes without
contract text. Other baseline security concerns remain for the planned security
phase.

## Backward compatibility

Existing response keys and main URLs remain; new metadata is additive. The
internal `generatePdfBuffer`/`getDocumentExportContent` helpers now require exact
version number and owner instead of accepting a live draft alone; no other
production callers existed. Legacy records remain visible, but content retrieval
returns 409 `snapshot_unavailable`. This is deliberate: their original content
was never stored. Users must explicitly generate a new version.

## Architectural conflicts, assumptions and known limitations

- TemplateClause has a composite key, so snapshots store that key rather than
  inventing the specification's illustrative numeric templateClauseId.
- The engine needed only a transaction-client parameter and additive metadata;
  the deterministic assembly/validation rules were preserved. New generation
  correctly uses the draft language rather than always defaulting to English.
- The supplied architecture summary differed from live code: LangChain is used,
  reports already have a local branch, and AI routes are not uniformly protected.
  These are documented, not expanded into unrelated changes.
- PDF text/content is immutable under source-data changes. Identical bytes passed
  current regression tests, but future renderer/font/library upgrades are not
  guaranteed byte-identical without retained PDF files or a pinned renderer.
- Existing DOCX remains a plain-text fallback; real DOCX is outside this phase.
- Approved template/clause editing is still unversioned until Phase 2/3. Existing
  draft deletion also deletes its versions; retention policy was not invented.
- The generate API's existing lack of an internal validation gate is unchanged;
  this phase did not alter deterministic business validation. Publication and
  generation rule enforcement belong in the later deterministic-rule work.
- The test suite now covers this feature, not full product E2E/load/backup restore
  or legal readiness. No production deployment or push was performed.

## Manual verification

1. Apply `npm run db:generate` and `npm run db:migrate:deploy` in `server/` (already
   applied locally), then run the frontend/backend with their existing scripts.
2. Sign in, create a draft, fill all fields, validate, and generate a version.
3. Open generated versions and choose **View saved version**. Download the PDF.
4. Change answers and generate again. The first saved view/download must preserve
   its original names, amounts, clauses and citations.
5. Sign in as a different user and request the first user's version/list/download
   URLs: expect 404; unauthenticated requests must return 401.
6. Open a legacy metadata-only version: expect the unavailable notice and 409 on
   direct download. Generate a new version rather than relabeling current text.
7. Run `RUN_DATABASE_TESTS=true npm test` in `server/` and `npm test` /
   `npm run build` in `client/`. DB tests need permission to create/drop their own
   isolated schema and HTTP tests need a loopback port.

## Recommended next phase

Phase 2: additive ClauseVersion/ClauseVersionText/ClauseVersionSource models,
backfill version 1, and pin template-clause links to approved immutable clause
versions. Admin editing, RAG and model changes should wait for that foundation.
