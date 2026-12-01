# Local database dashboards

Current role model (2026-11-19): [three dashboards and a shared expert pool](expert-consolidation.md). Former student URLs redirect to the expert workspace.

The admin and expert dashboards now use authenticated `GET /api/dashboard` rather than the browser demo store. Empty tables and database failures stay empty or show errors; they do not fall back to seeded UI examples. Refresh the page, focus its window, or choose **Refresh database records** to fetch current records. This is request-based refresh, not a WebSocket subscription.

Existing rows in PostgreSQL are preserved, including any records created by earlier development seeds. No startup seed, account reset, or record deletion is part of this change.

## Administrator

`/dashboard/admin` reads users and roles, expert review profiles, draft metadata, review requests, and the current user's notifications. The management pages use the same data. Totals cover all records; registration/document charts and review completion/turnaround metrics use the selected period. Turnaround comes from the actual request and completion timestamps, not the Review model's legacy default value. Account suspension and fabricated growth statistics are omitted because the backend does not support them.

**Onboard expert** writes a real user, bcrypt password hash, EXPERT role, expert identity, review profile and audit record in one transaction through `POST /api/admin/experts`. The form explicitly creates a verified expert. Verification changes persist through `PUT /api/expert-profiles/:id`; only ADMIN can change verification. Academic qualifications are optional.

The document management table exposes metadata. It does not grant an administrator access to another owner's full agreement or override the existing document ownership checks.

## Reviewer

`/dashboard/expert` loads the signed-in expert's profile, assigned requests, and invitation metadata for unassigned available requests. Other users' emails or agreements are not included. The review workspace exposes saved content only after authorized assignment, as before.

Academic profile, university and expertise changes persist in PostgreSQL. Review counts use actual completed requests, not seeded profile counters. On-time percentages require saved completion and due dates. Ratings are marked as not collected because there is no client rating submission workflow; legacy default ratings are not presented as feedback.

The role menu lists granted roles only and signs out through the real logout endpoint. Admin and expert dashboards are available in both the development server and built client. Account settings now persist appearance and notification badge preferences and support current-password-verified password changes.

## AI endpoints

Both dashboards check the existing `/api/ai/status` endpoint. The admin draft link leads to the real intake, clause explanation/recommendation, and saved-version pre-review flows. The former client AI review preview now links real database drafts to their saved-version pre-review UI. Reviewers can read saved AI observations and submit feedback in `/reviews/:id`; they cannot run owner-only AI operations against someone else's draft.

Inference continues through the server-owned prompts, strict output validation, consent and metadata auditing. There is no mock answer fallback. Ollama with `llama3.2:3b` was reachable in the local check on 2026-11-18. A synthetic intake request reached the model and produced `invalid_provider_response`; a ready connection does not imply every model response passes the schema and semantic checks. The UI reports inference failures and allows manual work to continue. No quality gate was relaxed and no model was promoted.

## Verification

Coverage includes real PostgreSQL counts, empty states, secret-field exclusion, scoped reads, hashed reviewer onboarding, duplicate account rejection, persisted profile edits, administrator-only verification, and review workflow isolation. Browser coverage exercises the dashboards, onboarding, profile persistence after reload, role routing, logout, AI status, and database error display. Tests use disposable schemas and synthetic accounts, never the working public schema.

## User role changes and deletion

User Management and the administrator home user table include **Change to client**, **Change to expert**, **Change to admin**, and **Delete user**. Only the other roles are offered. Every operation opens a native confirmation dialog and requires the target account email; cancelling sends no write. The server checks ADMIN access and the matching confirmation email independently.

Each account has at most one role: CLIENT, EXPERT or ADMIN. Changing a role replaces the previous membership atomically; it never adds a second role. Changing to EXPERT creates or restores a VERIFIED expert identity and review profile. Academic fields are optional. Existing profiles and document/review history are retained when switching away from EXPERT, but the account leaves expert directories and cannot use the expert workspace. Role changes revoke existing sessions and are audited. An administrator cannot change their own signed-in role, and active reviews or expert connections must be completed or closed before a role change.

Migration `202612010019_single_user_role` consolidates existing memberships using ADMIN, then EXPERT, then CLIENT precedence, revokes affected sessions, records the cleanup and adds a unique constraint on `user_roles.user_id`. Users whose membership changes must sign in again. The API retains its one-element `roles` array for compatibility; the admin table displays a single Role.

Account deletion is an irreversible account removal in this UI, implemented with a `deleted_at` tombstone. It revokes sessions, removes roles and reset tokens, anonymizes the account email/name and reviewer profile, hides the user from active listings, and retains immutable documents, review history and audit records. It is not full document erasure. Active review requests involving that user become cancelled; locked drafts return to GENERATED so their remaining owner can request another review. Affected counterpart users receive a notification. The delete and cancellation writes roll back together if auditing fails. The signed-in admin cannot delete their own account. Concurrent writes use serializable transactions and recheck the acting administrator's current access.

Endpoints: `POST /api/admin/users/:id/roles` with `role`, `confirmEmail` and optional academic `profile`; `DELETE /api/admin/users/:id` with `confirmEmail`. Migration `202611180013_user_administration` adds the deletion timestamp. The subsequent [expert consolidation](expert-consolidation.md) migrates existing student roles to EXPERT without deleting users or their history.

## Account settings

All roles can open Settings. Authenticated `GET /api/settings` reads only the caller's `theme` (light/dark/system), `reduceMotion`, and `showNotificationBadge`; `PUT /api/settings` validates and saves changed fields with an audit record. There is no target-user parameter. Migration `202611180014_account_settings` adds these preference columns with system theme, normal transitions and visible unread indicators as defaults. Preferences load after sign-in on each device. Browser storage only caches appearance for startup and anonymous browsing; it is not the source of truth for an authenticated account.

The workspace theme button uses the same database preference. System mode responds to device appearance changes. Reduced page transitions supplement the operating system preference. Hiding the badge leaves notifications in the inbox and does not change delivery or mark them read. Email alerts, product email and weekly digests are not offered because those delivery features do not exist.

`POST /api/settings/password` requires the current password and a new password of at least 12 characters and at most 72 UTF-8 bytes. The new bcrypt hash, session version increment, reset token deletion and audit record are committed together. A failed audit rolls everything back. The endpoint clears the cookie and requires sign-in again on every device; old recovery links are invalidated. Five attempts per account are allowed per 15 minutes, and the existing exact-origin API protection applies. Passwords are not included in logs or audit metadata.

Tests cover persistence and account isolation, default and partial preferences, rejected fields, authentication/origin restrictions, incorrect passwords, UTF-8 limits, audit rollback, session revocation, recovery token deletion and per-account rate limits. Browser coverage also checks system appearance changes, header theme persistence, unread badge behavior, failed saves, fresh-device loading, password confirmation, login with the changed password and mobile overflow. All password changes in verification use disposable synthetic accounts; installing this feature does not change any existing account password.


Intake follow-up (2026-11-19): the full fictional cafe scenario now succeeds through the actual local model and durable suggestion endpoint after per-proposal grounding/normalization fixes. See `ai-subsystem.md` for the functional smoke result and remaining model limits. The chat now supports 8,000-character sends, non-truncating pastes, bounded history, and retries that do not duplicate the failed turn. All suggestions still require explicit confirmation.


## Saved agreement review and revisions (2026-11-19)

The saved-version page offers an optional **Check my agreement** action with explicit consent, expandable plain-language AI observations, inline editing, and a read-only paper-style preview of the persisted snapshot. References remain available inside each observation; AI severity labels are presented as points worth checking, never as legal approval. Editing is available without running AI.

The inline editor loads the current working draft rather than silently restoring an older version. It supports manual answer updates (with optimistic revision checks) and optional full-clause custom wording. Unconfirmed AI suggestions are excluded from accepted values. **Save changes only** persists the working draft; **Save & create new version** saves edits and asks the existing validated generation endpoint for a new immutable snapshot. Saved versions and their AI checks remain tied to their original version and content hash. A new version requires a separate AI check. Existing review/finalization locks still prevent editing. Custom wording replaces that whole clause, as the editor explains.

Saving and generation are separate requests: if generation fails, successfully saved draft changes remain available for correction and retry, and the UI explains the failure. Source citations and document text are rendered as escaped React content. The document view uses the saved clauses and captured party/date fields, with numbered headings and signature lines; it does not display the generated Markdown source.

After the document preview, a prominent **Request expert review** section explains selection, submission, editing locks, and feedback. It links the exact saved version to the review request form; opening the form does not submit or share anything. Older versions offer **Open latest version** before requesting review. Downloading without expert review remains an explicit secondary option, with the selected version’s PDF link. While editing, the next-step actions are replaced with a reminder to finish editing.

If the working draft is IN_PROGRESS after saved edits, the saved-version workspace offers **Create updated version**, and the review request page displays **Create an updated version first** instead of a submit form. The owner reviews current changes in the preview and explicitly generates a new version before requesting review. The server independently returns `409 new_version_required` if edits occur after the form loads; it does not change the state machine to allow review of an outdated snapshot. This guard preserves saved snapshots and never creates a review request or generates a version automatically.

Legacy local databases created from `saraldocs_4nf_schema.sql` constrained `drafts.status` to IN_PROGRESS, GENERATED, and ARCHIVED. Migration `202611190016_review_workflow_statuses` atomically expands that constraint to include REVIEW_PENDING, UNDER_REVIEW, CHANGES_REQUESTED, REVIEWED, and FINALIZED while retaining archived records. It is also applied on fresh installations. Regression coverage installs the legacy constraint, confirms the rejection, applies the migration, verifies every supported review state and archived-record retention, and rejects an invented state. Unexpected review failures log a safe error code without document content.

The local compatibility migration was applied after backup to `/tmp/saraldocs-before-review-workflow-statuses.dump` (restricted file permissions). An always-rolled-back diagnostic verified request creation for the reported saved version 3, expert acceptance, and completion against the working database; draft state, snapshot hashes, and real review requests were unchanged afterward.

The former always-visible **Before you share** sidebar has moved to a per-action modal checklist. Both agreement download buttons, expert review submission, and sending a draft consultation question require all four checkboxes before continuing. New attempts start unchecked; cancel/Escape sends no request, preserves entered form text, and restores focus. The dialog traps focus using the native modal dialog element and supports mobile scrolling. Downloads fetch the authenticated file only after confirmation; a failed download stays in the dialog with a retryable error. The checklist is a user-interface acknowledgement, not legal approval, a signature, or a change to document ownership permissions.

## Consistent workspace navigation

Dashboard, document drafting, saved versions, review requests/results, consultations, and template/legal studios share `DashboardShell`, including the role sidebar, header, profile menu, theme control, and notifications. URL aliases map to the same menu sections; only the current section is highlighted. The old second sidebar has been removed. The selected granted workspace and collapsed-sidebar state are retained per signed-in account in browser session storage when moving between layouts. Mobile navigation hides while closed and closes after selecting a page. Production review-history redirects preserve their filter and highlighted history menu item.

The client sidebar combines Review Requests and Review History into one **Reviews** item. The page offers **All reviews**, **Active** (pending/accepted), and **Past reviews** (completed/rejected/cancelled) filters, retained in the URL across reloads. Existing client review-history links redirect to the same page with the past filter; expert-specific active/completed navigation remains available.

Consultations use a two-pane chat layout with searchable conversations, counterpart names, incoming/outgoing bubbles based on authenticated sender IDs, message times and date separators, and a fixed composer. Mobile users open one conversation and return to the list with Back. Unsent replies stay with their conversation while switching; failed sends retain the input, and confirmed API responses are merged by message ID to avoid duplicates. Enter sends and Shift+Enter adds a newline. Conversations refresh every 20 seconds while the page is visible and on focus, with a manual refresh option. This does not add online presence, read receipts, or attachments. Existing server reply permissions still control whether the composer appears.

Consultation routes use the full available viewport below the shared header: no page-level heading, content padding, width cap, or outer rounded chat frame. Conversation list and messages scroll independently inside that space, with the composer anchored at the bottom. Other workspace pages retain their normal padded layout. Desktop and mobile browser checks assert that the chat reaches the main content edges and viewport bottom.

Notifications now have a shared live inbox and bell, transactional review/consultation events, targeted links, persistent read state, and review reply conversations. See [notification behavior and implementation](notifications.md) for the client/expert event plan, APIs, migration, refresh behavior, and verification.

Expert review lists show the requesting client's account name prominently, alongside agreement/version, status, request date, any due date, and a short request description. Review search matches client/expert names, agreement titles and versions. The opened review retains the client and assigned expert names. Unassigned pool invitations continue to omit client identities until acceptance, and authorized detail reads select names without exposing account emails.
