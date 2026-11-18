# Step 11 — Version-bound human review and lifecycle

Baseline: 133 server / 54 client tests and client build passed. Human reviews now
reference an owned, integrity-verified latest immutable DocumentVersion and hash.
Legacy requests remain listed but cannot be silently attached to current content.

Changed: additive Prisma review migration/schema; centralized draft state service;
review workflow service/router; generation/answer/clause mutation gates; durable
pre-review result storage; real review history/request/workspace React pages and
navigation; failure-transparent client review API/services; database and client tests.

## Storage and API

Migration `202611180010_version_reviews` adds nullable version/hash/outcome to
ReviewRequest, separate PreReviewResult, ReviewAnnotation and AiFeedback tables,
an immutable request-identity trigger and one-active-version-review-per-draft index.
It was applied locally. Existing requests are not backfilled with invented history.
Run server db:generate and db:migrate:deploy before deploying. Referenced versions
cannot be deleted before their reviews; retention/deletion policy remains an owner
and legal decision. No approved clause or snapshot is rewritten.

POST /api/review-requests requires versionNo and owned draftId (documentId alias
remains supported), description and optional verified studentId. The title/hash
come from the server snapshot. GET /api/review-requests lists owned/assigned work;
unassigned verified candidates see only invitation metadata. GET /:id returns
saved content only to the owner and verified assigned student. PUT /:id allows
pending → accepted/rejected and accepted → completed with required summary/outcome.
Only a verified LAW_STUDENT profile can act, and self-review is rejected.

POST /:id/annotations validates saved clause anchors and comment/issue/question/
suggested-change types. Suggested text is separate feedback, never legal wording.
POST /:id/feedback validates a stored finding/run belonging to the exact version
and owner. Decisions are ACCEPTED/REJECTED/PARTIALLY_CORRECT/EDITED. Evaluation
approval is always false; feedback does not enter retrieval, prompts or training.

Pre-review now retains validated structured findings/cited context in a separate
access-controlled result record; AiRun still contains metadata without raw prompts
or outputJson. Consent discloses storage and sharing with the assigned reviewer.
History reads return up to 10 newest results for this version. Review summaries,
annotations and feedback are intentionally retained product data, not debug logs.

## Lifecycle and frontend

The draft state service controls generation/review/finalization transitions.
Active reviews lock answer and clause edits and new generation. Serializable
transactions serialize competing acceptance, annotate/complete and generation
operations; audit failure rolls back workflow changes and counts. Completion never
means legal approval. CHANGES_REQUESTED allows subsequent edits/new generation.
An owner can explicitly finalize only the latest version with a completed REVIEWED
human review. Finalization locks further changes and is not a digital signature.

/reviews lists real work; /reviews/:id shows saved clauses, annotations, persisted
AI findings, feedback and a summary/outcome form. Generated versions link to the
version-specific request form. Existing dashboard review sections use real history;
services no longer fabricate successful actions or mock history on network failures.
Manual human review continues with no AI result. The API and UI disclose educational
student feedback. Professional supervision policy has not been invented.

## Verification and limitations

Regression tests exercise ownership, exact version binding, reviewer verification,
metadata-only unassigned invitations, concurrent acceptance, edit/generation locks,
invalid anchors, isolated feedback, immutable identity, transactional audit rollback,
completion counts and finalized-document locks. Client tests cover failure-transparent
review requests and the existing consent/citation display. Manual path: generate a
version, view it, request review, sign in as a verified assigned student, accept,
annotate/respond, complete with an outcome, then inspect/finalize as owner.

No student-supervision, legal approval, retention or training consent policy is
inferred. Existing mock dashboard analytics/profile datasets are not a production
source of truth. Real-user rollout must remain gated pending the decisions in the
production readiness checklist. Next: synthetic AI evaluation and model comparison.

Final automated verification: 141 server tests with all DB suites enabled, 55 client
tests, production build and Git whitespace checks passed. Targeted lint reports
only existing unused lazy-page declarations in AppRoutes; no new lint warning.
Full browser journeys will be covered in the E2E delivery rather than claimed here.
