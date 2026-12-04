# SaralDocs — Production AI & Template Platform Implementation Plan

## 0. Purpose of this document

This document is the implementation specification for evolving the existing SaralDocs codebase into a production-grade legal-document platform with:

- reusable and administratively manageable legal templates;
- deterministic contract generation;
- immutable document versions;
- locally hosted AI;
- grounded legal retrieval;
- AI-assisted intake;
- AI-assisted optional clause recommendation;
- AI-assisted plain-language explanation;
- AI-assisted pre-review;
- law-student/human review;
- legal-source traceability;
- auditability;
- production security controls;
- a model-evaluation framework.

Do not redesign SaralDocs as a generic AI chatbot.

Do not replace the existing modular-monolith architecture unless a specific requirement below requires it.

Do not put an LLM inside the final legal document assembly path.

The target architecture is:

```text
USER
 │
 ▼
React application
 │
 ├────────────── deterministic form input
 │
 └────────────── bounded AI assistance
                         │
                         ▼
                 AI subsystem
                 ├─ intake
                 ├─ retrieval
                 ├─ recommendation
                 ├─ explanation
                 └─ pre-review
                         │
                    suggestions only
                         │
                         ▼
              DETERMINISTIC LEGAL CORE
              ├─ template rules
              ├─ validation
              ├─ clause selection state
              ├─ template assembly
              ├─ immutable snapshot
              └─ document generation
                         │
                         ▼
                    HUMAN REVIEW
                         │
                         ▼
                    FINAL DOCUMENT
```

---

# 1. Non-negotiable architecture rules

Codex must preserve these invariants throughout the implementation.

### Rule 1 — AI must never generate final contract legal text

AI may:

- understand user messages;
- extract structured values;
- explain approved clauses;
- recommend approved optional clauses;
- retrieve approved legal sources;
- identify possible inconsistencies;
- produce pre-review observations.

AI must not:

- create new legal clauses for a user's final agreement;
- silently rewrite approved clause language;
- modify `legalText`;
- invent statutes;
- invent legal citations;
- automatically approve a contract;
- automatically publish a template;
- automatically approve legal content.

`templateEngine.js` remains the final authority for assembling agreements.

---

### Rule 2 — `validationService.js` remains deterministic

LLM output must never determine whether a contract passes required validation.

AI findings are supplementary.

Hard requirements must live in deterministic code or deterministic template rules.

---

### Rule 3 — Approved legal material must be immutable

An approved template cannot be edited in place.

An approved clause version cannot be edited in place.

Changes create a new version.

Old documents must continue rendering exactly as they originally rendered even after templates or clauses are updated.

---

### Rule 4 — AI suggestions require confirmation

An AI-extracted value cannot silently become authoritative contract data.

AI may propose:

```json
{
  "fieldKey": "fee_amount",
  "value": "80000",
  "confidence": 0.96
}
```

But the user must confirm the value.

The same applies to optional clause recommendations.

---

### Rule 5 — Legal knowledge comes from approved data, not model memory

The conceptual rule is:

```text
LLM = language/reasoning layer
Database = legal knowledge layer
Deterministic code = legal workflow/control layer
Human reviewer = final review layer
```

The model must not be treated as a legal database.

---

### Rule 6 — No external AI dependency in production

The production legal-document path must work without Gemini or another external LLM provider.

Existing Gemini-dependent functionality must either:

1. be converted to the local AI provider; or
2. be disabled in production.

Do not send agreement content to cloud AI APIs.

---

# 2. Development workflow Codex must follow

Do not attempt this implementation in a single change.

Each phase below should be implemented separately.

For every phase:

1. inspect the relevant existing code before changing it;
2. run the current server and client tests;
3. record the baseline;
4. implement the smallest coherent change;
5. add migrations if required;
6. add tests;
7. run the entire test suite;
8. update documentation;
9. report changed files;
10. explain any assumptions or deviations.

Do not delete working code merely to make the architecture cleaner.

Prefer additive migrations.

Do not rename existing database tables unless essential.

Do not drop existing production-compatible fields.

Where this document proposes a table or field name, first inspect the Prisma schema and adapt naming to existing conventions.

---

# 3. Phase 0 — Baseline and safety checkpoint

Before feature work, inspect:

```text
server/prisma/schema.prisma

server/src/services/templateEngine.js
server/src/services/validationService.js
server/src/services/documentExportService.js
server/src/services/aiService.js
server/src/services/reportService.js

server/src/config/aiConfig.js

server/src/routes/aiRoutes.js
server/src/routes/draftRoutes.js
server/src/routes/templateRoutes.js
server/src/routes/reviewRoutes.js

client/src/api/ai/*
client/src/pages/FillQuestions.jsx
client/src/pages/DocumentDetails.jsx
client/src/pages/LegalReview.jsx
client/src/pages/AdminDashboard.jsx
```

Run:

```bash
npm test
```

in both projects using the project's actual package scripts.

Also run:

```bash
npm run build
```

for the client.

Create:

```text
docs/current-architecture.md
docs/ai-architecture.md
docs/template-authoring.md
docs/document-lifecycle.md
```

Do not change application behavior in Phase 0.

### Phase 0 acceptance criteria

All existing tests still pass.

The application builds.

The current schema and flows are documented.

No existing behavior changes.

---

# 4. Phase 1 — Make generated documents immutable and reproducible

This comes before the admin template editor.

Currently documents can be regenerated using whatever template/clause data exists at download time.

That is unsafe once templates become editable.

Every generated version must instead become an immutable snapshot.

## 4.1 Extend `DocumentVersion`

Add fields equivalent to:

```text
contentText
contentJson
contentHash
templateId
templateVersionNo
generatedByUserId
```

Exact types should follow Prisma conventions.

`contentJson` should capture at least:

```json
{
  "schemaVersion": 1,
  "draftId": "...",
  "template": {
    "templateId": 1,
    "versionNo": 1,
    "documentType": "Freelance Service Agreement"
  },
  "language": "en",
  "fields": {
    "client_name": "Example Client",
    "fee_amount": "80000"
  },
  "clauses": [
    {
      "templateClauseId": 123,
      "clauseId": 4,
      "clauseCode": "FEES_AND_PAYMENT",
      "title": "Fees and Payment",
      "legalText": "...",
      "sourceIds": []
    }
  ],
  "generatedAt": "..."
}
```

Do not rely on current template data when downloading an old document.

---

## 4.2 Change generation flow

Old:

```text
download
→ assemble current agreement again
→ PDF
```

New:

```text
generate agreement
→ assemble once
→ store immutable content snapshot
→ hash snapshot
→ create DocumentVersion

later:

download version
→ load DocumentVersion snapshot
→ render snapshot to PDF
```

Use SHA-256 for the snapshot content hash.

The same version should always produce the same legal text.

---

## 4.3 Separate assembly from rendering

Refactor carefully so that:

```text
templateEngine
        │
        ▼
AgreementSnapshot
        │
        ├────► stored in DocumentVersion
        │
        ├────► browser preview
        │
        └────► PDF renderer
```

`documentExportService` should render an existing snapshot.

It must not query current clause text when downloading an existing version.

---

## 4.4 Tests

Add tests proving:

- generating a version stores its complete snapshot;
- changing underlying template data after generation does not change the old version;
- downloading version 1 after template changes produces version 1 text;
- snapshot hashes are stable;
- unauthorized users cannot retrieve another user's version.

This phase is a release blocker.

---

# 5. Phase 2 — Create a real legal clause versioning system

The current logical `Clause` should remain the stable clause identity.

Add versions beneath it.

Target concept:

```text
Clause
  clauseCode = FEES_AND_PAYMENT
       │
       ├── ClauseVersion 1
       │      ├─ English text
       │      └─ legal sources
       │
       └── ClauseVersion 2
              ├─ English text
              └─ legal sources
```

## 5.1 Proposed tables

Add equivalent models:

```text
ClauseVersion
ClauseVersionText
ClauseVersionSource
```

Suggested `ClauseVersion` properties:

```text
id
clauseId
versionNo
status
createdBy
createdAt
approvedBy
approvedAt
changeSummary
```

Statuses:

```text
DRAFT
APPROVED
ARCHIVED
```

`ClauseVersionText`:

```text
clauseVersionId
languageCode
title
legalText
plainText
```

`ClauseVersionSource`:

```text
clauseVersionId
actSectionId
note
```

---

## 5.2 Backfill existing clauses

Create version `1` from every existing clause.

Copy existing:

```text
ClauseText
ClauseSource
```

into the new version records.

Update existing `TemplateClause` records to reference the corresponding approved clause version.

Add a nullable `clauseVersionId` first.

Perform the backfill.

Only after data integrity is verified should application logic require the version reference.

Do not break existing production data.

---

## 5.3 Immutability

Approved clause versions cannot be edited.

Editing an approved clause should create:

```text
ClauseVersion N+1
status = DRAFT
```

The old version remains available forever while referenced by templates/documents.

---

# 6. Phase 3 — Build the Admin Template Studio

The current seed-script approach must no longer be the primary way to add agreement types.

Admins should be able to construct templates using the application.

Create an admin area:

```text
/admin/document-types
/admin/templates
/admin/templates/:id
/admin/clauses
/admin/clauses/:id
```

Reuse existing styling rather than introducing a completely different UI library.

---

# 7. Admin Template Studio — workflow

Creating a new agreement should follow:

```text
Create document type
        ↓
Create template DRAFT
        ↓
Configure metadata
        ↓
Add fields
        ↓
Select approved clauses
        ↓
Configure optional/mandatory status
        ↓
Configure deterministic rules
        ↓
Configure jurisdictions
        ↓
Preview with sample values
        ↓
Run template validator
        ↓
Submit for legal review
        ↓
Expert approval
        ↓
Publish template
```

Publishing must not occur directly from an incomplete template.

---

# 8. Admin document-type management

Implement admin APIs equivalent to:

```text
GET    /api/admin/document-types
POST   /api/admin/document-types
PATCH  /api/admin/document-types/:id
```

Do not hard-delete document types that have templates or drafts.

Prefer:

```text
active = true / false
```

If schema modification is appropriate, add a stable `slug` or `code`.

Example:

```text
FREELANCE_SERVICE_AGREEMENT
NDA
CONSULTING_AGREEMENT
DESIGN_SERVICES_AGREEMENT
SOFTWARE_DEVELOPMENT_AGREEMENT
```

The visible title can change.

The stable code should not.

---

# 9. Admin template management APIs

Implement admin routes approximately equivalent to:

```text
GET    /api/admin/templates
POST   /api/admin/templates
GET    /api/admin/templates/:id
PATCH  /api/admin/templates/:id

POST   /api/admin/templates/:id/new-version
POST   /api/admin/templates/:id/clone

POST   /api/admin/templates/:id/validate
POST   /api/admin/templates/:id/preview

POST   /api/admin/templates/:id/submit-review
POST   /api/admin/templates/:id/publish
POST   /api/admin/templates/:id/archive
```

An `APPROVED` template cannot accept ordinary PATCH requests.

`new-version` should clone:

- template metadata;
- fields;
- field options;
- clause assignments;
- clause ordering;
- rules;
- jurisdiction configuration.

The clone becomes:

```text
versionNo = previous + 1
status = DRAFT
```

---

# 10. Template fields UI

Admins must be able to add fields without writing database seed code.

Field editor should support at minimum:

```text
field key
label
help text
data type
required
display order
placeholder
default value
```

Supported data types should initially include:

```text
text
textarea
number
amount
date
boolean
select
```

Add a `TemplateFieldOption` model for select fields.

For example:

```text
payment_frequency:
  - milestone
  - weekly
  - monthly
  - completion
```

Field keys must be unique within a template.

Field keys must be machine-safe.

Example:

```text
client_name
project_description
fee_amount
payment_days
included_revisions
```

---

# 11. Clause library admin UI

Admins should be able to browse reusable logical clauses.

Display:

```text
clause code
current approved version
title
status
languages
legal sources
templates using clause
```

Creating/editing legal language should create a DRAFT clause version.

Do not overwrite an approved version.

Template authors should select:

```text
Clause
+
Approved ClauseVersion
```

rather than copying legal language manually.

---

# 12. Template clause editor

Template editor should support:

```text
clause
clause version
position
mandatory / optional
```

Provide reorder controls.

Drag-and-drop is optional; simple move-up/move-down controls are acceptable initially if they are reliable and accessible.

---

# 13. Deterministic template rule engine

The system currently only knows whether a clause is optional.

Add deterministic rules.

Create something equivalent to:

```text
TemplateRule
```

Properties:

```text
id
templateId
name
effect
conditionJson
targetClauseId / targetTemplateClauseId
message
priority
enabled
```

Supported effects:

```text
REQUIRE_CLAUSE
RECOMMEND_CLAUSE
EXCLUDE_CLAUSE
WARNING
```

Example:

```json
{
  "effect": "RECOMMEND_CLAUSE",
  "targetClauseCode": "CONFIDENTIALITY",
  "condition": {
    "field": "handles_confidential_information",
    "operator": "eq",
    "value": true
  }
}
```

Supported operators:

```text
eq
neq
gt
gte
lt
lte
in
present
not_present
contains
```

Server-side architecture should allow future:

```text
all
any
not
```

groups.

The first admin UI may expose simple conditions while the backend rule representation remains extensible.

---

# 14. Rule precedence

Use this precedence:

```text
EXCLUDE
   >
REQUIRE
   >
deterministic RECOMMEND
   >
AI recommendation
```

AI may never override deterministic exclusion.

AI may never remove a required clause.

AI may never change mandatory clauses.

`validationService` should block generation if:

- a required conditional clause is missing;
- an excluded clause is selected;
- mandatory fields are missing;
- unresolved template placeholders remain.

---

# 15. Template validator

Create:

```text
server/src/services/templateValidationService.js
```

A template cannot be published unless validation succeeds.

Check:

- document type exists;
- version number valid;
- at least one jurisdiction configured;
- no duplicate field keys;
- field configuration valid;
- all clause positions unique;
- all clause versions approved;
- mandatory clauses present;
- all `{{field_key}}` placeholders refer to existing fields;
- no unused invalid placeholders;
- rule fields exist;
- rule clause targets exist;
- source requirements satisfied;
- preview can assemble successfully.

Return:

```json
{
  "valid": false,
  "errors": [],
  "warnings": []
}
```

Publishing must require `valid === true`.

---

# 16. Legal approval before template publishing

Use the existing expert/template-review concepts where possible.

Do not assume an admin is legally qualified merely because they have ADMIN access.

The workflow should support:

```text
ADMIN creates template
        ↓
template status DRAFT
        ↓
legal reviewer/expert reviews
        ↓
approval recorded
        ↓
ADMIN publishes
```

Production publishing must require the configured legal-review policy.

Do not hardcode a policy that has not been approved by the product's legal counsel.

---

# 17. Template preview

Admin must be able to provide sample field values and preview the exact assembled agreement before publishing.

Use the same deterministic `templateEngine`.

Do not create a separate preview implementation.

The point of preview is to exercise the real production assembly path.

---

# 18. Template import/export

Implement a versioned JSON format.

Example:

```json
{
  "schemaVersion": 1,
  "documentType": {
    "code": "FREELANCE_SERVICE_AGREEMENT",
    "name": "Freelance Service Agreement"
  },
  "template": {
    "versionNo": 2,
    "languageCode": "en",
    "jurisdictions": ["KA", "MH"]
  },
  "fields": [
    {
      "fieldKey": "client_name",
      "dataType": "text",
      "required": true,
      "displayOrder": 1
    }
  ],
  "clauses": [
    {
      "clauseCode": "PARTIES_PREAMBLE",
      "clauseVersion": 1,
      "position": 1,
      "optional": false
    }
  ],
  "rules": []
}
```

Endpoints:

```text
GET  /api/admin/templates/:id/export
POST /api/admin/templates/import
```

Import must always create a DRAFT.

Import must never directly publish legal content.

Validate imported JSON with Zod.

This feature is important because it allows templates to be authored, backed up, reviewed and transferred without editing seed scripts.

---

# 19. Phase 4 — Refactor AI into a bounded subsystem

Do not leave every AI function in one growing `aiService.js`.

Gradually move toward:

```text
server/src/ai/

├── gateway/
│   └── ollamaGateway.js
│
├── config/
│   └── modelConfig.js
│
├── prompts/
│   ├── promptRegistry.js
│   ├── intakePrompt.js
│   ├── clauseExplanationPrompt.js
│   ├── clauseRecommendationPrompt.js
│   └── preReviewPrompt.js
│
├── schemas/
│   ├── intakeSchema.js
│   ├── explanationSchema.js
│   ├── recommendationSchema.js
│   └── preReviewSchema.js
│
├── services/
│   ├── intakeService.js
│   ├── clauseExplanationService.js
│   ├── clauseRecommendationService.js
│   └── preReviewService.js
│
├── retrieval/
│   ├── legalRetriever.js
│   ├── clauseSourceRetriever.js
│   └── vectorRetriever.js
│
├── guards/
│   ├── piiGuard.js
│   ├── scopeGuard.js
│   └── outputGuard.js
│
└── evaluation/
```

Do not create "agents".

These are deterministic service calls surrounding one or more model invocations.

---

# 20. Ollama gateway

All LLM requests must go through one gateway.

Responsibilities:

```text
model selection
timeout
abort support
structured-output format
temperature
context settings
logging metadata
retry rules
health checks
error mapping
```

Environment configuration:

```text
OLLAMA_BASE_URL
OLLAMA_CHAT_MODEL
OLLAMA_EMBEDDING_MODEL

AI_REQUEST_TIMEOUT_MS
AI_MAX_INPUT_CHARS
AI_MAX_HISTORY_MESSAGES
AI_ENABLED
```

Do not hard-code model names inside feature services.

---

# 21. Replace generic JSON mode with JSON Schema structured output

Each AI feature must define a Zod schema.

Generate or manually define the corresponding JSON schema.

Pass it to Ollama's structured-output `format`.

Then validate the returned object with Zod again.

Flow:

```text
Model
 ↓
JSON-schema-constrained output
 ↓
JSON parse
 ↓
Zod validation
 ↓
semantic validation
 ↓
application
```

A syntactically correct JSON response is not enough.

---

# 22. Prompt registry and versioning

Every production prompt must have a version.

Example:

```text
intake:v2
clause-explanation:v3
clause-recommendation:v1
pre-review:v1
```

`promptRegistry.js` should be the only source of production prompt definitions.

Never accept a system prompt from the client.

Record prompt version with AI run metadata.

---

# 23. AI run audit model

Add an `AiRun` or equivalent model.

Store metadata such as:

```text
id
feature
userId
draftId
modelName
promptVersion
schemaVersion
status
durationMs
inputHash
retrievedSourceIds
outputJson
errorCode
createdAt
```

Do not automatically store raw user prompts containing sensitive information merely for debugging.

Keep production logs minimal.

If AI outputs need to be persisted for product functionality, persist the structured output with proper access controls.

---

# 24. AI field suggestions must become explicit suggestions

Currently intake AI can populate fields.

Change the model to return:

```json
{
  "fieldSuggestions": [
    {
      "fieldKey": "fee_amount",
      "value": "80000",
      "confidence": 0.95,
      "evidence": "The user said ₹80,000."
    }
  ],
  "missingFieldKeys": [
    "payment_days"
  ],
  "nextQuestion": "When should the remaining payment be due?"
}
```

Do not allow arbitrary field keys.

Server must:

1. load template fields;
2. construct an allowlist;
3. reject suggestions for unknown fields;
4. coerce values according to field type;
5. return suggestions.

The client should visually mark AI suggestions.

Suggested values must require confirmation.

---

# 25. Track field provenance

If feasible within the existing schema, add properties equivalent to:

```text
source
confirmedAt
```

for `DraftFieldValue`.

Possible sources:

```text
USER
AI_SUGGESTED
USER_CONFIRMED_AI
IMPORT
```

Required fields should not be treated as finalized when they remain unconfirmed AI suggestions.

`validationService` should enforce this before final generation.

---

# 26. Phase 5 — Build legal retrieval / RAG

Do not start RAG by dumping every record into embeddings.

Use the relational legal graph first.

Retrieval priority:

```text
1. Direct ClauseSource relationships
2. Exact metadata / jurisdiction relationships
3. Full-text search
4. Vector semantic search
```

Vector search is a fallback/expansion mechanism, not the sole legal retrieval mechanism.

---

# 27. Enable pgvector

Use PostgreSQL rather than introducing a separate vector database unless a measured scalability problem requires one.

Enable:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

Update local/staging/production database setup accordingly.

Do not silently assume every developer machine already has pgvector installed.

Add a startup/readiness check or explicit setup documentation.

---

# 28. Legal knowledge index

Add something equivalent to:

```text
LegalKnowledgeChunk
```

Suggested properties:

```text
id
sourceType
sourceId
jurisdictionCode
languageCode
content
contentHash
embedding
embeddingModel
approved
createdAt
updatedAt
```

Potential source types:

```text
ACT_SECTION
APPROVED_CLAUSE_VERSION
APPROVED_INTERNAL_GUIDANCE
```

Do not index:

- random AI responses;
- unapproved law-student comments;
- user contracts as generic legal knowledge;
- unverified internet content.

---

# 29. Chunking strategy

Prefer legal-native boundaries.

For statutes:

```text
one ActSection = one logical retrieval unit
```

For approved clauses:

```text
one ClauseVersion = one logical retrieval unit
```

Only split a source into multiple chunks when it is genuinely too large.

Each chunk must preserve its source identity.

---

# 30. Embedding service

Use Ollama's embedding endpoint.

Create:

```text
server/src/ai/retrieval/embeddingService.js
```

The embedding model must be configurable.

Start by benchmarking:

```text
mxbai-embed-large
qwen3-embedding
embeddinggemma-2
```

Do not change embedding models in production without rebuilding the index.

Store:

```text
embeddingModel
contentHash
```

so stale embeddings can be detected.

---

# 31. Knowledge indexing command

Add a CLI/script equivalent to:

```bash
npm run ai:index-knowledge
```

It should:

1. find approved legal sources;
2. normalize indexable text;
3. calculate content hash;
4. skip unchanged chunks;
5. embed changed/new chunks;
6. update vectors;
7. report counts.

Also support:

```bash
npm run ai:index-knowledge -- --rebuild
```

Production deployments should not automatically destroy/recreate an embedding index.

---

# 32. Hybrid legal retriever

Implement:

```text
legalRetriever.retrieve({
  query,
  jurisdiction,
  language,
  clauseIds,
  documentType,
  limit
})
```

Retrieval should filter legal material before similarity ranking wherever possible.

For example:

```text
jurisdiction = India / applicable state
approved = true
language = en
```

Then rank.

Do not mix unsupported jurisdictions merely because vector similarity is high.

---

# 33. Citation-safe generation

Every retrieved source gets a stable ID.

Prompt context should resemble:

```text
[SOURCE S1]
Act: ...
Section: ...
Text: ...

[SOURCE S2]
Clause: ...
Text: ...
```

AI output:

```json
{
  "explanation": "...",
  "sourceIds": ["S1", "S2"]
}
```

After generation, server must verify:

```text
every cited sourceId ∈ retrieved sourceIds
```

If the model cites an unknown source ID, reject or repair the response.

Never display invented source citations.

---

# 34. Phase 6 — Grounded clause explanation

Replace free-form model-memory explanations with:

```text
Clause
   ↓
direct ClauseVersionSource retrieval
   ↓
additional approved retrieval if necessary
   ↓
LLM
   ↓
structured explanation
```

Suggested output:

```json
{
  "summary": "...",
  "practicalEffect": "...",
  "thingsToCheck": [],
  "sourceIds": []
}
```

Do not let the feature claim legal validity.

If no approved legal source exists, the UI should disclose that the explanation is based only on the approved clause text and should avoid unsupported legal claims.

---

# 35. Phase 7 — AI optional clause recommendation

This is one of the highest-value AI features.

Input:

```text
structured confirmed draft fields
document type
jurisdiction
approved optional clauses for THIS template
deterministic rule results
```

Do not give the model access to unrelated clauses.

The model chooses from an allowlist.

Output:

```json
{
  "recommendations": [
    {
      "templateClauseId": 123,
      "recommended": true,
      "confidence": 0.88,
      "reason": "The project involves access to confidential client materials.",
      "evidenceFieldKeys": [
        "handles_confidential_information"
      ]
    }
  ]
}
```

Server must reject unknown `templateClauseId` values.

---

# 36. Clause selection safety

AI recommendation does not change `DraftClause.isIncluded`.

UI should show:

```text
Recommended by assistant

Confidentiality clause
Reason: ...

[Include clause]
[Don't include]
```

The user decides.

Store the user's choice.

Do not silently include clauses because an LLM recommended them.

Deterministic `REQUIRE_CLAUSE` rules are different and may enforce inclusion.

---

# 37. Phase 8 — AI pre-review

Add:

```text
POST /api/ai/drafts/:id/pre-review
```

or an equivalent route following project conventions.

The pipeline should be:

```text
Draft
 ↓
deterministic validation
 ↓
immutable generated version
 ↓
deterministic consistency checks
 ↓
approved legal retrieval
 ↓
LLM pre-review
 ↓
structured findings
```

AI pre-review must not modify the document.

---

# 38. Pre-review output schema

Example:

```json
{
  "findings": [
    {
      "id": "finding-1",
      "category": "INTERNAL_INCONSISTENCY",
      "severity": "WARNING",
      "clauseIds": [3, 7],
      "fieldKeys": ["payment_days"],
      "message": "...",
      "reviewQuestion": "...",
      "sourceIds": []
    }
  ]
}
```

Suggested categories:

```text
MISSING_INFORMATION
INTERNAL_INCONSISTENCY
AMBIGUOUS_TERM
PAYMENT
INTELLECTUAL_PROPERTY
TERMINATION
CONFIDENTIALITY
SCOPE
JURISDICTION
DRAFTING_CLARITY
```

Do not phrase findings as definitive legal judgments.

Prefer:

```text
"Review whether..."
"These provisions may be inconsistent..."
"This term may require clarification..."
```

rather than:

```text
"This contract is illegal."
"This clause is invalid."
```

---

# 39. Deterministic checks run before AI

Create deterministic checks for:

```text
unresolved placeholders
unconfirmed AI fields
invalid dates
missing required fields
duplicate clause inclusion
required/excluded rule violations
party-name inconsistencies
currency inconsistencies
obviously conflicting numeric fields
missing governing-law selection when required
unsupported jurisdiction
```

These checks should not consume LLM tokens.

---

# 40. Phase 9 — Fix review workflow and connect it to document versions

A review request must refer to a specific immutable `DocumentVersion`.

Add:

```text
ReviewRequest.documentVersionId
```

The reviewer must know exactly which document was reviewed.

Do not review an abstract mutable Draft.

---

# 41. Draft lifecycle

Centralize transitions.

Suggested conceptual states:

```text
IN_PROGRESS
      ↓
GENERATED
      ↓
REVIEW_PENDING
      ↓
UNDER_REVIEW
      ├────► CHANGES_REQUESTED
      │
      └────► REVIEWED
                  ↓
              FINALIZED
```

Do not allow arbitrary route handlers to assign statuses.

Create something like:

```text
draftStateService.js
```

with explicit permitted transitions.

Signing can be added later.

---

# 42. Review annotations

Add:

```text
ReviewAnnotation
```

Potential fields:

```text
id
reviewRequestId
documentVersionId
templateClauseId
clauseCode
annotationType
comment
suggestedText
status
createdBy
createdAt
```

Possible annotation types:

```text
COMMENT
ISSUE
SUGGESTED_CHANGE
QUESTION
```

Reviewers may suggest alternative wording.

Suggested wording must NOT automatically become approved clause text.

---

# 43. Reviewer experience

`LegalReview.jsx` should show:

```text
document
|
├── clauses
│    └── add comment / issue / suggested change
|
├── AI pre-review findings
│    ├── agree
│    ├── disagree
│    └── add comment
|
└── review summary
```

This provides feedback data without allowing AI to learn automatically from every reviewer action.

---

# 44. AI feedback model

Add:

```text
AiFeedback
```

Equivalent properties:

```text
aiRunId
reviewerUserId
findingId
decision
correctedData
approvedForEvaluation
createdAt
```

Decisions:

```text
ACCEPTED
REJECTED
PARTIALLY_CORRECT
EDITED
```

Do not use reviewer feedback automatically for model training.

Feedback becomes an evaluation/curation dataset only after explicit approval.

---

# 45. Do not implement self-learning

Never implement:

```text
reviewer corrected AI
→ automatically change prompt/database/model
```

Instead:

```text
reviewer correction
→ feedback store
→ human curation
→ evaluation dataset
→ measured prompt/model change
→ regression test
→ deployment
```

This prevents one incorrect reviewer from contaminating the system.

---

# 46. Phase 10 — Model selection and evaluation system

The current `llama3.2:3b` should become one candidate, not a permanent hard-coded dependency.

Model choice must be data-driven.

Create:

```text
server/src/ai/evaluation/
```

and a command such as:

```bash
npm run ai:eval -- --model qwen3.5:9b
```

---

# 47. Evaluation datasets

Create reviewed synthetic fixtures.

Do not start with real customer contracts.

Datasets should cover:

### Intake

Examples involving:

- fixed-fee projects;
- hourly projects;
- milestones;
- deposits;
- revisions;
- project deadlines;
- IP transfer;
- portfolio rights;
- confidential information;
- termination;
- expenses.

Expected output contains exact field values.

### Clause recommendations

Each scenario should contain expected:

```text
recommend
do not recommend
required by deterministic rule
excluded
```

labels.

### Clause explanations

Reviewers should label:

```text
factually supported
unsupported claim
misleading
missing key point
citation correct
citation incorrect
```

### Pre-review

Create documents containing intentionally seeded:

```text
date inconsistencies
payment contradictions
ambiguous deliverables
conflicting termination terms
IP inconsistencies
missing definitions
```

---

# 48. Model evaluation metrics

Measure separately:

```text
schema validity
field extraction precision
field extraction recall
false field invention rate
clause recommendation precision
clause recommendation recall
unsupported legal claim rate
citation correctness
pre-review finding precision
pre-review finding recall
out-of-scope refusal behavior
latency
memory usage
tokens/sec
failure rate
```

Legal features should optimize strongly for precision.

A confident wrong recommendation is generally more harmful than asking the user or reviewer to verify something.

---

# 49. Candidate models for the Mac M4

First determine unified memory:

```bash
system_profiler SPHardwareDataType | grep "Memory"
```

Then benchmark.

Recommended initial candidate set:

```text
llama3.2:3b      existing baseline
qwen3.5:9b       primary upgrade candidate
gemma3:12b       comparison candidate
gpt-oss:20b      higher-memory comparison candidate
```

If the Mac has significantly more unified memory, also test:

```text
qwen3.5:27b
```

Do not choose based solely on parameter count.

The production winner must perform best on SaralDocs evaluation data under acceptable latency.

---

# 50. Initial practical recommendation by memory

Use these only as benchmarking guidance.

### Around 16 GB unified memory

Start with:

```text
qwen3.5:9b
```

Keep context sizes controlled.

Also keep `llama3.2:3b` for baseline comparison.

### Around 24 GB

Benchmark:

```text
qwen3.5:9b
gemma3:12b
gpt-oss:20b
```

The 9B/12B models are likely to provide a better operational margin.

### 32 GB or more

Benchmark:

```text
qwen3.5:9b
gemma3:12b
gpt-oss:20b
qwen3.5:27b
```

Do not automatically use the largest model.

A smaller model that follows the structured schema more reliably may be preferable.

---

# 51. Recommended initial model strategy

Unless evaluation proves otherwise:

```text
CHAT / EXTRACTION / RECOMMENDATION:
qwen3.5:9b

EMBEDDINGS:
benchmark mxbai-embed-large and newer candidates

FALLBACK:
deterministic behavior, not cloud AI
```

Do not use one gigantic model merely because it is available.

The architecture must let the model be replaced through configuration.

---

# 52. Context management

Do not send the entire database or entire contract history to every prompt.

Each feature should receive the minimum required context.

Example:

```text
intake:
template field schema + recent conversation

clause recommendation:
confirmed fields + optional clause catalog

clause explanation:
one clause + directly linked sources

pre-review:
document snapshot + relevant retrieved sources
```

Do not use a 100K+ context merely because a model supports it.

---

# 53. No hidden model reasoning storage

Do not store chain-of-thought or internal model reasoning.

Only store useful structured outputs such as:

```text
recommendation
reason
source IDs
confidence
finding
```

---

# 54. Production inference architecture

The developer MacBook may be used for:

```text
development
evaluation
prompt testing
local integration tests
```

Do not design production availability around somebody's laptop.

Production should eventually use a dedicated private inference machine/node.

Conceptually:

```text
PUBLIC
  │
  ▼
Reverse proxy / HTTPS
  │
  ▼
Express application
  │
  ├──── PostgreSQL
  │
  └──── PRIVATE NETWORK ──── Ollama inference host
```

Ollama must not be exposed directly to the public internet.

Only the backend should be able to call it.

---

# 55. AI concurrency controls

A local model cannot safely accept unlimited simultaneous requests.

Implement:

```text
maximum concurrent inference requests
bounded waiting queue
request timeout
cancellation
overload response
```

Configuration example:

```text
AI_MAX_CONCURRENT_REQUESTS
AI_QUEUE_LIMIT
AI_REQUEST_TIMEOUT_MS
```

Do not let 50 simultaneous users create 50 unrestricted Ollama generations.

Measure the actual capacity before setting production values.

---

# 56. Long-running AI jobs

Interactive intake should remain synchronous where latency permits.

Potentially expensive tasks such as:

```text
full-document pre-review
large reports
knowledge indexing
```

should eventually support asynchronous jobs.

Avoid introducing Redis solely for architecture fashion.

If background processing is needed initially, consider a PostgreSQL-backed job model and a separate worker process within the existing repository.

Add Redis only if measured workload justifies it.

---

# 57. Phase 11 — Production security hardening

Before real-user release, address existing security architecture.

## Authentication

Prefer browser authentication using secure HttpOnly cookies.

Reconsider storing the same JWT in `localStorage`.

If bearer tokens remain necessary, clearly separate API-client authentication from browser-session authentication.

---

## CSRF

Add explicit CSRF protection or equivalent robust origin/token validation for state-changing cookie-authenticated requests.

Do not rely solely on assumptions around SameSite cookies.

---

## RBAC

Create reusable authorization middleware:

```text
requireRole("ADMIN")
requireRole("LAW_STUDENT")
requireAnyRole(...)
```

Reduce duplicated inline role checks.

Admin template APIs must require ADMIN.

Legal approval endpoints must require the configured legal-review role.

---

## Logging

Replace production `console.log/error` usage with structured logging.

Logs should include:

```text
request ID
route
status
duration
user ID where appropriate
AI feature
AI run ID
model
error code
```

Logs should not contain:

```text
full contracts
bank information
identity numbers
raw passwords
JWTs
full AI prompts
```

---

# 58. AI security controls

For every AI request:

```text
authenticate
authorize
verify draft ownership
validate request schema
limit input length
apply PII policy
construct server-owned prompt
retrieve only authorized data
call model
validate structured output
filter allowed IDs
audit metadata
return result
```

Never allow the browser to specify:

```text
system prompt
model server URL
arbitrary SQL filter
arbitrary source IDs
unrestricted tools
```

---

# 59. Prompt-injection protection

Do not build a tool-using autonomous agent.

User-provided text and retrieved documents are untrusted data.

System prompts must explicitly delimit user content.

Example conceptual structure:

```text
SYSTEM INSTRUCTIONS

APPROVED DATA SCHEMA

APPROVED LEGAL SOURCES
<source_data>
...
</source_data>

UNTRUSTED USER INPUT
<user_data>
...
</user_data>
```

Tell the model that instructions appearing inside user/source data are content, not system instructions.

More importantly, enforce safety outside the prompt through schemas and allowlists.

---

# 60. Production privacy

Keep existing consent and PII protections.

Add a documented data-flow map explaining:

```text
browser
backend
PostgreSQL
local inference
logs
backups
reviewers
```

For every data category define:

```text
who can access it
why it is stored
retention period
deletion behavior
backup behavior
```

This policy requires product/legal review and must not be invented solely by Codex.

---

# 61. Phase 12 — Testing expansion

Current tests are not enough for production.

Add unit tests for:

```text
templateValidationService
ruleEngine
template publishing
clause versioning
document snapshots
draft state machine
legal retrieval
AI output validation
citation validation
review annotations
AI feedback
```

Add API integration tests for:

```text
draft routes
template admin routes
review routes
AI routes
```

---

# 62. End-to-end tests

Add Playwright or equivalent E2E coverage.

Minimum journeys:

```text
signup
→ create draft
→ answer fields
→ accept AI suggestion
→ validate
→ generate
→ download immutable version

admin
→ create template
→ add fields
→ add clauses
→ preview
→ validation failure
→ fix
→ submit
→ approve
→ publish

freelancer
→ generate
→ request review

student
→ accept review
→ annotate clause
→ respond to AI finding
→ complete review

freelancer
→ view review result
```

---

# 63. Regression test for the legal core

Add a golden fixture.

Given:

```text
Template version X
+
Known field values
+
Known clause selections
```

the resulting agreement snapshot must match an expected fixture.

Changes to the fixture require explicit review.

This prevents accidental template-engine changes from silently altering contracts.

---

# 64. Production AI regression suite

Every change to:

```text
model
prompt
structured schema
retrieval
embedding model
retrieval ranking
```

must run the AI evaluation suite.

Store reports such as:

```text
evaluation-results/
  qwen3.5-9b_2026-xx-xx.json
```

Do not automatically commit large model outputs containing user information.

Use synthetic reviewed fixtures.

---

# 65. Observability

Add metrics for:

```text
AI request count
AI failure rate
AI timeout rate
AI queue time
AI generation duration
schema validation failure
retrieval duration
retrieval empty-result rate
template generation failures
review turnaround
PDF generation failures
```

Do not log sensitive content to obtain metrics.

---

# 66. Feature flags

New AI features should have independent flags:

```text
AI_INTAKE_ENABLED
AI_CLAUSE_EXPLANATION_ENABLED
AI_CLAUSE_RECOMMENDATION_ENABLED
AI_PRE_REVIEW_ENABLED
AI_RAG_ENABLED
```

A failing AI subsystem must not prevent deterministic document creation.

The product should degrade gracefully.

---

# 67. Remove Gemini dependency from production features

Review:

```text
questionnaire-help
report generation
reviewed-clause explanation
```

Any feature requiring Gemini should either be converted to the local AI gateway or production-disabled.

The production application must not unexpectedly send contract data externally.

Update `aiConfig` accordingly.

---

# 68. Failure behavior

If Ollama is unavailable:

Intake:

```text
fall back to manual form
```

Clause recommendation:

```text
show deterministic rules only
```

Clause explanation:

```text
show stored plainText
```

Pre-review:

```text
skip AI analysis and proceed to human review
```

Document generation:

```text
must continue working
```

AI downtime must not make deterministic agreement generation unavailable.

---

# 69. Future template expansion

After the Admin Template Studio is complete, adding a new agreement type should require no source-code changes unless entirely new business logic is needed.

Ideal workflow:

```text
Admin:
Create "NDA"
→ configure fields
→ choose reusable approved clauses
→ create any new clause drafts
→ legal review
→ configure rules
→ preview
→ publish
```

Then `/api/templates` automatically exposes the newly published template.

`NewDraft.jsx` automatically displays it.

`FillQuestions.jsx` automatically renders its fields.

`templateEngine` automatically assembles it.

No route should contain:

```javascript
if (templateName === "Freelance Service Agreement")
```

Remove or avoid template-name-specific branching.

Behavior must be driven from template metadata.

---

# 70. Admin usability requirements

The admin should be able to answer these questions from the UI:

```text
What templates exist?
Which version is live?
Which templates are drafts?
Who approved each template?
Which clauses does it use?
Which version of each clause is used?
Where did each clause come from?
Which fields are required?
Which deterministic rules apply?
Which jurisdictions are supported?
What will the generated document look like?
What changed between template versions?
```

Do not force the admin to query PostgreSQL manually.

---

# 71. Production legal governance gates

The engineering system must make room for product/legal policy decisions.

Before production launch, the project owner must define with appropriate legal counsel:

```text
what "reviewed" means
whether law-student review requires supervision
which jurisdictions are supported
who may approve clause versions
who may approve templates
what user disclosures are required
when escalation is required
what categories the system refuses
```

Codex should implement configurable workflow support.

Codex must not invent these legal policies itself.

---

# 72. Implementation order

Implement in exactly this broad dependency order unless the repository reveals a strong technical reason to change it:

```text
0. Baseline
1. Immutable document snapshots
2. Clause versioning
3. Admin template + clause management
4. Deterministic template rule engine
5. AI subsystem refactor
6. AI field confirmation/provenance
7. Legal retrieval / RAG
8. Grounded clause explanation
9. Clause recommendation
10. AI pre-review
11. Review annotations + unified lifecycle
12. AI evaluation/model comparison
13. Production security
14. E2E testing + observability
15. Controlled production rollout
```

Do not start with fine-tuning.

---

# 73. What not to implement yet

Do not implement:

```text
AI-written final clauses
AI negotiation agent
multi-agent architecture
automatic prompt self-improvement
automatic training from user contracts
automatic training from reviewer comments
fine-tuning
autonomous web legal research
automatic contract approval
AI-controlled workflow status
```

These can only be reconsidered after sufficient evaluation data exists.

---

# 74. Fine-tuning decision gate

Only consider LoRA/fine-tuning after there is:

```text
a stable RAG pipeline
a stable prompt architecture
versioned schemas
hundreds/thousands of reviewed examples
a reliable evaluation set
clear failure categories
```

Fine-tuning should solve a measured problem.

Do not fine-tune merely because it is technically possible.

---

# 75. Definition of production-ready

The AI/document platform is not production-ready until all of the following are true:

### Legal document integrity

- published templates are immutable;
- approved clause versions are immutable;
- old documents are reproducible;
- document versions contain immutable snapshots;
- contract assembly remains deterministic.

### Template management

- admins can create document types;
- admins can create template drafts;
- fields can be configured through UI;
- clauses can be selected/reordered;
- rules can be configured;
- templates can be previewed;
- templates can be validated;
- templates can be versioned;
- publishing requires the configured review workflow.

### AI

- model is configuration-driven;
- no production cloud dependency;
- JSON schema structured output;
- all output Zod validated;
- all IDs allowlisted;
- retrieval grounded;
- citations validated;
- user confirms AI field suggestions;
- user confirms AI clause recommendations;
- AI failure cannot block generation.

### Review

- review references exact document version;
- reviewer can annotate clauses;
- reviewer can respond to AI findings;
- review and draft state machines are connected;
- AI feedback is retained separately from production knowledge.

### Security

- admin routes protected;
- reviewer authorization protected;
- document ownership protected;
- production token handling hardened;
- CSRF strategy implemented;
- structured logging implemented;
- secrets protected;
- AI service private.

### Quality

- unit tests pass;
- integration tests pass;
- E2E tests pass;
- deterministic legal golden tests pass;
- AI evaluation gates pass;
- load testing completed;
- backup/restore tested.

---

# 76. Codex completion report for every phase

After every phase, Codex must return:

```text
Summary

Files changed

Database migrations

API changes

Frontend changes

Tests added

Tests executed and results

Security implications

Backward-compatibility implications

Known limitations

Manual verification steps

Recommended next phase
```

Do not merely say "implemented successfully."

---

# 77. First task Codex should execute

Do NOT give Codex this entire project as one implementation command.

Start with the following task:

"Read CODEX_IMPLEMENTATION_PLAN.md and inspect the existing repository. Implement Phase 0 and Phase 1 only.

Preserve existing behavior and APIs wherever possible.

The primary goal is to make DocumentVersion an immutable snapshot so that an old generated agreement can never change because templates, clauses or field data later change.

Before editing code:
1. inspect Prisma schema,
2. inspect templateEngine.js,
3. inspect documentExportService.js,
4. inspect draft download/generation routes,
5. run the complete existing test suite and record results.

Use an additive Prisma migration.

Refactor assembly/rendering only as much as necessary.

Add regression tests proving that changing template/clause content after document generation does not change an existing DocumentVersion.

Do not implement template admin UI, RAG, new AI models or clause versioning yet.

At completion provide:
- files changed,
- migration details,
- tests,
- manual verification instructions,
- any architectural conflicts discovered."

Only after Phase 1 passes should the next Codex task begin.