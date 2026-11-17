# Template authoring

## Current mechanism

Templates and clauses are database records populated by `server/prisma/seed.js`
and `server/src/scripts/setupDb.js`. There is no Admin Template Studio yet.
The current admin dashboard is not a legal-content authoring/approval tool.

A DocumentType identifies an agreement kind. A Template identifies its version
and status, with TemplateState jurisdiction links. TemplateField defines a
machine field key, type, required flag and order; FieldLabel supplies localized
label/help text. TemplateClause selects a reusable Clause, ordering and optional
flag. ClauseText supplies localized title/legalText/plainText. ClauseSource links
the clause to ActSection and Act.

The engine interpolates `{{field_key}}` from draft answers. Missing answers become
visible `[FIELD NAME]` markers. Optional clauses require an affirmative draft
selection. DraftClause.customText is an existing override that Phase 0/1 preserves.
No dependency/exclusion rule engine exists. There is no clause-level versioning.

## Authoring constraints for later phases

Approved legal language must never be rewritten by AI. Approved templates and
clause versions will need immutable versioned authoring before UI editing is
introduced. Human legal approval policy must be configured with the owner and
appropriate counsel; ADMIN alone is not legal qualification.

Template previews must reuse the same deterministic assembly path. New template
types should be metadata-driven rather than template-name branches. Do not add an
admin editing API before immutable document snapshots are established.

Current seeds are development/bootstrap tools, not a safe production publishing
workflow. Do not rerun seeds to mutate legal material used by production drafts.
