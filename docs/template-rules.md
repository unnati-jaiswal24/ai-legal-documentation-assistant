# Deterministic template rules

Rules belong to an immutable template version. ADMIN authors them in the Studio;
verified EXPERT approval covers the exact rule content alongside fields and clause
pins. Editing a rule clears the template's review state. Published rules are
protected against insertion, update, deletion and movement by PostgreSQL guards.
Existing templates start with no rules. No seeded legal rule or legal wording is
changed by this migration.

## Configuration

The Studio accepts up to 100 rules per template. Each has a unique `name`, `effect`,
`conditionJson`, nullable `targetClauseId`, user-facing `message`, integer `priority`
(0–10000) and `enabled`. Clause effects must target a TemplateClause belonging to
that template. WARNING has no target. An EXCLUDE_CLAUSE rule cannot target a
mandatory clause, even if disabled. Disabled rules still need valid configuration.

```json
{
  "name": "Confidential information",
  "effect": "REQUIRE_CLAUSE",
  "conditionJson": {
    "field": "handles_confidential_information",
    "operator": "eq",
    "value": true
  },
  "targetClauseId": 5,
  "message": "Include the reviewed confidentiality clause for this project.",
  "priority": 10,
  "enabled": true
}
```

This is an illustrative configuration, not a seeded or legally approved policy.
The referenced field and optional clause must exist in the template.

## Conditions

Supported leaf operators: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `present`,
`not_present`, `contains`. References use field keys, never arbitrary expressions.
Unknown fields/operators/properties and incompatible values are rejected. Numeric
comparison values must be JSON numbers, boolean values JSON booleans, dates real
YYYY-MM-DD strings, and select values configured options. Ordered comparisons
require numeric/date fields; contains requires text/textarea. Text is case-sensitive.
`in` takes 1–100 typed values. Presence operators have no value.

Groups support `{ "all": [...] }`, `{ "any": [...] }`, and `{ "not": {...} }`.
Groups cannot mix keys. Evaluation is bounded to 100 nodes and 6 levels, with
1–50 children per all/any group. The UI exposes simple typed conditions and an
advanced JSON editor for groups. Apply condition JSON before saving a draft.
Malformed conditions cannot be saved/submitted/published or evaluated at runtime.

Saved answer strings are converted according to their declared field types.
Configured defaults apply only where an answer has not been saved. False and zero
are present answers. Whitespace/empty/null/missing values are absent. Missing or
unparseable answers do not satisfy comparisons, including neq; not negates that
result, so authors should explicitly use presence checks where necessary. Required
field/type validation is independent of the condition result.

## Precedence and selection

EXCLUDE_CLAUSE > REQUIRE_CLAUSE > RECOMMEND_CLAUSE. Priority orders explanations
(descending, then name) and never changes effect precedence. Mandatory clauses
remain mandatory. A winning exclusion suppresses a simultaneous requirement.
Matched WARNING messages are advisory. Every matching rule remains in the decision
receipt so conflicting matches can be inspected.

Recommendations never select clauses automatically. A user explicitly selects an
optional clause, including one conditionally required by a rule. Validation blocks
missing required selections, selected excluded clauses, explicit removal of
mandatory clauses, missing/invalid required fields, and unresolved/malformed
placeholders in selected legal text. Excluded clauses are never assembled, even
when a stale selection remains saved. The user can deselect that stale selection.
Unselected optional-clause placeholders do not block generation.

No LLM is invoked. Future AI recommendations must pass through these decisions and
must never override exclusion, remove required clauses or alter mandatory clauses.

## APIs, export and snapshots

The existing template PATCH/import/export/new-version/clone/validate/preview paths
include rules. Configuration and hashes omit generated rule IDs. JSON schemaVersion
1 exports targets as `targetClauseCode` and resolves them back to this template's
assignments on import; numeric IDs are not portable export references. Old exports
with empty or absent rules remain supported. Import always creates a DRAFT.

Owned `GET /api/drafts/:id` adds template clause choices and `ruleEvaluation`.
Validation returns the same evaluation and structured clause/placeholder errors.
Clause saving rejects foreign IDs, duplicates and mandatory removal. Existing
custom overrides are retained; they also undergo placeholder validation.

Generation loads one complete draft, evaluates/assembles once and validates that
same data inside the Serializable transaction that writes its snapshot/audit.
Failures return 422 `draft_validation_failed` with validation in `details`; no
version, file row, audit or generated status is committed. Runtime invalid rule
configuration fails closed. Validation/preview/generation client calls propagate
server/network failures without fabricated mock success.

New schemaVersion 1 snapshots add optional `ruleEvaluation` containing matched
rules and final clause decisions. Old snapshot JSON/hashes remain untouched and
valid. Historical reads/PDFs use saved content, never current rule evaluation.
