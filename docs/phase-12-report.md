# Step 12 — AI evaluation and model comparison

Added 23 synthetic scenarios, exact extraction/recommendation/category-anchor and
citation scoring, schema/allowlist checks, latency/throughput/loaded-memory telemetry,
version fingerprints and a fail-closed release checker. See [evaluation guide](ai-evaluation.md).

Changed files: server package scripts; evaluation dataset/metrics/runner/gate/tests;
optional numeric telemetry in the shared Ollama/gateway transport; synthetic report
artifacts; README and evaluation documentation. No migration, public API, frontend,
legal corpus or production model selection changed. Evaluation uses a synthetic
in-memory audit adapter and never reads customer agreements. No hidden reasoning or
raw model outputs are persisted.

Baseline was 141 server / 55 client tests plus build. New metric tests prove wrong
values, duplicates and invented keys cannot inflate precision, invalid schemas fail,
missing denominators stay null and fixture review status is explicit. Reports contain
actual local model measurements; no fake transport is represented as a benchmark.

Legal labels/semantic quality remain subject to specialist review. Engineering
thresholds (precision .95, recall .90, schema/anchors/citations 100%) are conservative
initial checks, not an approved legal risk policy. All fixtures are marked unreviewed,
so the release gate intentionally fails. The current small baseline also failed
engineering answer/anchor checks. No model was promoted. Additional candidate/model,
embedding and target-host benchmarks remain rollout prerequisites, rather than a
claim that a local comparison establishes production suitability.

Local comparison (23 cases each): llama3.2:3b had 100% schema validity, 0% transport
failure, 9.5% aggregate exact-label precision and 18.2% recall; gemma4:e4b had 100%
schema validity, 0% transport failure, 66.7% precision and 54.5% recall. These mix
feature-specific proxy labels and must not be read as legal accuracy. Median/p95
latency was 2.75/4.97 seconds for the baseline and 18.81/30.74 seconds for gemma.
Both failed the engineering release thresholds. The second model improved intake
exact-value precision but neither resolved the pre-review labels. Reports retain
feature-specific scores, measured token throughput and loaded model memory. The
configured default is unchanged. Three new metric regressions passed along with
the existing server regressions; the ongoing security branch verification also
passes. Frontend behavior was not changed by this evaluation delivery.
