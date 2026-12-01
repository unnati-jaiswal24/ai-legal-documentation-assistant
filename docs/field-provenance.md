# Durable field confirmation and provenance

Broad step 6 adds server-persisted AI proposals, explicit atomic confirmation and
answer provenance. Pending proposals never become answers by merely arriving,
being read, refreshing a page, or saving unrelated questionnaire fields.

## Storage and consent

Migration `202611170007_field_provenance` adds `source`, nullable `confirmedAt`,
`revision` and nullable `suggestionId` to DraftFieldValue. Sources are USER,
AI_SUGGESTED, USER_CONFIRMED_AI and IMPORT. Existing accepted answers retain their
values with source USER, revision 1 and no invented historical confirmation time.
The UI calls them “Previously saved answer”; their original entry method is unknown.
IMPORT is reserved for trusted import work; there is no new import endpoint.

AiFieldSuggestion stores an immutable typed proposal value, field/draft/run
references, confidence, short user-evidence quote, consent version and the answer
revision observed before inference. Status starts PENDING and can become CONFIRMED,
DISMISSED or SUPERSEDED, with a decision timestamp. One PENDING proposal per field
is enforced. New proposals supersede pending proposals for that field only.
Confirmed/dismissed/superseded material and decisions cannot be edited in place.

Intake proposals must be grounded in the latest user message. Older conversation
provides context but cannot reintroduce an earlier answer. Values matching a trusted
saved answer are omitted using field-aware comparison (including equivalent numeric
formats); intentional case or wording changes still require confirmation. The save
transaction checks current answers again after inference, so a value saved in another
tab does not create a redundant receipt. Owned draft/suggestion reads also hide older
redundant pending proposals while retaining their history. No saved answer is changed
automatically by this filtering.

Intake now requires `consentVersion: "ai-consent:v4"` as well as `consent: true`.
Older consent payloads fail before inference. The browser uses consent storage v4
and explains that proposal values, short supporting quotes and request metadata
are saved with the draft. The exact version is stored on each proposal. This is
product data needed to restore/review proposals, not raw conversation logging.
AiRun.outputJson remains null; conversation history is not saved. Quotes can contain
personal names even when identifier screening passes; they have the same owned-
draft access protections as answers. Retention duration remains a product decision;
deleting the draft removes proposals/answers and retains existing metadata behavior.

## APIs and transactions

| Endpoint | Behavior |
| --- | --- |
| GET /api/drafts/:id | Owned detail includes answer provenance/revision and pending fieldSuggestions |
| GET /api/drafts/:id/field-suggestions | Owned pending proposals, including derived isStale |
| POST /api/drafts/:id/field-suggestions/:suggestionId/confirm | Body: expectedRevision only; atomically saves the exact proposal as USER_CONFIRMED_AI |
| POST /api/drafts/:id/field-suggestions/:suggestionId/dismiss | Empty body; records dismissal without changing an answer |
| PUT /api/drafts/:id/values | Manual fieldId/value pairs, optional expectedRevision; server authors provenance |

All proposal decisions/answer writes lock the owned draft and use a Serializable
transaction with bounded serialization retries. Required audit failure rolls back
the proposal decision, answer, revision and draft timestamp together. Foreign
owners/IDs return 404, malformed input/provenance injection 400, stale decisions/
answers 409. Browser-authored source, confirmedAt, suggestionId, decision status or
replacement confirmation value are rejected. No new endpoint uses mock fallback.

Confirmation checks the pending proposal's exact draft/field, field type and base
answer revision. It saves the immutable proposal value, source USER_CONFIRMED_AI,
server confirmation time and proposal ID. A matching repeated confirmation returns
the original receipt without another write/audit. A decided proposal cannot be
reapplied after a manual change. Repeated dismissal is also idempotent.

A manual change saves source USER, clears the applied proposal reference, and
increments revision. Saving an exactly unchanged accepted value preserves its
existing source/receipt/time/revision. New manual writes receive a server timestamp.
Optional expectedRevision preserves older manual API clients; the current UI always
sends it, so stale multi-field saves roll back as a whole. Legacy clients omitting
it retain explicit manual last-write behavior; this is not proof of human presence.

The proposal revision is captured before inference. If an answer changes while
inference runs, the returned saved proposal is stale and cannot overwrite it.
Priority, model confidence and later AI messages confer no confirmation authority.

Database guards validate proposal ownership/run/assignment, protect receipt material,
constrain source/time/reference combinations and require an exact confirmation
receipt for USER_CONFIRMED_AI. They also increment revisions on material updates,
including direct DB edits. A deferred reference preserves normal cascading draft
and user deletion. Guards do not attest against privileged database operators.

## Rules, validation and snapshots

The current flow stores proposals separately and never writes AI_SUGGESTED answers.
That source is supported defensively for future/legacy ingestion: it is excluded
from rule inputs/interpolation, cannot silently fall back to a template default,
and blocks generation. USER_CONFIRMED_AI is trusted only with the exact matching
confirmed proposal, timestamp, value, field/draft and revision. Unknown/forged
provenance fails closed as well.

Pending proposals do not replace valid saved answers. If a required answer is
missing and a pending proposal exists, validation tells the user to confirm it or
enter an answer manually. A valid reviewed template default remains valid. Rules
and required-field checks never treat a pending proposal as an accepted value.

New snapshot schemaVersion 1 documents add optional fieldProvenance by field key:
source, confirmedAt, suggestionId and aiRunId. Defaults use TEMPLATE_DEFAULT. Old
snapshot JSON/hashes remain untouched and valid. Historical exports do not query
live proposals or reevaluate source/confirmation state.

## UI behavior

The questionnaire restores pending proposals from the server. “Confirm and save
value” saves only that field; other local edits remain unsaved. Dismiss persists
without altering the answer. Stale proposals show an explanation and disabled
confirmation. Accepted AI answers show “AI value confirmed,” with confirmation time
available; manual changes show an unsaved edit, then manual provenance after save.
The Review screen also shows answer provenance. Development mock proposals have no
server receipt and cannot be saved as AI-confirmed data; enter them manually.

Draft-specific component state prevents proposal/conversation state from leaking
between opened drafts. Normal saves send the latest known answer revision, preserve
edits made while saving, and keep canonical confirmation metadata. Saved local edits
are cleared when applied, so a refresh cannot resurrect an older value over a
confirmed answer. Save progress allows incomplete drafts; Continue and server
validation/generation enforce required fields and types.

## Verification limits

The automated suites and real-browser flow use disposable PostgreSQL schemas and a
deterministic local HTTP model. They establish persistence, ownership, transaction,
revision and UI behavior, not live model quality. No new legal wording, model,
provider behavior, RAG pipeline or legal approval policy is introduced.
