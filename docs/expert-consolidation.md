# Unified expert role

As of 2026-11-19, the application has three roles and dashboards: CLIENT (`/dashboard/client`), ADMIN (`/dashboard/admin`), and EXPERT (`/dashboard/expert`). Experts use the former student dashboard, extended with consultation threads and the legal approval studio. Existing student dashboard URLs redirect to the equivalent expert URL, preserving query parameters and fragments.

Migration `202611190015_unify_experts` replaces LAW_STUDENT memberships with EXPERT, preserves other memberships, creates any missing expert identities and review profiles, and removes the obsolete role. Verification is preserved; accounts without an existing verified profile remain pending. Existing passwords, reviewer identifiers, document snapshots, assignments, and historical approvals are retained. Converted active accounts must sign in again because their old sessions are revoked. No working data is reseeded.

The local migration was applied after creating `/tmp/saraldocs-before-expert-consolidation.dump`. The working database now has nine active users, including five verified experts. Four former student accounts were converted. These are migration-time counts, not application constants.

## One directory and permission model

`GET /api/experts` is the shared database directory for consultations and document review. It includes active accounts with the EXPERT role and a verified expert identity. Availability is shown; new explicit assignments reject unavailable experts. The directory excludes pending and deleted accounts and does not expose account emails. Consultations use the numeric expert `id`; saved-version reviews use the stable UUID `reviewerId` returned in the same entry. These identifiers refer to the same person.

As explicitly approved by the project owner, every verified expert can approve templates and clauses through `/legal-review/studio`. Unverified experts cannot approve. Document review still requires authorized assignment, and consultation replies require the draft owner or the assigned verified expert. Administrator status alone does not grant expert approval or reply powers.

Administrator onboarding and promotion create both the expert identity and review profile atomically. Verification changes update both records. Bar council credentials and academic qualifications are optional; promotion never fabricates them. Existing seed records remain ordinary database records; the UI has no fallback directory or fabricated activity.

## Compatibility

Canonical administration endpoints are `POST /api/admin/experts` and `PUT /api/expert-profiles/:reviewerId`. Legacy `/api/admin/students`, `/api/students/:id/profile`, and `/api/students` remain compatibility aliases. The internal `StudentProfile` table and older foreign-key/response aliases are retained to preserve saved review history. They do not represent a separate role or public directory. Fresh setup and synthetic fixtures create EXPERT accounts.

## Verification

PostgreSQL integration coverage exercises migration preservation and repeatability, the shared directory, consultation ownership and replies, assigned reviews, and verified versus pending approval access. Browser coverage exercises the former student account signing in to the expert dashboard, old URL redirects, consultation exchange, specific reviewer selection, and template approval. Fixtures use disposable schemas and synthetic accounts.
