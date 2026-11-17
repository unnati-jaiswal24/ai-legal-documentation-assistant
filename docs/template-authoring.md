# Template authoring

## Current mechanism

Templates and clauses are database records populated by `server/prisma/seed.js`
and `server/src/scripts/setupDb.js` (now additive migration deployment plus seed).
The historical `saraldocs_4nf_schema.sql` is an obsolete destructive dump and is
not run by setup. There is no Admin Template Studio yet.
The current admin dashboard is not a legal-content authoring/approval tool.

A DocumentType identifies an agreement kind. A Template identifies its version
and status, with TemplateState jurisdiction links. TemplateField defines a
machine field key, type, required flag and order; FieldLabel supplies localized
label/help text. TemplateClause selects a reusable Clause, ordering and optional
flag. Clause is the stable identity/code; ClauseVersion carries version number,
status, author/reviewer provenance and change summary. ClauseVersionText supplies
localized title/legalText/plainText. ClauseVersionSource links to ActSection and
also freezes its act/section/excerpt metadata and optional source note.
Legacy ClauseText/ClauseSource remain in place for compatibility/history, but
assembly and catalog reads do not use them.

The engine interpolates `{{field_key}}` from draft answers. Missing answers become
visible `[FIELD NAME]` markers. Optional clauses require an affirmative draft
selection. DraftClause.customText is an existing override that Phase 0/1 preserves.
No dependency/exclusion rule engine exists.

## Phase 2 version lifecycle

`TemplateClause.clauseVersionId` pins one version of the same logical clause.
The composite foreign key prevents cross-clause pins. The column remains nullable
for an additive schema transition, but application reads and new assignments
require a valid pin. Missing/draft/mismatched pins fail closed.

The transactional migration imports version 1, every language and every source
without altering the legacy tables. Approval is inherited only when the clause
was already used by an APPROVED template. Other material stays DRAFT. Unknown
historical author/reviewer/date remains null; the import summary records the
origin instead of fabricating a new legal approval.

Approved version rows, localized text and sources cannot be updated/deleted.
Archiving retains frozen content for previously pinned templates but prevents
new assignments. Published template assignments cannot be edited or moved;
use a new DRAFT template version. New assignments require APPROVED versions.

`createClauseDraftVersion(input, {db})` is an internal authoring primitive for
Phase 3. It requires an existing ADMIN actor, explicit source version and change
summary. It copies the original languages/frozen sources unless replacements are
provided, allocates the next version under a Serializable transaction, records an
audit event, and always creates DRAFT. Source IDs/languages are checked against
the database, and new source snapshots are built server-side. It exposes no
approval or publication operation. Future HTTP handlers must derive the actor
from the authenticated session, not accept it from a browser payload.

Copying an approved clause into a draft does not change the original version or
any template pin. An eventual legal-review workflow must explicitly approve the
revision before an author can select it for a new template. The existing ADMIN
authoring check does not confer legal qualification.

## Authoring constraints for later phases

Approved legal language must never be rewritten by AI. Full template metadata,
field editing and publishing/versioning remain Phase 3 work. Human legal approval
policy must be configured with the owner and
appropriate counsel; ADMIN alone is not legal qualification.

Template previews must reuse the same deterministic assembly path. New template
types should be metadata-driven rather than template-name branches. Do not add an
admin editing API before immutable document snapshots are established.

Current seeds are development/bootstrap fixtures, not a production publishing
workflow. `npm run db:setup` now deploys migrations and runs the existing seed,
which skips an already populated catalog. It preserves document history rather
than dropping tables. Do not use development seed fixtures as production legal
approval, and do not execute the historical raw SQL dump against existing data.
