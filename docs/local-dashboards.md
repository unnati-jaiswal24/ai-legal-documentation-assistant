# Local database dashboards

The admin and student dashboards now use authenticated `GET /api/dashboard` rather than the browser demo store. Empty tables and database failures stay empty or show errors; they do not fall back to seeded UI examples. Refresh the page, focus its window, or choose **Refresh database records** to fetch current records. This is request-based refresh, not a WebSocket subscription.

Existing rows in PostgreSQL are preserved, including any records created by earlier development seeds. No startup seed, account reset, or record deletion is part of this change.

## Administrator

`/dashboard/admin` reads users and roles, student profiles, draft metadata, review requests, and the current user's notifications. The management pages use the same data. Totals cover all records; registration/document charts and review completion/turnaround metrics use the selected period. Turnaround comes from the actual request and completion timestamps, not the Review model's legacy default value. Account suspension and fabricated growth statistics are omitted because the backend does not support them.

**Onboard law student** writes a real user, bcrypt password hash, LAW_STUDENT role, student profile and audit record in one transaction through `POST /api/admin/students`. The form explicitly creates a verified reviewer. Student verification changes persist through `PUT /api/students/:id/profile`; only ADMIN can change verification.

The document management table exposes metadata. It does not grant an administrator access to another owner's full agreement or override the existing document ownership checks.

## Reviewer

`/dashboard/student` loads the signed-in student's profile, assigned requests, and invitation metadata for unassigned available requests. Other users' emails or agreements are not included. The review workspace exposes saved content only after authorized assignment, as before.

Academic profile, university and expertise changes persist in PostgreSQL. Review counts use actual completed requests, not seeded profile counters. On-time percentages require saved completion and due dates. Ratings are marked as not collected because there is no client rating submission workflow; legacy default ratings are not presented as feedback.

The role menu lists granted roles only and signs out through the real logout endpoint. Admin and student dashboards are available in both the development server and built client. Unsupported notification preference toggles have been replaced with the existing account settings availability page.

## AI endpoints

Both dashboards check the existing `/api/ai/status` endpoint. The admin draft link leads to the real intake, clause explanation/recommendation, and saved-version pre-review flows. The former client AI review preview now links real database drafts to their saved-version pre-review UI. Reviewers can read saved AI observations and submit feedback in `/reviews/:id`; they cannot run owner-only AI operations against someone else's draft.

Inference continues through the server-owned prompts, strict output validation, consent and metadata auditing. There is no mock answer fallback. Ollama with `llama3.2:3b` was reachable in the local check on 2026-11-18. A synthetic intake request reached the model and produced `invalid_provider_response`; a ready connection does not imply every model response passes the schema and semantic checks. The UI reports inference failures and allows manual work to continue. No quality gate was relaxed and no model was promoted.

## Verification

Coverage includes real PostgreSQL counts, empty states, secret-field exclusion, scoped reads, hashed reviewer onboarding, duplicate account rejection, persisted profile edits, administrator-only verification, and review workflow isolation. Browser coverage exercises the dashboards, onboarding, profile persistence after reload, role routing, logout, AI status, and database error display. Tests use disposable schemas and synthetic accounts, never the working public schema.

## User promotion and deletion

User Management and the administrator home user table include **Promote to law student**, **Promote to admin**, and **Delete user**. Every operation opens a native confirmation dialog and requires the target account email; cancelling sends no write. The server checks ADMIN access and the matching confirmation email independently.

Promotion adds LAW_STUDENT or ADMIN while preserving existing roles. Law student promotion collects university, degree and academic year and explicitly grants VERIFIED reviewer access. It does not grant EXPERT or legal content approval powers. Promotion increments the session version, so the member must sign in again to use the updated workspace. Role changes are audited and atomic.

Account deletion is an irreversible account removal in this UI, implemented with a `deleted_at` tombstone. It revokes sessions, removes roles and reset tokens, anonymizes the account email/name and reviewer profile, hides the user from active listings, and retains immutable documents, review history and audit records. It is not full document erasure. Active review requests involving that user become cancelled; locked drafts return to GENERATED so their remaining owner can request another review. Affected counterpart users receive a notification. The delete and cancellation writes roll back together if auditing fails. The signed-in admin cannot delete their own account. Concurrent writes use serializable transactions and recheck the acting administrator's current access.

Endpoints: `POST /api/admin/users/:id/roles` with `role`, `confirmEmail` and optional academic `profile`; `DELETE /api/admin/users/:id` with `confirmEmail`. No existing working account is promoted or deleted by installing this change. Migration `202611180013_user_administration` only adds the deletion timestamp.
