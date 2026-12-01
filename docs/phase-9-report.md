# Step 9 — Optional-clause recommendations

Implemented roadmap sections 35–36: advisory recommendations restricted to the
owned draft's eligible approved optional clauses. Deterministic effects and explicit
human choices remain authoritative. No migration or legal corpus change was needed.

Changed files: clauseRecommendationService.js, recommendationSchema.js and the
versioned prompt registry; aiRoutes.js; complete template-state loading in
templateEngine.js; ClauseRecommendations.jsx, ClauseChoices.jsx and Review.jsx;
service/HTTP/database and client tests; README and AI architecture documentation.

POST /api/ai/recommend-clauses accepts only draftId and explicit consent. Authentication,
ownership, existing rate limits, no-store, cancellation, master AI policy, local-only
inference and required AiRun metadata audit apply. No client fields, candidates,
provider or system prompt are accepted. The server loads saved draft context.

The allowlist contains only assigned optional clauses pinned to APPROVED versions
in an APPROVED template of an active document type. Clauses with draft custom-text
overrides are excluded so advice cannot endorse unreviewed replacement wording. Only rule effect OPTIONAL is
eligible for model advice. EXCLUDE, REQUIRE, MANDATORY and deterministic RECOMMEND
are excluded from the model's candidate legal wording; AI cannot contradict them.
TemplateClause's real composite identity is represented as "templateId:clauseId".
Unknown/cross-template/duplicate IDs and unknown/duplicate/empty evidence keys reject
the entire output. Clause IDs returned to the client are mapped by the server.

Evidence comes from valid saved trusted answer rows. Unconfirmed AI values, missing/
invalid values, unsaved edits and template defaults are not sent as accepted facts.
Legacy accepted manual-source rows retain the existing trust policy; their historical
entry method is not reconstructed. Name/email/phone/address/identity/account fields
are omitted. Common identifier patterns in remaining input block the call. This is
heuristic minimization, not anonymization: free text can still contain names. Template
state lists are not represented as a confirmed user jurisdiction. The prompt forbids
inferring one, inventing facts or claiming legal necessity/validity. Selected URL/
statute/validity assertion patterns reject output; this is not semantic proof.

Output includes recommended boolean, reason, evidenceFieldKeys and confidence.
Confidence is not displayed as calibrated accuracy. Empty results are valid when
there are no eligible clauses/evidence. No recommendation writes DraftClause,
answers, workflow state, reviewed legal wording or snapshots. AiRun records metadata
and allowed version IDs without persisting raw model recommendations/outputJson.

The Review page adds a separate request-consent checkbox and suggestion cards. An
Include clause / Don't include action changes local choices only. Save clause choices
uses the existing authenticated owned endpoint to persist the user's selection.
Unsaved choices continue to block validation/continuation. Rule effects are checked
again by the UI and deterministic server assembly/validation; recommendations never
bypass final generation checks. Draft-specific keys prevent prior selection/result
state from carrying into another opened draft. Manual choice remains available when
AI is absent. There is no implicit demo/provider fallback.

Verification: baseline 123 server / 51 client tests; final 128 server / 52 client
passing, including all database suites, plus production build, targeted lint and Git
whitespace checks. Tests cover candidate/evidence allowlists, no mutation, unknown/
duplicate IDs, identifier exclusion, deterministic precedence, archived pins, inactive
categories, unconfirmed input, ownership/injected context, audited actual inference,
explicit database selection and consent-gated UI rendering. Existing generation,
approval, field provenance, retrieval and snapshot regressions pass.

Browser verification used real frontend/API/authentication and a disposable DB with
an explicit local HTTP model fixture. Prepared one saved fee answer, requested advice
through the consented UI, and verified the optional clause remained unchecked with
zero saved selections. Include clause checked it locally while saved selections stayed
empty and validation was disabled. Save clause choices then persisted isIncluded=true.
Screenshot /tmp/saraldocs-phase9-recommendation.png was visually inspected. Runtime
errors were empty. Browser/fixture services were stopped and its exact schema dropped;
no synthetic records entered the working DB. No live model-quality claim is made.

Limitations: evidence-key membership does not establish that a reason logically follows
from those facts. Model relevance/accuracy needs later evaluation; the fixture's advice
is deliberately synthetic. Recommendations are ephemeral and describe saved facts at
request time, not a transactional reservation. Other-tab answer changes can make advice
stale; final current rules still govern generation. Users should request fresh advice
after editing facts. No durable recommendation history, selection-origin receipt,
calibrated confidence or legal approval is introduced. Oversized/private contexts fail
closed rather than silently omitting facts. Existing manual selection persistence
remains separate from AI output. No jurisdiction or legal governance policy was invented.

Next: bounded AI pre-review, advisory only, tied to immutable document versions and
separate from deterministic validation/human review authority.
