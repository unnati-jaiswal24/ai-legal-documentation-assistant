# Step 15 — Controlled rollout preparation

Prepared a non-root production image, separate private production Compose topology,
fail-closed environment example, explicit migration/release process, attributed
approval template and release preflight. Added a synthetic-only backup/restore drill.
See [production runbook](production-runbook.md) for commands, target inputs, rollback,
privacy gates, model activation and operational limitations.

The restore drill passed locally with matching PostgreSQL 18 tools: a complete
synthetic migrated database was dumped/restored to another disposable database.
Document snapshot hash/text, template/clause counts and restored immutable-version
trigger were verified. Both databases and the temporary dump were removed. It never
dumped the working database. A target-version/encrypted-backup recovery drill is
still required before production release.

Production Compose configuration validates. The Docker daemon is not running here,
so the container build and runtime have not been verified. Existing development
Compose remains available; the production runbook uses the separate production file.
Deployment needs the owner's host/domain/database/inference/proxy details, which the
owner will provide at the end. No public deployment or secret provisioning occurred.

The release checker intentionally returns ready=false for incomplete evidence and
current development credentials. Human review stays production-disabled pending
supervision/privacy approval. All AI defaults are production-disabled because the
current models fail the evaluation gate and specialist curation remains pending.
No policy or model-quality approval has been invented to turn a checklist green.
Password recovery delivery is also a documented release prerequisite.

This completes the currently authorized local preparation. It does not mark the
original production-ready definition achieved: target infrastructure, reviewed
model/legal datasets, independent security review and legal/privacy/operational
sign-offs remain explicitly open.

The development Compose file now explicitly runs in development mode, binds services
to localhost and applies migrations before startup. It is not the production file.
Both Compose files validate without printing secret-expanded configuration. The
production environment example is intentionally tracked while actual .env.production
remains ignored. No migration, seed or deployment was run against a remote host.

Final evidence: 150/150 server tests, 56/56 client tests, production build and all
four browser journeys pass; the directory/privacy change was also retested through
the review journey. The local load smoke completed all 12 generations with no errors.
Synthetic restore verification passed. Both Compose configurations validate. Release
and AI preflight checks correctly refuse incomplete/unreviewed evidence. Docker app
startup was attempted, but its daemon stayed unavailable. Fixture cleanup verification
found zero remaining E2E schemas and zero restore databases. Deployment remains open.
