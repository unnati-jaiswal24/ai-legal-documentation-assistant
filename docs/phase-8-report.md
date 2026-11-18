# Step 8 — Grounded clause explanations

Replaced free-form single-clause explanations with versioned structured summaries,
practical effects, things to check and validated source IDs. The server retrieves
frozen direct ClauseVersionSource context from the owned draft's pinned version.
The approved clause itself has stable ID CV<version>; source excerpts have stable
CV<version>:S<section> IDs. These are version-bound source references, independent
of a derived index's availability. No speculative search expansion or inferred
jurisdiction is needed for this direct-source explanation path.

Changed files: clauseSourceRetriever.js, explanationService.js, explanationSchema.js,
promptRegistry.js and aiRoutes.js; GroundedExplanation.jsx and the explanation panel;
server grounding/integration/gateway tests, client rendering test and documentation.
No migration or new legal material was required. The shared gateway still enforces
consent, ownership, PII, input/output limits, required audit and local-only inference.
Prompt clause-explanation:v3 / schema clause-explanation-output:v2 replace the prior
single-clause output. API explanation/keyTakeaways aliases remain for compatibility.

Each response must cite its exact clause and, when provided, at least one frozen
legal source. Unknown/duplicate/empty IDs, wrong clause identity and selected validity,
URL or inline-citation patterns reject the whole output. Source metadata/text returned
to the browser comes only from server context, never model-authored citations. Audit
metadata records the supplied version-bound IDs. Frozen historical pins remain usable
for existing drafts; this does not reapprove archived material for new templates.

When a reviewed clause has no nonempty legal excerpt, the response carries basis
clause_only and the UI explicitly discloses this limitation. Malformed sources fail
closed. The model is instructed to explain wording only, avoid legal validity claims,
leave placeholders unfilled, and not assess custom edits. Responses are advisory and
do not affect fields, provenance, rules, approvals, snapshots or document generation.

The panel renders prose as escaped text, with separate practical/check sections and
expandable cited source text. It distinguishes the current draft preview from the
reviewed source wording used by AI; personal answers/custom edits are not represented
as reviewed merely because they appear in preview. Existing mock-only considerations
remain development behavior and cannot substitute for a production failure.

Verification: baseline 120 server / 50 client tests; final 123 server / 51 client
passing, including all disposable database tests. Client build, targeted lint and
whitespace checks passed. Tests cover exact citation/audit bindings, missing statutes,
malformed context, unsupported IDs/claims/URLs, safe rendering and existing ownership,
source selection, snapshot and provenance regressions. One unchanged HTTP consent test transiently returned 401 instead of 400; the
complete suite passed on rerun without a server change. Its cause was not established.
No model download or live inference-quality evaluation was performed.

Browser verification used real frontend/API/authentication, an isolated seeded DB
and a controlled local HTTP model. Opening an owned preview explanation displayed
summary, practical effect, checks and both the reviewed clause and actual frozen
statutory excerpt source cards. No runtime browser errors were observed; screenshot
/tmp/saraldocs-phase8-grounded.png was visually inspected. The browser and fixture
services were stopped and the disposable schema removed. No synthetic published
material entered the working database.

Limitations: citation membership is not proof that every prose claim follows from
the source. Pattern checks are conservative safeguards, not complete semantic/legal
verification; the model may still misinterpret valid source material. Long contexts
fail the shared bound instead of silently dropping text. Formal quality evaluation,
additional approved retrieval expansion and persisted explanation history remain
future work. No legal validity or production-readiness claim is made.

Next: optional-clause recommendation, constrained by deterministic rules and explicit
user selection. Preserve the source/provenance and legal-generation boundaries.
