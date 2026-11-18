# Remaining engineering and release verification

This delivery closes additional locally actionable gaps after the broad roadmap:
secure password recovery with a separate encrypted delivery worker; production-image
verification tooling; compatible dependency security fixes; embedding measurements;
and one consolidated owner-input checklist. No external messages or public deployments
were performed. Synthetic mail capture is used for automated recovery tests.

Recovery migration `202611180012_password_recovery` is additive and applied locally.
It stores a hashed, expiring, one-use reset token and AES-GCM encrypted delivery
payload with bounded leased retries. Successful reset atomically changes the hash,
revokes sessions and consumes tokens with a required audit. SMTP defaults disabled;
real provider settings and an authorized mailbox remain required. See password-recovery.md.

Removed unused nodemon and applied compatible body-parser/build-tool updates. The
server dependency audit is clean. Client production dependencies are checked separately;
remaining full-client findings concern build-time picomatch through Vite's toolchain.
[The upstream advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) lists no patched
release. No forced downgrade or claim of zero full-toolchain findings was made. The
production runtime serves compiled assets and does not contain a client dev server.

Container verification uses only a new private Docker network, ephemeral PostgreSQL
16 database and non-root read-only app container, behind a certificate-verified local
HTTPS proxy. It checks migrations, cookies, CSRF/RBAC/ownership, static assets,
AI-independent generation/exports and sensitive-log exclusion, then removes its own
resources. It neither uses nor removes other local Docker services or working DB data.

The installed mxbai embedding baseline correctly ranked all five engineering synthetic
queries; this is not a reviewed legal relevance benchmark. The additional Qwen 9B
candidate download encountered limited throughput and could not yet be benchmarked;
no model is promoted on the strength of a partial download or engineering labels.

The authoritative list of remaining external inputs and approval evidence is
[production-completion-checklist.md](production-completion-checklist.md). It separates
locally verified work from actual target-host deployment, real mail delivery, security
review and legal/privacy/evaluation approvals that cannot be invented by Codex.

Final evidence: 157 server tests including all PostgreSQL suites, 56 client tests,
production client build and five browser journeys pass. Production Docker build and
local HTTPS verification against pgvector/PostgreSQL 16 pass, using a non-root
read-only API with dropped capabilities. Server and production client audits report
zero findings; full client build-tool audit retains five dependent findings from the
one unpatched picomatch advisory. Evidence artifacts record these scopes explicitly.

The container probe caught two deployment issues and verified their fixes: the API
now joins a separate ingress bridge for loopback publishing, while DB/inference stay
on the private network; denied production CORS origins now return 403 rather than
500 without reflecting attacker-controlled text. The HTTPS probe checks actual
production-mode behavior instead of assuming development tests cover it.

Dependencies are installed in Docker with lifecycle scripts disabled, bounded fetch
retries and explicit Prisma generation. The final local verification image was rebuilt from implementation commit
`16a29fe4f28fc5866c15a024deaf11b2c43f2ddc` and passed the production probe. It has not been deployed to a production host.
Rebuild the exact approved final commit/tag/digest on the target architecture.

All owned disposable container/network and PostgreSQL recovery/browser schema cleanup
checks passed. Targeted auth/browser lint is clean. CI uses read-only repository
permissions, does not persist checkout credentials, checks production dependency
audits and bounds the test/build job duration. The final reset-link browser check
passed after preserving router history state while removing the token from the URL.
