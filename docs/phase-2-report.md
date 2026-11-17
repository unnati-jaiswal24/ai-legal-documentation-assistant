# Phase 2 completion report — clause versioning

## Summary

Phase 2 adds immutable legal clause versions beneath the existing logical Clause,
pins template assignments to exact versions, and reads frozen text/citations in
the existing deterministic assembly and public catalog. Phase 1 snapshots remain
unchanged and readable. This phase does not introduce Admin Studio UI, RAG, new
models or a legal-approval policy/API.

## Files changed

| File | Purpose |
| --- | --- |
| `server/prisma/schema.prisma` | ClauseVersion/Text/Source, relations and nullable composite template pin |
| `server/prisma/migrations/202611170002_clause_versions/migration.sql` | Transactional backfill, immutable-material triggers and assignment guards |
| `server/prisma/migrations/202611170003_clause_pin_guards/migration.sql` | Follow-up guards for moving pins, unreviewed template pins and stable approved clause codes |
| `server/src/services/clauseVersionService.js` | Pinned reads and admin-authorized create-DRAFT authoring primitive |
| `server/src/services/legalSourceSnapshot.js` | Shared frozen-source schema and server-side capture |
| `server/src/services/templateEngine.js` | Load pinned version material; retain deterministic assembly rules |
| `server/src/routes/templateRoutes.js` | Public catalog reads pinned wording/citations and adds version metadata |
| `server/src/services/agreementSnapshot.js` | Optional clause pin provenance while accepting older snapshots |
| `server/prisma/seed.js` | Prisma 7 adapter and development fixture version/pin creation |
| `server/src/scripts/setupDb.js` | Replace destructive raw-dump execution with additive migrations and idempotent seed |
| `server/src/services/clauseVersionService.test.js` | Seven unit regressions |
| `server/src/routes/templateRoutes.test.js` | Two catalog HTTP regressions |
| `server/src/services/clauseVersions.integration.test.js` | Backfill/versioning/authoring and safe setup PostgreSQL tests |
| `server/src/services/documentSnapshots.integration.test.js` | Run the clause migrations in the existing isolated schema |
| `server/src/services/documentExportService.test.js` | Localized fixture uses pinned version text |
| `server/src/services/fixtures/agreementFixture.js` | Separate legacy and pinned material in the shared fixture |
| `README.md`, `docs/current-architecture.md`, `docs/template-authoring.md`, `docs/document-lifecycle.md`, `docs/phase-2-report.md` | Status, lifecycle, setup, compatibility and this report |

## Database migrations

Migration `202611170002_clause_versions` creates:

- `clause_versions`: stable parent ID, per-clause version number, DRAFT/APPROVED/
  ARCHIVED status, scalar author/reviewer UUID provenance, timestamps and summary.
- `clause_version_texts`: all localized title/legal/plain text per version.
- `clause_version_sources`: source ID, optional note and frozen JSON metadata for
  act name/year, section number, excerpt and last-reviewed date.

It adds nullable `template_clauses.clause_version_id` with a composite foreign key
that guarantees the version belongs to the same logical clause. Locks and a
transaction prevent partial backfill; equality/count checks run before commit.
Every existing clause receives version 1, all languages/sources are copied, and
every existing template assignment is pinned. No legacy tables/columns are dropped
or renamed and no existing document snapshots are rewritten.

Only clauses already used by an APPROVED template inherit APPROVED status.
Unreviewed/unused material stays DRAFT. Historical actor/approval date remains
unknown/null, explicitly explained by changeSummary. This preserves existing
recorded approval rather than asserting fresh legal review.

Database triggers protect approved/archived rows and all child material, including
inserts/deletes and attempts to move text between versions. Approval/material
edits lock the parent version to serialize writes. Approved versions may only
transition to ARCHIVED without modifying content/provenance; previously pinned
templates retain access, while new assignments cannot select archived versions.

Migration `202611170003_clause_pin_guards` is an additive follow-up rather than a
rewrite of the already applied backfill. It checks both old/new template parents
when moving an assignment, blocks publication with unreviewed pins and prevents
renaming a logical clause code once it has approved material. These are integrity
guards, not a complete template-publishing/legal-policy implementation.

Both migrations were applied locally. Verification found seven versions, seven
approved legacy versions, zero missing/cross-clause pins and zero text mismatches.
The column intentionally stays nullable at the database expansion stage; runtime
reads/new writes require explicit valid pins.

## API changes

No new public/admin endpoint is introduced. `GET /api/templates` retains its
existing shape and adds `clauseVersionId`/`clauseVersionNo` to clause objects.
The live draft clause preview and newly generated snapshots also include these
additive identifiers. Catalog/assembly never fall back to legacy text if pins are
missing or invalid. Existing auth, AI, review and download URLs remain unchanged.

## Frontend changes

None. Existing clients ignore additive version metadata. Admin editing is reserved
for Phase 3, after this versioning foundation is established.

## Authoring behavior and security implications

`createClauseDraftVersion` is an internal service primitive, not an HTTP route.
It checks the supplied existing actor has ADMIN, validates the input with Zod,
checks version ownership, language IDs and source IDs, and never accepts approval
fields. Future route handlers must supply the actor from the authenticated session.

It clones an explicitly selected source version into a new DRAFT, optionally with
human-authored replacement languages/sources. Unchanged sources preserve their
original frozen metadata; new sources are captured from database records by the
server. Version allocation and audit insertion are atomic with bounded Serializable
retries. Audit failure rolls back the revision. No template pin is automatically
changed and no legal text is generated or rewritten by AI.

ADMIN authoring access is not legal-review authority. There is no new automatic
approval/publishing mechanism. Database migrations and the existing development
seed preserve their recorded/fixture approval semantics only. Production approval
roles, supervision and disclosures still require owner/legal policy decisions.

## Tests added

Unit/HTTP tests prove pinned text/source independence from legacy changes, fail-
closed handling of bad pins/sources, archived historical access, unchanged optional
clause rules/interpolation, new snapshot provenance, Phase 1 shape compatibility,
strict draft input schemas and pinned catalog behavior.

The PostgreSQL suite applies migrations to unique disposable schemas and verifies:

- Every language/source is copied and unused/unreviewed material stays DRAFT.
- A snapshot inserted before the clause migration retains its exact JSON/hash.
- Approved parent/text/source mutations and deletion are rejected by SQL/ORM.
- Draft creation preserves originals, records audit and checks actor/source IDs.
- Concurrent drafts receive distinct sequential versions; audit errors roll back.
- Null, wrong-clause, unreviewed and published-template pin edits/moves fail.
- A new template can use an explicitly approved synthetic revision while the old
  template/draft/document retain version 1.
- Archiving retains old references and rejects new assignments.
- `db:setup` works on an empty schema, then preserves a sentinel table/data and
  avoids duplicate version records when run again.

Only disposable fixture schemas are removed; existing application records are not
used for mutation testing. Development seed approval in tests is synthetic.

## Tests executed and results

| Check | Before Phase 2 | After Phase 2 |
| --- | --- | --- |
| Server `RUN_DATABASE_TESTS=true npm test` | 44 passed | 65 passed |
| Client `npm test` | 39 passed | 39 passed |
| Client `npm run build` | passed | passed |
| Prisma validate/generate | baseline available | passed |
| Local migrate deploy/status | Phase 1 current | both Phase 2 migrations applied; current |
| Running local template catalog | baseline available | 200; approved template has seven pins |
| Git whitespace check | clean | clean |

The existing pg deprecation warning during Prisma relation queries remains; all
assertions pass. The running development backend initially retained its old
generated Prisma client. Reloading the existing node watcher resolved its catalog
500; a fresh client and the running HTTP endpoint both verified the new schema.
No frontend dev server/browser session was started for this backend-only phase.
The historical compatibility fixture uses the original Prisma write path. A
raw-SQL fixture initially produced a generatedAt timezone mismatch on this local
configuration; integrity checks were retained unchanged. Direct SQL snapshot
imports require explicit timestamp normalization/verification and are not added
as a supported import workflow in this phase.

## Backward compatibility and assumptions

Legacy ClauseText/ClauseSource remain available for historical tools, but edits to
them no longer affect published agreements. Old clients need no code changes.
Phase 1 document provenance fields remain optional; old JSON/hash is not backfilled
or relabeled with a clause version the system cannot prove was originally used.
Custom draft overrides/interpolation/validation rules remain unchanged.

Unreviewed legacy DRAFT-template pins are retained by migration for data safety;
they cannot be used for assembly or published until the actual version is approved.
Source metadata is additionally frozen because referencing only mutable ActSection
records would not preserve approved citation meaning.

`db:setup` now preserves data rather than executing the historical SQL dump's DROP
statements. Fresh development seeding also uses the Prisma 7 pg adapter and creates
explicit versions before assigning them. Do not run the obsolete SQL dump against
an existing database. The setup command does not restore that dump's unrelated
legacy SQL business triggers; new databases continue using the tracked migrations
and existing application validation.

## Known limitations

Full template metadata/field immutability, Admin Studio, review/publishing policy,
revision editing UI and legal approvals remain Phase 3 work. Existing draft custom
text overrides are retained; this phase does not add a reviewer confirmation gate
for them. All version retention/deletion and privacy policies still require the
owner's decisions. User UUID provenance is stored as historical scalar identity,
consistent with document snapshots, rather than adding new user-deletion policy.

PostgreSQL superusers can bypass triggers; these guards are application/data
integrity controls, not cryptographic signatures or a defense against a privileged
database operator. No production rollout, push or legal-readiness claim is made.

## Manual verification steps

1. From `server/`, run `npm run db:generate` and `npm run db:migrate:deploy` before
   starting/restarting the backend (already done locally).
2. Request `/api/templates`; verify each clause has `clauseVersionId` and
   `clauseVersionNo: 1` for the existing catalog.
3. Create/fill/validate/generate a draft through the existing UI, then open/download
   its saved version. The deterministic agreement text should remain unchanged.
4. In an isolated test DB, attempt to edit an approved version/text/source; expect
   an immutability error. Use the internal authoring service to create a DRAFT
   revision and verify the original template still references version 1.
5. Run `RUN_DATABASE_TESTS=true npm test` in `server/`; it exercises the revision
   lifecycle with synthetic approval, isolation, cleanup and setup repeatability.
6. Run `npm test` and `npm run build` in `client/`.

## Recommended next phase

Phase 3: Admin Template Studio and clause-management APIs/UI, including configured
legal-review approval, new template versions, field/jurisdiction editing and shared
deterministic preview/validation. Bind every authoring actor to the session and
keep legal approval distinct from ADMIN authoring. Deterministic template rules
follow in the plan's dependency order; RAG and model changes should wait.
