# What is needed to reach 100% production completion

This is the consolidated handoff. Local engineering cannot supply hosting access,
prove real-world mail delivery, or approve legal/privacy policy on the owner's behalf.
Do not paste passwords, API keys, private keys or database URLs with credentials in
chat. Provide access using the chosen platform/secret manager and describe where
secrets are provisioned. Existing authorization to implement the plan is retained;
these are missing inputs/evidence, not a request to approve the same code again.

| Needed input or decision | Specific information / evidence | Work completed after it is supplied |
|---|---|---|
| Production hosting and deployment access | Provider/project, server or cluster, OS/CPU architecture, region, resource budget, deployment account/CI method, container registry | Build the target image/architecture, provision services and deploy the approved release |
| Public domain and HTTPS | Canonical origin, DNS access/record-management method, reverse proxy/load balancer, TLS method, trusted proxy count | Configure and test public TLS, redirects, secure cookies, CSRF and service isolation |
| PostgreSQL | Managed/self-hosted endpoint, version, TLS CA/requirements, pgvector availability, separate application/migration/backup roles; whether existing customer data is present | Validate compatibility, back up existing data, migrate additively and test ownership/snapshot integrity |
| Private inference capacity | Private host/IP, CPU/GPU/RAM/disk, installed/downloadable candidate chat and embedding models, intended concurrency/latency budget | Benchmark candidates on that host, rebuild embedding index if models change and tune bounded inference |
| Qualified legal/content review | Approved supported templates, clauses, source material, jurisdictions/execution methods, required disclosures/escalation/refusal policy and what “reviewed” means | Configure reviewed content/workflows and verify publication/generation gates. Verified EXPERT approvers are already approved; no need to repeat that decision |
| Student supervision policy | Whether students need supervision; who supervises, qualifications, assignment/access rules, escalation and permitted user claims | Configure/verify supervision workflow and enable real-user human review only within approved scope |
| Privacy/retention approval | Data categories/access, retention/deletion/legal holds, jurisdiction/data residency, reviewer disclosures, consent wording, backup deletion and incident policy | Apply the approved policy, verify data flows and complete privacy release evidence |
| AI evaluation curation | Expert review/corrections for evaluation labels and model outputs, accepted precision/recall/unsupported-claim thresholds and attributed grading | Curate the synthetic packet, rerun fresh full evaluations and promote only a passing model; no automatic training or feedback ingestion |
| Password-recovery provider | Verified sender domain/address, SMTP host/port/TLS/auth details in secrets, SPF/DKIM/DMARC/provider requirements, separate reset-delivery encryption key, an authorized test mailbox | Verify SMTP without sending first, run the encrypted delivery worker, then test actual receipt, reset/replay protection and failure monitoring |
| Operations and recovery | RPO/RTO, encrypted backup destination/retention/key owner, restore operator/runbook, uptime/error/latency targets, log/metric sink, alert recipients and incident owner | Run target-host load/saturation and backup/restore drills, configure monitoring/alerts, validate worker availability and recovery |
| Independent security review | Reviewer/contact, review evidence and resolution/accepted exceptions for outstanding findings | Remediate findings and complete the security release gate. Current client build tooling has an upstream picomatch advisory with no published fix; it is not a production Vite server, but still requires a patched dependency or explicit reviewed exception |
| Controlled launch scope | Initial cohort, selected features, rollout/maintenance window, escalation contact, current-data migration restrictions, compatible rollback image/recovery decision | Run staging smoke, approved limited rollout and final production checks; record the exact release commit/image and attributable approvals |

## Concrete review materials already prepared

- `password-recovery.md`: encrypted outbox, TLS worker configuration, expiry/replay,
  session revocation, real-provider verification and delivery semantics.
- `production-runbook.md`: environment, migration, rollout, monitoring and rollback.
- `production-privacy.md`: data-flow map and decisions requiring approval.
- `release-approval.example.json`: attributed evidence fields for the exact release.
- `evaluation-results/reviewer-packet_2026-11-18.json`: 23 synthetic scenarios with
  expected engineering labels and blank expert review/correction fields.
- `evaluation-results/`: measured local model/embedding/container/load evidence;
  local evidence does not substitute for target-host tests or specialist grading.

## Launch boundaries

Keep AI and student review production-disabled until their separate gates pass.
Password recovery can be enabled after SMTP/DNS/worker/recipient verification.
A deterministic-only pilot is a smaller release scope, not completion of the entire
AI platform plan. No qualified approval is inferred from a green unit test or an
owner-filled boolean. Final 100% means the target is deployed, verified, monitored
and approved for its actual scope—not just that the repository compiles.
