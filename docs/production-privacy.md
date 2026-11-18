# Data flow and decisions awaiting approval

Browser → authenticated backend → PostgreSQL stores drafts, confirmed answers,
immutable snapshots, legal approvals, audit metadata and requested human feedback.
Consented AI features send minimized/redacted data to a private local Ollama host.
Assigned verified students can read only their assigned saved version, its stored
AI observations and review feedback; verified experts approve clause/template
content under the already approved EXPERT policy. AI never approves legal content.

| Data | Current access / purpose | Retention, deletion and backup decision |
|---|---|---|
| Account identity/password hash/session version | Account/authentication services | Owner/legal must define retention, account deletion and recovery process |
| Draft answers and immutable snapshots | Owner; assigned reviewer receives the selected snapshot | Define retention, legal holds and approved deletion; reviewed versions are restricted from deletion until their review records are handled |
| AI intake proposal values/evidence | Owner; confirmation receipts support generation | Define proposal expiry, rejected-value retention and receipt retention |
| Pre-review findings and cited context | Owner and verified assigned reviewer of that version | Define retention and disclosures; separate from metadata-only AiRun |
| Reviewer annotations, suggestions and AI feedback | Owner and assigned verified reviewer | Define supervision, escalation and retention; feedback is not training/knowledge |
| Approved templates/clauses/sources and approval history | Authoring/admin/expert services; published material feeds documents | Define archival/hold policy; immutable referenced versions must remain reproducible |
| Request/audit/AI metadata | Backend operators/admin metrics, controlled DB access | Define access, monitoring retention, deletion and incident process |
| Password recovery | Hashed expiring reset token, encrypted delivery payload and metadata; restricted API/worker access | Payload erased after delivery/final failure/use/expiry cleanup; metadata retention and mail provider processing require approval |
| Backups | Restricted operations role, separate from public application | Define encryption, location, retention, restore access and deletion propagation |
| Local inference memory | Private inference operator/backend only | Verify host telemetry/logging, model storage, swap encryption and request-data handling |

Production browser sessions use HttpOnly Secure SameSite=Strict cookies. JWTs are
not returned to ordinary browser login responses or stored in localStorage. Existing
browser bearer/mock-user state is removed on startup. Production questionnaire edits
are kept in memory until saved rather than persisted to browser storage. Old browser
storage may still contain earlier draft-edit caches; clear it on managed-device
rollout and define shared-device policy. UI/PII redaction is heuristic, not anonymity.

Pending decisions: what educational review means; whether and how students must
be supervised; eligible jurisdictions/execution methods and prohibited matters;
escalation rules; exact user disclosures and consent wording; retention/deletion/
legal holds; backup encryption/retention/restore responsibilities; incident contact;
professional legal sign-off; and separately approved evaluation curation consent.
These are product/legal decisions. HUMAN_REVIEW_ENABLED defaults false in production
until they are approved. The owner requested documentation rather than invented policy.
