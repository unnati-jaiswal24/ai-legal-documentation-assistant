# Admin document and review operations

The admin pages answer operational questions: who owns this agreement, which expert is responsible, which version is being reviewed, and who needs to act next. They do not duplicate the client editor or expert review workspace.

## Document Management

One searchable registry covers drafting, generated, pending review, under review, changes requested, reviewed, finalized and archived documents. Each row identifies the owner and current expert, saved version count, latest version, workflow state, attention flags, next responsible party and last update.

Opening a document shows its version metadata, review rounds, expert connection history and recorded activity. Links connect the document to its review queue, active review and relevant accounts in User Management. The admin does not need access to the owner's editor to understand the workflow.

## Review Management

Each row represents a review round of a specific saved version. Queues distinguish unassigned requests, invitations awaiting an expert response, accepted work, completed rounds, and declined/cancelled/interrupted rounds. Document-specific links retain the document filter. Search matches agreement references, clients, experts and next actions.

A review detail shows its participants, version, round, requested/due/completion timestamps, outcome, activity counts, other rounds and recorded history. A completed round requesting changes remains completed: its document identifies the client as responsible for revising and resubmitting.

## Attention rules

- An active request is overdue only when its actual requested completion date has passed. No deadline is invented from its age. Completed/closed rounds do not remain overdue.
- Missing assignment, unavailable or removed experts, paused collaboration, ended connections, replacement needs, and review workflow states without an active linked request are distinguishable.
- Turning off availability for new clients does not invalidate an expert's existing assignments.
- Legacy requests without immutable saved content are identified rather than treated as modern version-bound reviews.
- Finalized and archived documents do not receive replacement prompts solely because an earlier connection ended.
- Attention flags are operational signals; the next-action text identifies the participant responsible for continuing the existing workflow.

## Data and authority

`GET /api/admin/operations`, `/api/admin/operations/documents/:id` and `/api/admin/operations/reviews/:id` require ADMIN. They use explicit metadata projections and consistent read transactions, with private/no-store responses. History includes up to 100 recent audit events for the relevant document, versions, review rounds and expert connections.

These endpoints never return agreement content, form answers, private request descriptions, chat messages, review summaries, annotation text, AI contents or handover notes. Removed accounts have no email in these responses. Existing client/expert access rules remain unchanged.

The pages do not silently reassign experts, cancel requests, edit agreements or submit legal outcomes. Any future administrative intervention needs its own explicit policy, confirmation, audit and participant notifications; oversight links are not presented as intervention controls.

## Verification

Disposable-schema integration tests cover permissions, input errors, references and ownership, version/history linkage, deadlines, pauses, expert availability, replacement states, legacy/deleted records, private-text exclusion and read immutability. A real browser journey checks document/review/account navigation, pending-to-active-to-completed queue changes, refresh, responsive dialogs and light/dark presentation. Tests do not seed or reset the working local database.
