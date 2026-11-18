# Document lifecycle

## Baseline (Phase 0)

1. An authenticated owner creates an IN_PROGRESS draft from an APPROVED template.
2. Questionnaire values and optional clause selections are saved separately.
3. `validateDraft()` returns deterministic errors/warnings and a suggested status;
   it does not persist the status. The existing generate route does not itself
   invoke validation.
4. `assembleAgreement()` loads live clauses/answers, interpolates placeholders,
   and builds clause objects plus full text including signature names/dates.
5. Generation creates version/file metadata and sets the draft to GENERATED.
6. Downloads currently reassemble live content; historical text is not preserved.
7. A separate review request can be pending/accepted/completed/rejected without
   updating the draft status. Signing/finalization is not implemented.

## Phase 1 implementation and compatibility decision

Generation assembles once and stores complete JSON/text, SHA-256 hash,
template/version identity, generation time and generating user in DocumentVersion.
Version downloads and the new version-content API read only that snapshot.
The live draft preview remains an editable preview, not a historical version.

Legacy versions have no historical content. The additive migration leaves
their snapshot columns null. They return an explicit snapshot-unavailable
response; rendering current content as an old version would falsify history.
Users can explicitly generate a new snapshot-backed version. A reconstructed
legacy snapshot cannot truthfully be labeled the original historical content.

The immutability promise covers legal content, fields, metadata and citations.
PDF byte-for-byte stability across future PDFKit/font upgrades is a different
requirement and would require retained PDF bytes or a pinned rendering environment.
Existing draft deletion/cascading deletion remains unchanged; retention policy is
outside Phase 1.

## Storage, hashing, and concurrency

Snapshot schema version 1 contains template identity/title, language, saved field
values, clause choices/overrides, interpolated clauses, all linked legal source
IDs and source metadata/excerpts, complete text and generation time. The existing
TemplateClause composite key is captured as `{templateId, clauseId}`.

SHA-256 covers the complete recursively key-sorted JSON snapshot, including its
complete text and timestamp. JSONB object-key reordering does not change the hash;
array order does. New generations have new timestamps and normally new hashes.
Historical reads validate the JSON shape, hash, text copy and row identity/time.

Generation performs a draft write, assembly, version-number allocation, snapshot,
file metadata and audit insert inside one Serializable transaction. A maximum of
three attempts handles serialization conflicts. Errors roll back the complete
operation. A PostgreSQL trigger blocks updates to snapshot-backed version rows;
an all-or-none constraint permits untouched legacy rows while rejecting partial
snapshots. A SHA-256 digest is an integrity check, not a digital signature or a
defense against a database administrator who can replace triggers/data.

## API and browser behavior

Existing generation/list/download URLs and response keys are retained.
Generation additionally returns `contentHash`. Version listing adds `contentHash`,
`snapshotAvailable`, and `contentUrl` without returning the full snapshot payload.
Both listing and reads require ownership, returning 404 for another user's data.

`GET /api/drafts/:id/documents/:versionNo` returns the exact stored version's
`contentText`, `contentJson`, hash and metadata. The versions page exposes
**View saved version** and renders text safely with React. Historical fetches have
no mock/live-draft fallback. The existing draft-clause preview remains live.

PDF, existing DOCX text fallback, and TXT downloads all load the requested
snapshot. Missing versions return 404, invalid version numbers/formats 400,
missing legacy snapshots 409 (`snapshot_unavailable`), and failed integrity
checks 409 (`snapshot_integrity_error`). Responses use `Cache-Control: private,
no-store`. PDF generation is a pure renderer with fixed generation-date metadata,
and signature names/dates come from saved fields.

## Deployment

From `server/`, run `npm run db:generate` and `npm run db:migrate:deploy` before
running the updated backend. The new migration is
`202611170001_document_snapshots`; no seeds or legacy text reconstruction are
required. It was applied to the local development database during Phase 1.

Do not roll back by dropping snapshot columns: doing so would destroy retained
historical content. The older backend is not a safe operational rollback because
it ignores snapshots. Prefer a forward fix, or disable generation/download while
recovering a compatible backend. Back up PostgreSQL snapshots with other private
document data. Retention and restore policy still need product decisions/testing.

## Phase 2 clause provenance

New assembly and catalog reads load each TemplateClause's pinned ClauseVersion,
its localized text and frozen sources. Legacy text/source edits cannot affect
that pinned material. New document snapshots record `clauseVersionId` and
`clauseVersionNo` alongside the existing composite template-clause identity.
Optional clause selection, interpolation, custom overrides, and validation rules
are unchanged.

These provenance fields are additive/optional in snapshot schema version 1.
Phase 1 snapshots retain their exact original shape and hash; the migrations do
not infer historical pins or rewrite document versions. Archived clause versions
remain available for templates that already pinned them. New assignments require
an APPROVED version. Full template authoring and legal-review policy remain later
work; see [template authoring](template-authoring.md).

## Phase 3 template lifecycle

Template status remains DRAFT → APPROVED → ARCHIVED. A separate reviewStatus is
NOT_SUBMITTED → PENDING → APPROVED / CHANGES_REQUESTED. Saving increments revision
and resets the review status/hash; the legal decision only applies to its exact
content hash. Verified EXPERT accounts approve; ADMIN publishes after deterministic
validation and a fresh verification check. These authoring transitions are
separate from the existing user-document review workflow.

Published template titles are pinned on Template rather than read live from a
renamed DocumentType. Existing titles are backfilled by the additive migration.
Field labels/options/defaults are driven by template metadata, and the same pure
assembly function powers the admin sample preview and persisted agreement generation.
New select/boolean value checks remain deterministic; existing business warnings
and the golden agreement text are preserved. No AI call enters this path.

## Phase 4 generation gate

Generation now loads one complete saved draft, evaluates rules and assembles once,
then validates that same data inside the version-writing Serializable transaction.
Missing required answers/clauses, selected exclusions, removed mandatory clauses
and unresolved selected-text placeholders return 422 with structured details and
roll back all writes. Optional recommendations require explicit user selection.
The Review screen saves choices before validation and exposes explanations.

New snapshots add optional matched-rule/decision provenance to schemaVersion 1.
Old snapshots retain their exact JSON/hash and historical exports do not run the
rule engine. See [template rules](template-rules.md) for precedence and deployment.

## Step 5 AI boundary

Intake AI returns typed fieldSuggestions and never writes draft answers or status.
The questionnaire requires explicit confirmation to copy a proposal into an edit,
then a separate normal save. Explanation requests load only an owned draft's pinned
reviewed clause text and frozen sources, not interpolated/custom content. AiRun
records metadata without raw prompts/outputs. No AI response can approve a template,
change a rule result or bypass the transactional generation gate. Persistent field
provenance is the next delivery; see [AI subsystem](ai-subsystem.md).

## Step 6 durable answer confirmation

Pending AI suggestions are separate owned records and never overwrite accepted
answers. Confirmation atomically saves the exact value as USER_CONFIRMED_AI with a
server timestamp/receipt and required audit. Manual edits become USER; unchanged
saves preserve provenance. Revisions prevent stale confirmation or multi-field save
from overwriting a changed answer. Generation excludes unconfirmed values and
requires valid AI receipts; snapshots add optional frozen fieldProvenance. Old
snapshots remain independent. See [field provenance](field-provenance.md).

## Step 10 advisory pre-review

An owner can request advisory AI observations for an explicitly selected saved
version. Integrity verification and deterministic consistency checks precede local
inference; later live edits are excluded. Findings reference that version's hash,
clause IDs and frozen source context. They are ephemeral and do not approve the
agreement, alter the snapshot/status, or complete a human review request. The audit
stores version identity without raw model output. See [step 10 report](phase-10-report.md).

## Step 11 human review

Reviews now pin an exact version/hash; active reviews lock editing and generation.
Verified assigned students annotate saved clauses and respond to stored AI findings.
Completion atomically records an educational summary and REVIEWED/CHANGES_REQUESTED
outcome. The owner can finalize only the latest reviewed version; this is not legal
approval or signing. Legacy requests have no inferred snapshot. See
[step 11 report](phase-11-report.md) for access, persistence and deletion implications.
