# Step 13 — Production security preparation

Browser authentication now uses HttpOnly cookies without JWT localStorage or fake
login/signup fallback. Production bearer tokens require explicit API mode/config.
An additive session-version migration revokes sessions on logout/password reset;
new student profiles default PENDING instead of self-verifying. Existing verified
profiles are not silently revoked. Old browser sessions must sign in again at rollout.
Password recovery is explicitly production-disabled until secure delivery exists,
rather than pretending a reset message was sent. Signup remains CLIENT-only.

Global API writes enforce exact configured Origin/Referer and fetch metadata checks,
including login. A Bearer header cannot bypass checks when an ambient cookie is
present. Missing browser origin fails closed in production; separate enabled bearer
clients can use originless requests. CORS permits only exact trusted origins.
Production startup rejects example/short secrets, non-HTTPS public origins, cloud
AI providers and uncontrolled proxy trust. See [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
and [Express deployment guidance](https://expressjs.com/en/advanced/best-practice-security/).

Request logs are structured and omit bodies, tokens, prompts and raw exceptions.
Health reports liveness without private counts/errors; readiness checks DB access.
Admin-only /api/metrics exposes bounded per-process counters/durations. AI inference
has bounded concurrency/waiting, cancellation/timeout and overload response. Each
AI feature is independently production-disabled until explicitly enabled; AI failure
leaves deterministic generation available. Derived RAG can be disabled independently
while frozen direct clause sources remain available. Review writes remain production-
disabled pending approved supervision/privacy policy.

Production workspace/navigation uses real APIs instead of demo persona dashboards;
mock API fallbacks fail closed in production. Questionnaire drafts are not persisted
to browser localStorage in production. Retention/backup/legal policies are documented
as decisions, not invented. See [privacy data map](production-privacy.md).

Changed: auth middleware/routes/client context; request security/config checks;
index startup/health; structured logging/metrics; AI feature/queue controls; real
production workspace; privacy documentation; migration and security tests. Migration
202611180011_session_security was applied locally; run db:generate and migrate:deploy.
No legal corpus, snapshot shape or final legal wording changed. API bearer clients
must opt in; password recovery delivery and broader independent security review are
release prerequisites. Metrics/queue limits are per process, not a distributed limit.
No claim is made that these controls alone certify the application secure.

Verification: full 149 server tests and 56 client tests plus client build passed.
New tests cover insecure production config, exact/missing/spoofed origins, ambient
cookie precedence, token revocation, cookie attributes, review policy gate and
queue overload/cancellation. Final E2E delivery will verify actual browser sessions
and the complete version/review workflow.
