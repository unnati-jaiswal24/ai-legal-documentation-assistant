# In-app notifications and review conversations

Implemented 2026-11-19. Notifications describe committed workflow events; they do not approve an agreement, alter a saved version, or submit a new version for review.

## Client and expert flows

| Event | Recipient | Opens |
|---|---|---|
| Client requests a specific expert | Assigned expert | Saved-version review |
| Client requests any available expert | Eligible, available verified experts except the owner | Available review list; full content remains restricted until assignment |
| Expert accepts or declines | Client | Review status |
| Expert saves a clause comment, issue, question, or suggested wording | Client | Referenced clause |
| Expert completes the review or requests changes | Client | Review summary |
| Client responds to review feedback | Assigned expert | Review conversation |
| Expert answers in that conversation | Client | Review conversation |
| Client submits an updated version after requested changes | Newly assigned expert, or eligible pool | New saved-version review |
| Client starts a consultation | Assigned expert | Exact consultation chat |
| Either consultation participant sends a reply | Other participant | Exact consultation chat |

Draft editing, typing, reading a document, and failed operations do not create alerts. Users do not receive notifications for their own actions. Available-review invitations contain no agreement answers or private message bodies. Notification previews use generic event descriptions; full feedback remains behind the existing participant access checks.

## Responding to requested changes

The saved-version review now contains **Discuss this review**. Clients can explain changes or ask about feedback; assigned verified experts can reply. Responses remain available after a completed review, including CHANGES_REQUESTED. Rejected/cancelled requests and requests without an assigned expert cannot receive replies. A response does not reopen a completed review or modify a document. Actual agreement changes still require editing the working draft, generating a new version, and explicitly requesting review of that version.

Review messages are stored in `review_messages` with their request, authenticated sender, timestamp, and a client message identifier. Retrying the same identifier with the same body returns the original message; reusing it with different text is rejected. Each message and its recipient notification commit atomically. The existing audit log records the action without copying the message body.

## Inbox and bell

`/notifications` and all role dashboard notification URLs use the same live inbox. The bell shows the total unread count, previews recent events, and links to the full inbox. The inbox offers All/Unread, mark one read, mark all read, manual refresh, and older pages. Mark all read covers all notifications for the current account, including older pages. Opening an alert marks it read and opens its related activity. A read-state write failure is reported without preventing access to the related review/chat.

The shared notification provider refreshes every 15 seconds while the page is visible and on window focus. The bell refreshes when opened. Review conversations refresh every 15 seconds; consultation chats refresh every 20 seconds and support `?chat=ID` links. Badge visibility follows the existing account preference; hiding the badge does not disable delivery. This delivery channel is in-app; no email, SMS, browser push, or paid provider is required.

The provider is reset when the signed-in account changes. The server scopes listing and read mutations to the authenticated user; it rejects another account's pagination cursor or notification ID. Stored navigation targets are restricted to internal review and consultation routes in the UI.

## API and storage

- `GET /api/notifications?limit=30&cursor=UUID` returns items, total unread count, and the next cursor. The no-query endpoint retains its previous array response for compatibility.
- `PUT /api/notifications/:id/read` marks only the caller's item read and returns their unread count.
- `PUT /api/notifications/read-all` marks only the caller's unread items read.
- `POST /api/review-requests/:id/messages` accepts `message` and `clientMessageId`; read access, assignment, current expert verification, active participants, and request status are checked server-side.
- `GET /api/review-requests/:id` includes authorized replies and `canMessage`.

Notifications are inserted inside the same transaction as the review or consultation event. Per-recipient event keys prevent duplicate delivery on transaction retry. A notification write failure rolls back the corresponding action. Existing notification rows remain available; account deletion retains the project's existing tombstone/history behavior.

Migration `202611190017_workflow_notifications` adds notification type/link/event fields, indexes, and review message storage. It backfills recent pending assignments, review state updates, and the latest consultation message from the preceding 30 days, without copying message bodies. Matching event keys make backfill repeatable and preserve already-read rows. It does not reconstruct every historical comment. The local migration was applied after a restricted backup at `/tmp/saraldocs-before-workflow-notifications.dump`.

## Verification

Database tests cover recipients and exclusions, available-review access, changes-requested replies, updated-version requests, idempotent message retries, private and paginated read state, complete mark-all behavior, transactional failure rollback, immutable document hashes, and repeatable backfill. Browser tests exercise the real expert/client notification handoff, feedback anchors, responses in both directions, exact mobile chat links, badge preferences, and read-state persistence after reload. These checks use disposable schemas and synthetic accounts; no real consultation or review response is sent during verification.
