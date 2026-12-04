# Controlled production rollout

The repository is a release candidate. It has not been deployed to a public host.
AI models have not passed the engineering/specialist evaluation gates. Human review
supervision/privacy policies are pending owner/legal approval. Keep AI and real-user
student review disabled until their evidence is approved. Deterministic document
creation can be deployed independently after the legal/security/infrastructure gates.

## Inputs needed from the owner

Provide the target host/provider/architecture and private inference host; public
HTTPS origin; reverse-proxy topology; PostgreSQL version/connection/TLS/pgvector
capability; secret-management method; backup location/encryption/retention; resource
limits; deployment access/process; incident owner and agreed SLOs. Never paste secrets
into chat or commit them. Complete [policy decisions](production-privacy.md) and an
attributed release approval file based on release-approval.example.json. Reference
the exact release commit and external approval/test evidence. The release checker
validates metadata; it does not confer legal approval by itself.

## Build and configure

1. Copy .env.production.example to .env.production on the deployment host. Replace
   every placeholder via secret management. Use a unique random JWT secret, actual
   public HTTPS origin and encoded DB credentials. Configure the exact trusted proxy
   count and prevent direct external API access. Browser auth is cookie-based.
2. Set RELEASE_COMMIT to the full 40-character Git commit (baked into the image),
   and pin the application release tag/digest, tested pgvector/PostgreSQL image digest
   and tested Ollama image tag/digest. The candidate Compose file uses pg16 as a
   starting point, not proof of compatibility with an existing database. Do not
   replace an existing data volume or major-upgrade PostgreSQL implicitly.
3. Run `docker compose --env-file .env.production -f docker-compose.production.yml config --quiet`.
   The production file exposes only localhost:4000 for the trusted HTTPS proxy;
   PostgreSQL/Ollama have no published ports. The API also joins a separate ingress
   bridge for loopback port publishing; enforce its outbound allowlist at the host/network
   firewall. Internal-only services remain on the private network. Provision inference model files on
   the private host through a controlled separate process; its internal network has
   no public egress. The Mac is a development/evaluation machine, not production HA.
4. Build/test the image with `docker compose --env-file .env.production -f docker-compose.production.yml build api`.
   The container runs as a non-root user with a read-only filesystem/tmpfs and dropped
   capabilities. Prisma client/config/CLI are built into the image; startup does not
   download a migration CLI or auto-seed demo users. This container build still needs
   verification on a running Docker daemon (unavailable in this session).

## Migration and staged activation

1. Take an encrypted pre-release backup and prove restoration on an isolated target
   matching the actual production database/extension version. Record the evidence.
   The repository's synthetic drill proves the procedure locally, not production DR.
2. In a maintenance/release job run `docker compose --env-file .env.production -f docker-compose.production.yml run --rm api npm run db:migrate:deploy`.
   Apply additive migrations once, before replicas start. Never run dev db:setup or
   db:seed in production: those create demonstration accounts/content. On an empty
   DB, provision real roles/languages/reviewed legal material with an approved
   onboarding/import process, not fixed demo credentials.
3. Verify `prisma migrate status`, then run `npm run ops:release-check -- --approval /secure/path/release-approval.json`
   from server with the actual production environment. The example approval file
   intentionally returns ready=false. Enabled AI additionally requires a current
   reviewed full evaluation report. Approval metadata is checked against Git HEAD.
4. Start the API behind HTTPS. Probe /health (liveness), /ready (DB connectivity),
   real login/cookie attributes, CSRF rejection, ownership and admin/expert RBAC.
   Readiness is a DB probe, not proof of migration/legal readiness; verify migrations
   separately. Check the production browser bundle uses same-origin /api.
5. Run synthetic smoke journeys against staging, then a limited approved cohort.
   Confirm immutable downloads after edits and reviewer authorization. Keep the
   production source corpus, jurisdiction support and disclosures legally reviewed.
6. Enable reviewed AI features one at a time only after evaluation, privacy consent
   and private-host capacity tests. An Ollama outage must preserve manual drafting,
   deterministic generation, stored explanations/sources and human review where
   enabled. A feature-level flag/AI_ENABLED=false is the immediate inference rollback.

## Capacity, monitoring and recovery

Admin-only GET /api/metrics reports per-process request classes, AI successes/failures,
timeouts, queue duration, schema rejections, retrieval requests/empty/failure/duration,
generation/export failures and review turnaround. Ship structured logs to the approved
sink without bodies, tokens or raw errors. Define alert thresholds from measured SLOs.
Counters reset on restart; aggregate them across replicas. Queue settings are per
process and do not protect a shared model from multiplied replica load. Start with
one backend/inference admission owner or implement shared admission before scaling.

`npm run test:e2e` (client) builds on a disposable synthetic schema and local HTTP
model fixture. `npm run ops:verify-restore` (server) creates two disposable databases,
dumps only synthetic data, restores it and checks snapshots/triggers/counts. Set
PG_BIN_DIR when matching PostgreSQL tools are not on PATH. The drill needs CREATE
DATABASE privileges; production application credentials should not have those privileges.
Use a restricted separate operations account for backup/recovery. Never point the
synthetic fixture at a production cluster merely to get convenient credentials.

The local load probe is 12 synthetic generations with four parallel clients. It is
not a production throughput claim. Repeat representative draft/review/export/inference
load on the target host, including saturation/cancellation, and approve latency/error/
memory budgets. Benchmark embeddings and additional configured model candidates
before promoting them; no current model has passed the release gate.

Prefer forward fixes after migrations. Never drop snapshot/version/receipt columns
for rollback. Keep a previously tested compatible application image and encrypted
backup. A destructive database restore needs an approved recovery window and data-loss
assessment; never silently overwrite current customer data. Demonstrate recovery and
backup-deletion/retention policy before real-user release.

Password recovery is now implemented with an encrypted delivery outbox. Configure
SMTP, sender/DNS, a separate delivery encryption key and the mail worker before
setting PASSWORD_RECOVERY_ENABLED=true. Run ops:verify-mail (does not send), then
perform a real delivery/reset test using an explicitly authorized mailbox. Enable
Compose's mail profile for a separate worker with required SMTP egress. See
[password recovery](password-recovery.md) and the consolidated
[completion checklist](production-completion-checklist.md).
