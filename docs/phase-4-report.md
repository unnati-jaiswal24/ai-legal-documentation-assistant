# Phase 4 delivery — Deterministic template rules

## Summary and scope

Completed the deterministic rule engine, Studio editor, user clause choices and
transactional generation gate deferred in the Phase 3 report. This delivers roadmap
sections 13–14 before moving to its bounded AI subsystem. The original roadmap
calls that AI refactor “Phase 4”; this report numbers the additional rules delivery
separately. No model/RAG/prompt behavior was changed. No synthetic legal policy was
added to the working database.

## Files changed

- `server/prisma/schema.prisma` and migration `202611170005_template_rules`: rules,
  assignment-bound target references, configuration constraints and published guards.
- `server/src/services/templateRuleEngine.js`: bounded strict condition schemas,
  typed evaluation, validation, defaults and deterministic precedence/receipts.
- `server/src/services/studio/schemas.js`, `studio/studioService.js`: rule authoring,
  approval hashing, copying, stable-code export/import and reference validation.
- `server/src/services/templateValidationService.js`: rule validation and corrected
  mandatory-clause selection in synthetic previews.
- `server/src/services/templateEngine.js`, `validationService.js`,
  `documentExportService.js`: shared complete draft loading; rule-aware assembly;
  fields/selection/placeholder enforcement inside the snapshot transaction.
- `server/src/services/agreementSnapshot.js`: optional saved decision provenance.
- `server/src/routes/draftRoutes.js`: owned rule/choice metadata, distinct valid
  assignment checks, mandatory removal rejection and structured generation errors.
- `client/src/components/TemplateRuleEditor.jsx`, `pages/admin/Studio.jsx`,
  `api/studio.js`: simple typed editor, grouped-condition JSON editor, read-only
  published/reviewer controls, rule preview explanations and configuration mapping.
- `client/src/components/ClauseChoices.jsx`, `pages/Review.jsx`, `api/drafts.js`:
  explicit choices, required/excluded/recommended guidance, saved-choice gating,
  defaults in answer review, and uppercase server validation-status handling.
- `client/src/api/client.js`: validation/clause-preview/generation propagate failures
  instead of fabricating mock success on unavailable/unauthenticated responses.
- `server/src/services/templateRuleEngine.test.js`, `studio.integration.test.js`,
  `client/src/__tests__/studio.test.js`: condition, precedence, generation, workflow,
  reference integrity, UI and API failure regressions.
- Snapshot/clause migration integration tests apply the additional migration and
  verify truly old snapshots without rule/version provenance still retain hashes.
  `fixtures/agreementFixture.js` now defines the fields its answers reference.
- README, architecture, authoring/lifecycle docs, `template-rules.md` and this report.

## Migration

The additive migration creates template_rules with an integer identity, template,
name, effect, condition JSON, nullable target assignment, explanation, priority and
enabled flag. Composite foreign keys prevent targets from another template.
Effects, target nullability, JSON object shape, priority and unique names have DB
constraints. A parent-locking trigger blocks changes to published/archived rules
and moving rules between templates. Application validation checks condition types,
field references and mandatory exclusion; the DB owner remains privileged.

Existing template/snapshot/clause content is untouched. Existing templates have no
rules. Prisma generate/validate, local migrate deploy and migrate status passed;
all six migrations are current. Deploy generate/migrations before the updated API.
No reseed or data reconstruction is needed. Retain this additive table on rollback;
prefer a forward fix because an old API would ignore rule enforcement.

## APIs and frontend

Existing admin template configuration APIs now accept `rules`. They participate
in the exact-content approval hash and edits reset review. Clone/new-version copy
rules. SchemaVersion 1 export uses stable targetClauseCode; import resolves only
assignments in that template and creates DRAFT. Empty/absent legacy rule arrays
remain valid. Nonempty malformed/incompatible rules return 400; deterministic
publication validation also refuses invalid configuration.

Owned draft detail adds template clause metadata and ruleEvaluation. Validation
adds structured rule/placeholder errors and the same receipt. Clause saving rejects
duplicate/foreign IDs and mandatory removal. Generation returns 422
`draft_validation_failed` with validation details, rolling back status/version/file/
audit writes. Historical content/export APIs are unchanged and never reevaluate
rules. No new public model endpoint was added.

The Studio editor supports all four effects and ten leaf operators, enabled flag,
priority, typed values/options, target clauses, explanations and grouped JSON.
User Review shows mandatory, required, excluded and recommended decisions. Users
must explicitly select optional clauses; unsaved changes disable validation and
continuation until saved. Saved custom text overrides are retained and validated.

## Verification

| Check | Baseline | Final |
| --- | --- | --- |
| Server RUN_DATABASE_TESTS=true npm test | 84 passing | 90 passing, no skips |
| Client npm test | 41 passing | 43 passing |
| Client production build | passing | passing |
| Prisma validate/generate | available | passing |
| Local migration deploy/status | current through 004 | 005 applied; current |
| Targeted client lint; git diff whitespace | clean | passing |

New coverage exercises every operator, typed booleans/numbers/dates/options,
missing/false/default answers, all/any/not groups, depth/node bounds, invalid
references/types, mandatory preservation, effect precedence independent of priority,
disabled rules, advisory warnings, explicit recommendations, selected-only
placeholder blocking, required/excluded selection failures, rollback, saved receipt
hashing, historical independence, review invalidation, portable import/export,
cloning, DB FK/mutation/movement guards, owned metadata, mandatory/foreign/duplicate
choice rejection, preview/generation equality and client failure propagation.

The unchanged golden legal text regression passes. Tests exposed mandatory clauses
being marked false in synthetic previews; the projection now marks them included.
The existing pg concurrent-query deprecation warning remains nonfailing.

## Browser verification

Used the actual frontend/API with a disposable seeded PostgreSQL schema and real
ADMIN, verified EXPERT and CLIENT authentication. Admin created a new template
version and used the UI to author/save a numeric REQUIRE_CLAUSE rule. The expert
screen displayed that rule read-only and recorded approval/comments. The approved
fixture was published and an owned user draft prepared with matching answers.

With the required clause unselected, validation displayed the error and blocked
continuation. Selecting it disabled validation until choices were saved; saving
persisted the selection, and validation then passed and enabled continuation.
Desktop and 390px mobile output were visually inspected; mobile had no horizontal
overflow. Browser errors were empty. One expert click initially did not persist
because of scroll positioning; it was repeated and persisted history verified.
Screenshots are local QA artifacts in /tmp. Browser/fixture services were stopped
and its exact isolated schema dropped. Synthetic published material never entered
the working public database. Standard development services were left running.

## Security and compatibility

Rules are declarative bounded JSON, not executable expressions. Unknown operators,
properties, fields, targets and type-incompatible comparisons fail closed. EXCLUDE
wins over REQUIRE, which wins over recommendation. Mandatory clauses cannot be
excluded. Priority orders messages only. No AI can enter or override this path.
Existing verified-EXPERT review policy and all authoring/ownership guards remain.

Validation and generation run against the same loaded data in a Serializable
transaction, so a direct generation call cannot bypass checks. Excluded material
is suppressed even for stale selections; that selection also blocks generation.
Required optional selections are never silently added. Missing/invalid answers
and unresolved placeholders block snapshot creation, including custom overrides.

Snapshot schemaVersion 1 adds optional ruleEvaluation only for new snapshots. Old
JSON/hashes remain intact and valid. Required-field validation now enforced by
generation can intentionally reject incomplete legacy drafts previously generated
without validation. Users must complete/repair those drafts before creating a new
version. Previously saved versions remain downloadable without these new checks.

## Limitations and decisions

- See template-rules.md for exact missing-value, grouping and precedence semantics.
  Negating a false comparison can match absent input; use explicit presence groups.
- Rules do not change field-requiredness or legal wording. They affect assigned
  optional clauses or produce warnings. A winning exclusion suppresses a simultaneous
  requirement; all matched reasons remain inspectable.
- The JSON editor requires Apply condition JSON before Save. There is no visual
  nested-group builder, rule simulation matrix or contradiction-analysis UI yet.
- Existing custom legal text overrides, generic header/signature format and DOCX
  text fallback remain. They are not represented as newly approved clause versions.
- Draft status lifecycle/review workflow and unrelated legacy mock adapters remain
  later work. Validation itself returns a status; it does not persist VALIDATED.
- This phase adds infrastructure, not a legal-accuracy/production-readiness claim.
  Real rules must be authored and reviewed through the approved expert policy.

## Manual checks and next delivery

Create a template version in /admin/templates; add an optional clause and a typed
rule using an existing field. Save, preview with both matching/nonmatching answers,
and validate. Unknown field/foreign target/mandatory exclusion must fail. Submit,
approve as a verified EXPERT, publish as ADMIN. Review an owned user draft and test
missing required, selected excluded and unselected recommended cases. Direct
POST generate must reject invalid drafts with 422 and no new document version.
Export/import and verify targets resolve by stable code into a DRAFT. Historical
versions must retain text/hash after later template versions or changed answers.

Next: bounded AI subsystem refactor (the original roadmap's section 19 / Phase 4),
followed by legal retrieval. Preserve deterministic rules as the authority for any
later AI recommendation feature.
