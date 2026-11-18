# Step 10 — Advisory pre-review of saved versions

Implemented roadmap sections 37–39. AI observations belong to an owned immutable
document version, identified by its version number and content hash. They do not
approve legal wording, change deterministic validation, or complete human review.

## API and consistency checks

`POST /api/ai/drafts/:id/pre-review` accepts only a positive `versionNo` and explicit
`consent: true`. Authentication, ownership, no-store responses, existing report
rate limits, cancellation and the bounded audited local-model gateway apply.
Browser-supplied content, anchors, prompts and hashes are rejected. Legacy versions
without snapshots and snapshots failing integrity checks cannot be reviewed.

Before inference, the service checks saved answers and choices against the pinned
immutable template, deterministic validation/rules and exact assembled text. It
also checks duplicate clause IDs, date validity, frozen AI confirmation receipts,
available jurisdiction scope and an explicit jurisdiction code when present. A
deposit exceeding the fee or multiple recognized currency codes requires manual
consistency review. A failed check returns 422 with details and performs no inference.
Later live draft edits are deliberately excluded from this historical review.

These checks do not establish comprehensive consistency of arbitrary prose, party
names or numeric relationships. They do not infer a confirmed jurisdiction from
the template's supported-state list. Existing human review remains available.

## Model and display boundaries

The model receives minimized saved fields, redacted interpolated clauses, frozen
source context and server-selected citation IDs. Exact saved party names and common
identifier patterns are masked; remaining detected identifiers block the request.
Redaction is heuristic and not exhaustive. The UI requires separate consent for
this saved-version context. Oversized input fails closed without silent truncation.

Structured findings contain a category, NOTE/WARNING severity, saved clause IDs,
optional saved field keys, observation, review question and citations. Unknown or
duplicate anchors, invented citations, cross-clause citations and selected definitive
legal judgments/URLs/statutory-reference patterns reject the complete response.
Membership and pattern checks do not prove semantic correctness or completeness.
Only cited server sources are returned. No model-authored final wording is saved.

The Documents page exposes pre-review after View saved version. It verifies the
returned version number/hash, escapes text and shows expandable cited sources.
Results reset with the selected version. An empty findings list explicitly does
not establish legal validity or completeness. Findings are ephemeral; they never
update answers, clauses, snapshots, document status or review requests.

## Storage and deployment

Migration `202611180009_pre_review_version` adds nullable `document_version_id` and
`document_content_hash` to AiRun and an index. Audits record exact version identity,
model/prompt/schema metadata and allowed source IDs without raw prompts or outputs.
Deleting a version sets the audit foreign key to null; the hash remains metadata,
not a retained document. Existing rows remain null; snapshots are never rewritten.

Run `npm run db:generate` and `npm run db:migrate:deploy` from server before deploying
the backend. The migration is applied locally; all 10 migrations are up to date.

## Verification

All 133 server tests pass with database integration enabled, including real HTTP
model transport and PostgreSQL audit linkage. Tests cover immutable version reads,
later live-answer independence, ownership, injected content, integrity failures,
redaction, deterministic blocking, invalid findings and empty results. All 54 client
tests and the production build pass. Client tests cover consent gating, version
identity, escaped finding/source rendering and the empty-result disclosure.

No live-model quality claim is made. The earlier disposable full-stack browser run
reached consent/request, but its final result was not verified before interruption.
A fresh browser check used the actual React component with an explicit synthetic
fetch fixture. It verified the initially disabled request, consent, exact version
request body, version disclosure, finding/question and cited-source display. The
screenshot `/tmp/prereview-ui.png` was visually inspected; runtime errors were empty.
This was component UI verification, not a second end-to-end database/model run.
The temporary browser and server were stopped. No synthetic records were created.

Next: version-bound human review annotations and the unified review lifecycle.
