# Step 14 — E2E testing and observability verification

Added a pinned Playwright runner/config and disposable full-stack fixture. The fixture
migrates/seeds an exact isolated schema, creates a synthetic verified student, starts
the real API and serves the production browser bundle. Only inference uses an explicit
synthetic local HTTP provider. Test requests use real cookie authentication. Cleanup
stops owned processes and drops only the fixture schema. No real-user test data is
written to the working public schema.

Browser journeys cover actual signup, creating a draft, manual answers, explicitly
confirming a durable AI proposal, generating and downloading immutable content after
live edits; saved AI pre-review, requesting/accepting human review, annotation,
finding feedback, summary/outcome completion and the owner's result; admin cloning,
adding a field, jurisdiction-validation failure/fix, expert approval and publication.
The first journey drives manual fields/UI and seeds only the AI proposal over the
real API; the review journey prepares its initial draft through real APIs. These are
hybrid setup/UI tests, not a claim that every API combination is browser-tested.

The suite caught and fixed non-submitting review buttons, added an explicit accessible
outcome label, and verified real production navigation. A synthetic desktop review
screenshot was visually inspected; mobile overflow is checked. No traces containing
contracts are retained by default. The existing fixed legal-text golden fixture and
all server integration suites remain in place. CI now installs Chromium, validates
synthetic dataset metadata and runs the browser suite after a same-origin build.

Observability from step 13 is admin-only, metadata-only and bounded by fixed label
names. The local load smoke records 12 generated snapshots at concurrency four;
it is not a production capacity certification. Backend metrics and inference queue
unit tests cover failure/timeout/overload boundaries; measured production SLOs and
alert thresholds require the target environment. No schema migration was needed.

The concurrent smoke exposed PostgreSQL serialization conflicts surfaced directly
as DriverAdapterError SQLSTATE 40001 at commit, rather than Prisma P2034. Transaction
retry handling now recognizes only documented serialization/deadlock SQLSTATEs,
adds bounded backoff and retries at most five times. Other failures are not retried;
exhaustion returns a conflict rather than inventing success. A focused regression
covers the actual adapter shape, and the 12-generation/concurrency-four smoke passes.
Final full-suite results are recorded in implementation-status.md.

The evaluation gate also fingerprints service/gateway/retrieval code, so changes
invalidate stale reports even without version-string edits. Optional saved structured
synthetic outputs support manual grading without storing hidden reasoning. The first
benchmark artifacts intentionally lack that new fingerprint and are not release evidence.

Final automated verification: 150 server tests including all isolated PostgreSQL
suites, 56 client tests and production build pass. The complete four-test browser
suite verifies the UI journeys and local load; evidence summary is linked from
implementation-status.md. Targeted lint has only the existing AuthContext fast-refresh
export warning. No legal golden text was changed.

The student directory now requires authentication and the production review policy
gate, and omits email addresses. Review selection needs only the profile identity,
name and academic information. This closes unnecessary directory exposure while
preserving the authenticated request form.

Final cleanup verification caught process-group shutdown interrupting the fixture's
own teardown. An independent Playwright global teardown now drops only the validated
UUID schema recorded in a private ignored manifest. The controller also handles an
already-exited API child without waiting indefinitely. Earlier synthetic schemas from
this delivery were removed; a fresh journey passed and zero remaining E2E schemas
and restore databases were verified. No public working data was removed.
