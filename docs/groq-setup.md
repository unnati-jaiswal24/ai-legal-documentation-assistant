# Groq setup and hosting preparation

Groq runs the chat model remotely. The browser continues to call this project's
Express API; only the backend calls Groq. No Ollama process is needed when
`OLLAMA_EMBEDDING_MODEL` is empty. Database and keyword retrieval remain available;
the database migrations still require PostgreSQL with pgvector.

## 1. Create a key and configure the local server

Create a key at <https://console.groq.com/keys>. Edit `server/.env`, preserving the
existing database and authentication settings. Replace any existing entries with:

```dotenv
AI_ENABLED=true
AI_PROVIDER=groq
GROQ_API_KEY=your_private_key
GROQ_MODEL=openai/gpt-oss-20b
OLLAMA_EMBEDDING_MODEL=
AI_INTAKE_ENABLED=true
AI_CLAUSE_EXPLANATION_ENABLED=true
AI_CLAUSE_RECOMMENDATION_ENABLED=true
AI_PRE_REVIEW_ENABLED=true
AI_RAG_ENABLED=true
AI_GENERIC_EXPLANATIONS_ENABLED=true
AI_REPORT_GENERATION_ENABLED=true
```

Never put the key in `client/.env`, a `VITE_` variable, source code, a screenshot,
or chat. `server/.env` is ignored by Git. Do not replace an existing `.env` with an
example file: that would overwrite local database/authentication settings.

The initial model is configurable. Check the account's available models and
limits before switching; the chosen model must support Groq JSON-object output.
The transport includes the full application schema in the server-owned prompt and
requests JSON-object mode, then rejects
any response failing the server's strict schema, semantics or personal-data checks.
Live GPT-OSS checks rejected the application's schemas in JSON Schema mode; the
JSON-object path passed the same server validation. Reasoning text is excluded from
GPT-OSS responses.
Malformed/truncated answers are never accepted and failed requests are not retried
automatically or switched to another provider.

## 2. Check the connection, then try the application

From `server`:

```sh
npm run ai:check
```

This makes one small synthetic request through the real questionnaire feature.
It does not read documents, connect to the database, or print the API key or model
answer. A successful check reports `status: "ready"` and
`schemaAndSemanticChecksPassed: true`. It still consumes a little API quota.

Restart the backend with `npm run dev`. Start the client with `npm run dev` from
`client`. Open an existing agreement and try intake and clause explanations after
accepting the updated notice. Confirm suggestions explicitly before saving them.

For a broader synthetic comparison, from `server` run:

```sh
npm run ai:eval -- --provider groq --model openai/gpt-oss-20b --limit 2 --output ../evaluation-results/groq-smoke.json
```

This makes two requests and creates an unreviewed engineering report. A smoke check
does not establish legal quality. The existing full evaluation/release workflow
still applies to real-user production activation. Older reports are invalidated
when gateway/schema/prompt code changes.

## 3. Hosting layout

Use one Render web service for the Dockerfile in the repository root; it bundles
React and Express and uses same-origin `/api`, avoiding separate frontend hosting.
Use an external Neon PostgreSQL database with pgvector. Groq replaces the model
server; it does not host the application or its database.

Start from `.env.production.example` when configuring hosting environment variables.
The critical values are `AI_PROVIDER=groq`, the private `GROQ_API_KEY`, `GROQ_MODEL`,
the Neon `DATABASE_URL` (with TLS), a new random `JWT_SECRET`, the exact public HTTPS
`CLIENT_URL` without a trailing slash, and `TRUST_PROXY_HOPS=1` for Render's proxy.
Keep `OLLAMA_EMBEDDING_MODEL` empty. The production example leaves AI/features off
until activation; turn on the same feature flags listed above for the intended
deployment after checking its data, consent and outputs. Do not enable Gemini or
the Ollama Compose profile for this layout.

Apply tracked migrations once using `npm run db:migrate:deploy` from `server`
against the intended remote database before starting the deployed app. A new empty
database also needs roles, languages and appropriate template/source content.
The current `db:seed` is a development seed with fixed demo passwords; do not run
it unchanged against a publicly accessible deployment. Plan the initial data and
account provisioning before publishing; see `docs/production-runbook.md`.

Free-tier constraints:

- Render's free web service sleeps after 15 minutes without traffic and takes
  about a minute to wake. Its filesystem is ephemeral. Use Neon for persistent
  database data, rather than Render's expiring free PostgreSQL trial.
- Neon has storage and compute limits; pgvector is supported.
- Groq applies account-wide request/token quotas. Multiple app users share the
  same API-key capacity. The application reports unavailable/rate-limited AI and
  leaves manual drafting available when a quota is reached.
- Password recovery uses an optional separate mail worker and email provider.
  It remains disabled unless that deployment is configured separately.

Official references (checked 2026-12-01):
[Groq structured output](https://console.groq.com/docs/structured-outputs),
[Groq quotas](https://console.groq.com/docs/rate-limits),
[Groq data handling](https://console.groq.com/docs/your-data),
[Render free services](https://render.com/docs/free),
[Neon plans](https://neon.com/pricing),
[Neon pgvector](https://neon.com/docs/extensions/pgvector).

## 4. GitHub handoff

The configured origin is
<https://github.com/raajpatre/ai-legal-documentation-assistant>.
Complete the local key check and application smoke test before committing and
pushing the integration. Review `git diff` and `git status --short`; only source,
tests, documentation and example configuration should be committed. Verify private
files remain ignored with `git check-ignore server/.env client/.env`.

Push the verified changes before connecting Render to the repository. Add all
hosting secrets directly in the hosting dashboard. Neither the key nor the local
database needs to be pushed to GitHub.
