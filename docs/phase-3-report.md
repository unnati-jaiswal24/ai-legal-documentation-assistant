# Phase 3 completion report — Admin Template Studio

## Summary

Implemented the Admin Template Studio and separate verified-expert review queue.
Admins can manage document types, create/configure/version templates, author clause
drafts, inspect legal sources, preview/validate, import/export, compare versions,
submit for review, publish approved revisions and archive templates. Publishing
uses the policy explicitly selected by the owner: verified EXPERT accounts approve
templates and clauses. ADMIN authoring access alone cannot approve.

The deterministic rule engine/editor is Phase 4 in the plan's broad dependency
order. No rule payload is silently accepted: nonempty rules are rejected until
that engine exists. No AI/RAG/model behavior was changed.

## Files changed

- `server/prisma/schema.prisma` and migration
  `server/prisma/migrations/202611170004_template_studio/migration.sql`: authoring
  metadata, revision/review hashes, field options and immutability guards.
- `server/src/services/studio/schemas.js`: strict authoring, preview, import and
  review-decision schemas; no browser-controlled status, actor or approval fields.
- `server/src/services/studio/studioService.js`: transactional authoring, cloning,
  export/import, exact-content legal review/publication and version comparisons.
- `server/src/services/templateValidationService.js`: template validation and
  sample-draft projection for shared deterministic previews.
- `server/src/routes/studioRoutes.js`: ADMIN authoring routes and verified-EXPERT
  review routes, safe errors and no-store responses.
- `server/src/middlewares/roleMiddleware.js`: reusable role checks plus origin
  protection for privileged cookie-authenticated writes.
- `server/src/index.js`: mount the new route groups.
- `server/src/lib/db.js`: honor the standard DATABASE_URL `schema` parameter,
  allowing actual application processes to use isolated test schemas.
- `server/src/services/templateEngine.js`: extract the same deterministic loaded-
  draft assembler for previews; use pinned template titles and configured defaults.
- `server/src/services/validationService.js`: extract deterministic loaded-draft
  validation; validate select/boolean values and non-finite numbers.
- `server/src/routes/templateRoutes.js`, `server/src/routes/draftRoutes.js`: expose
  options/placeholders/defaults, active catalog filtering, template language and
  owned-template field-ID validation on answer saving.
- `server/src/services/clauseVersionService.js`: accept existing PostgreSQL/seeded
  UUID-shaped actor IDs while retaining DB role/existence checks.
- `server/prisma/seed.js`: stable seeded document-type code/title for fresh installs.
- `server/.env.example`: document the selected LEGAL_REVIEW_ROLE setting.
- `client/src/api/studio.js`: privileged API calls without mock fallback and template
  form mapping that preserves translated labels/options.
- `client/src/pages/admin/Studio.jsx`: document-type, template, field/option/clause
  editors, shared previews, comparisons, source/history panels and expert screens.
- `client/src/routes/AppRoutes.jsx`, `client/src/components/Sidebar.jsx`,
  `client/src/components/dashboard/dashboardNavigation.js`: Studio routes/navigation.
- `client/src/components/FieldInput.jsx`, `client/src/pages/FillQuestions.jsx`:
  metadata-driven textarea/amount/options/default rendering and correct false values.
- `client/src/api/client.js`: retain structured validation details in API errors.
- `server/src/routes/studioRoutes.test.js`,
  `server/src/services/studio.integration.test.js`,
  `server/src/services/templateValidationService.test.js`,
  `client/src/__tests__/studio.test.js`: authorization, validation, workflow and
  client contract/field-rendering regressions.
- Existing clause/snapshot integration fixtures now apply the new migration and
  assert that published template mutation is blocked.
- `README.md`, architecture/authoring/lifecycle docs, and this report: deployment,
  policy, compatibility, verification and limitations.

## Database migration

`202611170004_template_studio` is additive. It adds stable nullable-unique code and
active flag to DocumentType; title/description/language/change-summary/revision,
review state/submitted hash and author/publication provenance to Template; and
placeholder/defaultValue to TemplateField. TemplateFieldOption stores select
values/labels/order. TemplateReview receives revision/hash/policy fields; a new
ClauseVersionReview records expert decisions and ClauseVersion receives review
state/hash fields.

Existing type codes are backfilled as TYPE_<id> and template titles are copied from
the current document type. Legacy reviews are not relabeled as Studio approvals.
No old document snapshot or approved clause text is rewritten. Published template
record/field/label/option/jurisdiction mutations are rejected by database triggers;
APPROVED → ARCHIVED is the allowed status-only transition. Stable type codes cannot
be changed. The migration was applied successfully to the local database.

## API changes

All `/api/admin/*` routes require a valid authenticated ADMIN. Authoring includes:

- GET/POST/PATCH document-types, GET lookups.
- GET/POST templates, GET/PATCH templates/:id.
- POST templates/:id/new-version, clone, validate, preview, submit-review, publish,
  archive; GET export and changes; POST templates/import.
- GET/POST clauses, GET clauses/:id, POST clauses/:id/new-version, and POST
  clause-versions/:id/submit-review.

`/api/legal-review/*` requires an authenticated EXPERT and a VERIFIED Expert profile.
It exposes the pending queue, template/clause detail and preview, and explicit
template/clause-version decision endpoints. Approval/publication also requires
LEGAL_REVIEW_ROLE=EXPERT; unset/other configuration disables them. This setting was
added to the ignored local server/.env with owner authorization, without printing
or committing its other contents.

Legacy routes remain. The public catalog automatically exposes published active
types/templates. User questionnaires receive configured field options/defaults.
Answer saving now rejects duplicate or foreign-template field IDs. Existing
generated downloads continue reading immutable snapshots.

## Frontend changes

ADMIN routes are `/admin/document-types`, `/admin/templates`, `/admin/templates/:id`,
`/admin/clauses` and `/admin/clauses/:id` (including `/new`). The expert queue is
`/legal-review/studio`, with template/clause review detail pages. Studio routes do
not show the marketing hero. Role checks guard the UI and server independently.

The existing custom visual style/components are reused. Fields support text,
textarea, number, amount, date, boolean and select, including help text,
placeholder/default, required/order and editable select options. Clause ordering
uses accessible buttons; jurisdiction uses named checkboxes. Published controls
are read-only. Template differences, source/version provenance, review comments,
reviewer names and legacy approval history are inspectable without SQL access.

## Tests added

Nineteen server test cases/subtests and two client tests were added. Coverage includes
role/origin enforcement, missing/unknown/malformed placeholders, source requirements,
field/select defaults, invalid direct approval/status input, stale revision saves,
review invalidation after editing, unverified/revoked expert rejection, disabled
policy, exact-content approval, dynamic publication, immutability of all template
child material, copy/import/export/comparison, option/translation retention, archive
and type-rename stability, preview/generation equality, clause draft/approval and
unchanged original versions. Existing snapshot/golden regressions still pass.

## Tests executed and results

| Check | Baseline | Final |
| --- | --- | --- |
| Server with RUN_DATABASE_TESTS=true | 65 passing | 84 passing, no skips |
| Client npm test | 39 passing | 41 passing |
| Client npm run build | passing | passing |
| Prisma validate/generate | baseline available | passing |
| Migration deploy/status | Phase 2 current | migration applied; current |
| Targeted lint for new Studio/client code | — | passing |
| Git diff whitespace | clean | clean |

The pg deprecation warning previously observed during Prisma relation queries
remains. Early tests caught an ambiguous SQL trigger variable and legacy seeded
UUID validation; both were corrected and all tests rerun successfully.

## Browser verification

Used the real app in a disposable PostgreSQL schema, served on separate fixture
ports 5177/4181. Separate ADMIN and EXPERT browser sessions used actual login/cookie
authentication. Verified: published template opens read-only; admin creates a new
version, changes metadata, saves, validates and submits; expert queue shows that
submission, expert approves with comments; admin publishes and the editor locks.
The real sample preview rendered the entered client/fee. Clause library/source
screens rendered; no runtime errors or Vite overlay were detected. Desktop output
was inspected, and the 390px layout had no horizontal overflow. A browser wait was
stopped and repeated after forcing immediate scroll; preview then verified.

Browser sessions and fixture services were stopped and the exact disposable schema
removed. No synthetic published legal material was added to the working database.
The standard development servers were not running at the final check; they were
started on ports 5173/4000 after local migration/client generation.

## Security implications

Authoring and legal decisions have separate role/verification checks. Reviewers
cannot edit content through review routes; admins cannot approve merely by being
admins. The author is always taken from the session. Exact hashes/revisions bind
approvals to content; publication rechecks reviewer verification and validation.
All new API writes are audited, including document types. API-client Bearer writes
without Origin are allowed; cookie browser writes require the configured trusted
Origin. An untrusted Origin is rejected even with Bearer. Privileged reads disable
caching, and new authoring APIs never fall back to demo data.

Database owners can bypass guards with direct SQL; publishing policy is enforced
by the application, not claimed as protection against a privileged DB operator.
Existing broader auth/CSRF/logging security work remains the later hardening phase.
No agreement content goes to AI as part of the Studio workflows.

## Backward compatibility

The existing tables/fields and snapshot schema are retained. Golden assembled text
is unchanged. Template titles are pinned so renaming a document category cannot
rewrite an approved template's assembled title. Existing defaultless fields keep
their behavior; defaults/options/textarea/select are additive. Localized labels
and options survive copy/import/export, and existing draft language is respected.
Legacy review records remain visible, but cannot authorize a newly edited revision.

## Assumptions, deviations and known limitations

- The owner selected verified EXPERT approval. No extra supervision, two-reviewer,
  independence or jurisdiction policy was invented. A dual-role verified expert
  may review their own authored draft; add separation policy only if requested.
- Rule configuration/evaluation is Phase 4. Imports/patches with nonempty rules are
  rejected. Existing template logic remains deterministic without new rule effects.
- Creating new legal-source/Act records is not a Studio feature yet. Authors select
  existing database sources. Actual legal corpus additions require reviewed data.
- Cloning a template whose pins reference archived clause versions fails closed;
  create a draft with available approved versions instead of silently changing pins.
- Template edits with existing user drafts are blocked; use a new version. This
  avoids destructive field replacement and preserves draft answers.
- The existing generic document header/signature format and draft custom-text
  override behavior are retained. The broader legal-core/generation gate and rule
  changes are not silently introduced in this phase.
- JSON export is available in the copyable editor panel/API. The UI uses the
  versioned project format (code/version references plus field configuration),
  not imported executable logic. Admin lists are not paginated yet.
- Review receipts/audit metadata are retained; retention/deletion, supervision,
  unsupported legal categories and production disclosures still require product
  decisions. This phase is not a production-readiness or legal-accuracy claim.

## Manual verification steps

1. In server/, run npm run db:generate and npm run db:migrate:deploy (already done
   locally). Configure LEGAL_REVIEW_ROLE=EXPERT and the correct CLIENT_URL; restart.
2. Sign in with an ADMIN account, open `/admin/templates`, and create a DRAFT or a
   new version of the current template. Configure metadata/fields/options/clauses
   and jurisdictions. Save, preview and validate. Missing placeholder fields must
   block submission/publishing.
3. Submit, then sign in separately as a verified EXPERT and open
   `/legal-review/studio`. Inspect source/version information and approve with
   comments. An unverified account must receive 403.
4. Return as ADMIN and publish. Editing requires a new draft version. Confirm the
   public picker/questionnaire reflects the new template without source changes.
5. Change a draft after approval: its review resets and publication must fail until
   the exact new revision is approved. Test copy/export/import/changes panels.
6. Generate/download a user document; archive or rename its document type in an
   isolated test environment and verify saved versions stay identical.
7. Run both test suites/build; DB integration tests create/drop only disposable
   schemas and require the database account to have those permissions.

## Recommended next phase

Phase 4: deterministic TemplateRule engine and admin rule configuration, including
condition validation, exclusion/requirement precedence and generation enforcement.
The AI subsystem refactor follows in the dependency order after deterministic
template controls are complete.
