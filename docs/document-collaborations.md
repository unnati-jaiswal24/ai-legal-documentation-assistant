# Document–expert collaboration

Each document has at most one current expert connection. The first assigned saved-version review invites that expert. An unassigned review can instead be claimed by an eligible available expert. Acceptance activates the connection and its chat. Each later review is a separate numbered round bound to an immutable saved version, and defaults to the document’s current expert. Clients cannot silently choose a different reviewer on resubmission.

## Client flow

1. Generate a saved version, choose an expert, and request review after the existing sharing checklist.
2. When the expert accepts the review or connection, open **Consultations**. One conversation covers all review rounds for this document and expert. Messages can reference a specific round/version. Messages do not change or resubmit the document.
3. Read formal clause comments and the completed summary in the review workspace. Discuss questions in the document chat. Edit the working draft, generate an updated version, and send it to the same expert.
4. Use **Change expert** from the document connection panel when necessary. Confirmation ends the current connection immediately. Pending and accepted review rounds become `interrupted`, and a review-locked draft becomes editable again. Completed reviews and saved versions remain unchanged.
5. Invite a replacement. Choose whether to share completed formal summaries/annotations and optionally provide a handover summary. The replacement gets a fresh invitation and chat. No old private chat or review replies are transferred. Previous connections remain read-only for the client.

**Close connection** ends the relationship without automatically selecting another expert. A client may later invite a replacement. The explicit replacement invitation and original review submission use the sharing checklist.

## Expert flow

Accept or decline the first review or incoming connection. Acceptance permits document chat; formal review rounds still require their own acceptance and completion. **Pause collaboration** stops formal review writes and new rounds, while permitting questions in chat. Only the participant who paused can resume. This is separate from availability for new clients: an existing expert can continue their current document relationships even when unavailable for new clients.

**Unable to continue** requires confirmation and optionally records a note visible only to the client. Declining a pending connection has the same replacement path. Verification revocation and account deletion also end live assignments, revoke access, interrupt unfinished rounds, and notify the other participant. There is no automatic timeout or reassignment of an unavailable expert.

After a connection ends, its former expert cannot list or open its reviews, read its chat, annotate, submit feedback, complete a review, or send messages. This includes historical reviews of that connection. The client retains history. A returning expert receives a new connection and chat; any history they receive follows the same explicit sharing rules as another replacement.

## Storage and API

- `DocumentCollaboration`: document/client/expert identity, sequence, status, optimistic revision, pause/end metadata, immutable approved handover snapshot, and prior connection.
- Statuses: `PENDING`, `ACTIVE`, `PAUSED`, `NEEDS_REPLACEMENT`, `CLOSED`. A partial unique index permits only one live connection per document.
- `ReviewRequest.collaborationId` and `roundNo` preserve the relationship/round independently of its version snapshot and review outcome.
- One `Consultation` per connection. Old duplicate chats retain aliases to the canonical chat. Review replies are migrated/mirrored into that chat with version context.
- `GET /drafts/:id/collaboration`: current connection and rounds; client-only connection history.
- `POST /drafts/:id/collaboration`: explicit replacement invitation, optional `shareFeedback` and `handoverSummary`.
- `POST /collaborations/:id/actions`: action plus `expectedRevision`; destructive actions require `confirm: true`.
- Consultation list returns connection state, counterpart identity, permissions, chat aliases, and review-round metadata. Message posting supports idempotent `clientMessageId` and optional `reviewRequestId`.

Relationship changes, chat writes, account deletion and formal review writes serialize through the document row. Conflicting transactions retry and recheck permissions. The first committed lifecycle action wins; stale writes cannot restore access or change interrupted reviews. Notifications/audits commit with the underlying action. Failed sends preserve local unsent text for retry or copying; content is not persisted to browser storage.

## Migration and verification

`202611200018_document_collaborations` preserves existing snapshots, binds existing assigned saved-version reviews, picks an existing active assignment before recent contact, merges duplicate chats, keeps old chat IDs as aliases, and mirrors review replies. Historical relationships are retained and unfinished reviews on ended relationships are interrupted. The working database was backed up before deployment. Do not edit this applied migration or run the development seed against working data.

Database integration tests cover continuity despite new-client availability, round defaults, access isolation, idempotent/version-aware messages, pause/resume, confirmation and stale revisions, interruption, private handover, expert departure/deletion, audit rollback, concurrent chat/completion versus handover, and legacy migration preservation. Browser tests cover desktop/mobile continuity, replacement invitations, read-only archived chat, shared formal feedback, and notification navigation.
