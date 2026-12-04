# Synthetic AI evaluation

From server, run `npm run ai:eval -- --model llama3.2:3b --output ../evaluation-results/run.json`.
Only installed local Ollama models are called; production locality/cloud-model
checks apply. The runner shares the actual prompt registry, Zod schemas and audited
structured gateway, with a synthetic in-memory audit adapter. It never reads customer
contracts or writes production AiRun records. It evaluates model outputs directly;
it does not pretend to exercise all feature-specific retrieval/preprocessing.

The 23 engineering-authored cases cover intake (fixed fee, hourly, milestones,
deposits, revisions, deadline, IP, portfolio, confidentiality, termination, expenses
and instruction injection), optional-clause recommendations, clause-only explanations
and seeded pre-review contradictions/ambiguities. Fixtures are explicitly unreviewed.
Expected text values require exact matches; matching categories/anchors is a proxy,
not semantic judgment. Empty denominator metrics are null, not perfect accuracy.

Reports retain case IDs, scores, error codes, prompt/schema/dataset hashes, model,
latency, token throughput and loaded-model bytes. Raw model responses, thought traces
and customer content are not stored. Tokens/sec is generation tokens divided by
Ollama's generation duration; loaded memory comes from /api/ps, not whole-system
peak usage. See [Ollama API](https://github.com/ollama/ollama/blob/main/docs/api.md).

Run `npm run ai:eval:gate -- ../evaluation-results/run.json`. The gate rejects partial
or stale reports, unreviewed labels, invalid schemas/IDs/citations, inadequate
precision/recall, and missing attributed human quality grading. Human grading must
record reviewedCases, reviewedBy, unsupportedLegalClaims and misleadingExplanations.
Changing JSON flags is not an approval workflow: curated fixtures/report changes
require review in Git. The checker is an engineering release input, not legal approval.
Semantic support, misleading omissions and genuinely out-of-scope refusals require
human grading; keyword/category matches cannot replace it. Feedback never enters
this dataset automatically. Update fixtures only after explicit curation approval.

Compare the same complete dataset and configuration across models. On this 16 GB M4,
installed llama3.2:3b and gemma4:e4b were selected for initial comparison. The roadmap's
qwen/other candidates require separate installation/benchmarking; no production
winner is inferred from their size or reputation. Do not load concurrent models for
throughput comparisons. Re-run on the actual private inference host before release,
including embedding relevance, memory peaks, concurrent load and timeout behavior.
The existing configuration default is unchanged. Local benchmark outputs are
engineering evidence only and cannot satisfy the pending specialist review gate.

The runner also fingerprints AI service/gateway/retrieval code. A source change
invalidates older reports, even when prompt/schema version strings did not change.
The initial benchmark artifacts predate that fingerprint and intentionally fail the
new freshness gate. To retain structured synthetic outputs for manual grading, pass
--save-synthetic-outputs explicitly. This applies only to the hardcoded synthetic
dataset, never customer documents; hidden reasoning is not stored.
