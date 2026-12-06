# Gaptera

Gaptera is an AI-powered active-learning platform that helps students identify gaps in their understanding through active recall, the Feynman Technique, and a 3D Memory Palace.

## Monorepo Structure

- `client/` — Frontend application (React 19, TypeScript, Vite, Tailwind CSS, React Router)
- `server/` — Backend API server (Node.js, Express, TypeScript, Mongoose, `unpdf` for PDF text extraction)
- `e2e/` — Playwright feature test suites (browser UI & API flows)
- `docs/` — Project and architectural documentation

## Prerequisites

- Node.js (v20+ recommended; verified on v22.13.0)
- npm (v10+ recommended; verified on 11.2.0)
- MongoDB (Atlas or local instance; connection URI configured via `server/.env`)

## Environment Setup

Copy the example environment files before customizing local values:

- `client/.env.example` → `client/.env`
- `server/.env.example` → `server/.env`

## Scripts

Run all commands from the repository root:

- `npm install` — Install dependencies across all workspaces
- `npm run dev` — Start both frontend (`http://localhost:5173`) and backend (`http://localhost:4000`) concurrently
- `npm run dev:client` — Start only the frontend dev server
- `npm run dev:server` — Start only the backend dev server
- `npm run typecheck` — Type-check both `client` and `server`
- `npm run build` — Build both `client` and `server`

## Testing & Verification

All commands below work in **Windows PowerShell** and **Git Bash** from the repository root (`Gaptera/`).

### Prerequisites & Environment Configuration

1. Install workspace dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables:
   - **Frontend (`client/.env`)**: Copy `client/.env.example`. Defaults `VITE_API_BASE_URL` to `http://localhost:4000/api`.
   - **Backend (`server/.env`)**: Copy `server/.env.example` (which contains placeholders only). Real credentials and secrets must stay in `server/.env` and are ignored by Git.
   - Required backend keys: `PORT` (`4000`), `CLIENT_ORIGIN` (`http://localhost:5173`), `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `AUTH_COOKIE_NAME`, `MATERIALS_STORAGE_DIR`, `MAX_MATERIAL_SIZE_BYTES`, plus optional PDF extraction overrides (`MAX_PDF_PAGES` (`200`), `MAX_EXTRACTED_TEXT_CHARS` (`2000000`), `EXTRACTION_TIMEOUT_MS` (`30000`)), visual extraction overrides (`VISUAL_ASSETS_STORAGE_DIR=storage/visuals`, `MAX_VISUAL_EXTRACTION_PAGES` (`50`), `MAX_VISUAL_ASSET_DIMENSION_PX` (`2048`), `MAX_VISUAL_ASSET_BYTES` (`5242880`), `MAX_MATERIAL_VISUAL_BYTES` (`52428800`), `VISUAL_RENDER_DPI` (`150`), `VISUAL_OUTPUT_FORMAT` (`png`)), content-structuring overrides (`MAX_STRUCTURING_PAGES` (`200`), `MAX_STRUCTURING_CHARS` (`500000`), `STRUCTURING_TIMEOUT_MS` (`60000`), `STRUCTURING_LEASE_MS` (`120000`)), and server-only Gemini configuration (`GEMINI_API_KEY`, `GEMINI_MODEL_FAST=gemini-3.1-flash-lite`, `GEMINI_MODEL_STANDARD=gemini-3.8-flash`, `STRUCTURING_DEFAULT_PROFILE=balanced`, `GEMINI_REQUEST_TIMEOUT_MS=30000`, `GEMINI_MAX_RETRIES=2`, `STRUCTURING_MAX_COST_USD_ECONOMY=0.06`, `STRUCTURING_MAX_COST_USD_BALANCED=0.25`).
   - **Gemini API key & tier policy**:
     - Create an API key in Google AI Studio (`https://aistudio.google.com/`) and place it **only** in `server/.env` as `GEMINI_API_KEY=...`.
     - **Never** expose `GEMINI_API_KEY` in `client/`, Vite `VITE_*` variables, source code, logs, API responses, or Git commits. When `GEMINI_API_KEY` is unset, `POST /api/materials/:id/structure` returns `503 PROVIDER_NOT_CONFIGURED`.
     - **Free Tier vs. Paid Tier privacy**: Google's Gemini Free Tier permits inputs/outputs to be used to train Google products and reviewed by human annotators. Use the Free Tier **only** for synthetic, non-sensitive development experiments; enable a billed **Paid Tier** Google Cloud project before processing real student learning materials.
   - **Isolated test database (`gaptera_test`)**: Database integration tests and Playwright E2E/API tests strictly require and target the `gaptera_test` database (configured via `MONGODB_TEST_URI`, or `MONGODB_URI` with `dbName: 'gaptera_test'`) and refuse to run or clean up against `gaptera_dev` or production databases.
   - **Playwright servers**: Playwright automatically starts fresh backend (`http://localhost:4000` with `MONGODB_DB_NAME=gaptera_test`) and frontend (`http://localhost:5173`) servers via `playwright.config.ts`. Stop any manually running dev servers on ports `4000` or `5173` before running Playwright.

### Unit Tests

Unit tests use mocked API/database layers (and local PDF fixtures for extraction tests) and do not require a running MongoDB instance:

```bash
# Run both frontend and backend unit test suites
npm test

# Run frontend unit tests only (Vitest + React Testing Library + jsdom)
npm run test:client

# Run feature-specific Materials frontend suites independently
npm run test:client:materials:library
npm run test:client:materials:details

# Run backend unit tests only (Vitest + Supertest + extraction/structuring service tests)
npm run test:server

# Run Phase 5B/5C backend structuring unit suites independently
npm run test:server:structuring

# Run Phase 5C.1 Gemini client, pricing/budget, and provider unit suites (mocked SDK, no live key needed)
npm run test:server:gemini

# Run Phase 5C.2 local visual extraction and storage unit suites
npm run test:server:visuals
```

### Opt-In Live Gemini Smoke Test

Normal `npm test` and `npm run test:integration` commands never contact Gemini. To run the isolated smoke test against the live API using a synthetic 2-page fixture (`economy` profile):

```bash
# Requires server/.env GEMINI_API_KEY and explicit opt-in flag
RUN_LIVE_GEMINI_SMOKE_TESTS=true npm run test:gemini:smoke
```

### Database Integration Tests

Integration tests exercise Express, Mongoose, local file storage, PDF text extraction, and content structuring against the isolated `gaptera_test` database (requires `MONGODB_TEST_URI` or `MONGODB_URI` configured in `server/.env`):

```bash
# Run all server database integration suites
npm run test:integration

# Run Phase 5B content structuring integration suite independently
npm run test:integration:structuring

# Run Phase 5C.2 visual extraction integration suite independently
npm run test:integration:visuals
```

### Coverage

Generates V8 coverage reports (`text` + `html`) for the frontend and backend **unit test suites** (`client/coverage/` and `server/coverage/`). Integration and Playwright E2E tests are separate and not included in coverage reports:

```bash
npm run test:coverage
```

### Playwright E2E Tests

Install the Chromium browser once before running Playwright:

```bash
npx playwright install chromium
```

Playwright runs in headed Chromium mode by default (`headless: false` in `playwright.config.ts`, `trace: 'retain-on-failure'`).

```bash
# Run the entire Playwright suite (auth, theme, upload API, processing API, and Materials UI)
npm run test:e2e

# Run each feature suite independently
npm run test:e2e:auth
npm run test:e2e:theme
npm run test:e2e:materials
npm run test:e2e:processing
npm run test:e2e:materials:ui

# Pass extra Playwright CLI options when needed (e.g. explicitly headed or single worker)
npm run test:e2e:materials:ui -- --headed --workers=1

# Open Playwright interactive UI mode
npx playwright test --ui

# Open the generated HTML report (and view traces on failed runs)
npx playwright show-report
```

### Typecheck and Production Build

```bash
# Type-check both client and server (including server test configs)
npm run typecheck

# Build production bundles for both client and server
npm run build
```

## Content Structuring API (Phase 5B)

All endpoints are owner-scoped, require authentication, and enforce CSRF origin validation on state-changing requests (`POST`, `PATCH`, `DELETE`):

- `POST /api/materials/:id/structure` — Validate preconditions, reserve a durable MongoDB-backed structuring job (`MaterialStructuringJob`) and generation version, and return `202 Accepted` (or `200 OK` with `skipped: true` when already `ready` and `regenerate` is false). Supports `{ regenerate?: boolean, confirmOverwriteUserEdits?: boolean, profile?: 'economy' | 'balanced' }` (`visual_rich` returns `403 PROFILE_NOT_AVAILABLE`).
- `GET /api/materials/:id/structure/status` — Retrieve structuring status, summary counts, `hasUserEdits`, and `activeJob` / `latestJob` progress (stage, chunk counts, cache hits/misses, coverage, and candidate visual reference count)
- `GET /api/materials/:id/structure?includeRelationships=true|false` — Retrieve active nested hierarchy (`topics` → `subtopics` + `directConcepts`) and concept relationships
- `GET /api/materials/:id/topics/:topicId` — Retrieve an active topic with its subtopics and concepts
- `PATCH /api/materials/:id/topics/:topicId` — Update allow-listed topic fields (`title`, `summary`, `order`) and mark `isUserEdited: true`
- `GET /api/materials/:id/concepts/:conceptId` — Retrieve an active concept and its incoming/outgoing relationships
- `PATCH /api/materials/:id/concepts/:conceptId` — Update allow-listed concept fields (`title`, `explanation`, `keyPoints`, `keyTerms`, `sourcePages`, `attributionStatus`) and mark `isUserEdited: true`

Controlled error codes: `PROVIDER_NOT_CONFIGURED` (`503`), `PROVIDER_AUTH_FAILED` (`503`), `MODEL_UNSUPPORTED` (`422`), `MODEL_UNAVAILABLE_FOR_TIER` (`422`), `PROVIDER_RATE_LIMITED` (`429`), `PROVIDER_QUOTA_EXCEEDED` (`503`), `BUDGET_EXCEEDED` (`422`), `INCOMPLETE_COVERAGE` (`422`), `PROFILE_NOT_AVAILABLE` (`403`), `EXTRACTION_REQUIRED` (`422`), `NO_EXTRACTABLE_TEXT` (`422`), `CONTENT_TOO_LARGE` (`422`), `STRUCTURING_TIMEOUT` (`504`), `INVALID_STRUCTURED_OUTPUT` (`422`), `STRUCTURING_FAILED` (`500`), and `CONFIRMATION_REQUIRED` (`409`).

## Async Structuring Pipeline, Chunking & Stage Caching (Phase 5C.3)

- **Durable MongoDB-backed async worker**: `StructuringWorkerService` executes queued `MaterialStructuringJob` records outside the HTTP request lifecycle with bounded concurrency (`STRUCTURING_WORKER_CONCURRENCY`, default `2`), polling (`STRUCTURING_WORKER_POLL_MS`, default `2000`), and immediate wake-up on enqueue — requiring no Redis or external queue broker.
- **Worker recovery & graceful shutdown**: On startup, the worker recovers eligible `queued` jobs and expired-lease `running` jobs (`attemptCount < STRUCTURING_MAX_JOB_ATTEMPTS`), marks exhausted expired-lease jobs `failed` (`STRUCTURING_TIMEOUT`) while releasing the `Material` lock, renews leases during chunk execution, and preserves Phase 5B stale-worker fencing (`structuringJobId`). On `SIGTERM`/`SIGINT`, `server/src/index.ts` stops accepting new HTTP requests and jobs while allowing in-progress jobs to settle cleanly before disconnecting MongoDB.
- **Text-first token-counted chunking**: `buildTextChunks` (`textChunker.service.ts`) skips empty pages, extracts heading and figure/table caption signals, preserves exact `pageNumber` and `MaterialPage` IDs, sizes chunks using Gemini `countTokens` with conservative prompt/schema overhead (`STRUCTURING_PROMPT_SCHEMA_OVERHEAD_TOKENS`), splits oversized pages on paragraph/sentence boundaries with bounded overlap (`STRUCTURING_CHUNK_OVERLAP_TOKENS`), and explicitly reports `INCOMPLETE_COVERAGE` instead of silently dropping pages when `STRUCTURING_MAX_CHUNKS_PER_MATERIAL` is exceeded.
- **Text-only Gemini analysis**: `GeminiStructuringProvider` analyzes each chunk for concise active-recall topics, subtopics, concepts, definitions (`keyTerms`), relationships, source-page refs, and candidate `visualReferences` (explicitly forbidding claiming to understand unseen diagrams/images; multimodal visual analysis belongs to later milestones), then merges and validates all chunks before atomic generation activation.
- **Content-addressed user-scoped stage cache**: `StageCacheService` (`structuring_stage_cache`) keys entries by SHA-256 of `(userId, inputContentHash, stage, promptVersion, schemaVersion, modelId, profile, configHash)` with strict tenant isolation, in-process single-flight coalescing, payload validation on read (auto-purging corrupt/expired entries), MongoDB TTL expiry (`STRUCTURING_CACHE_TTL_DAYS`), and bounded retention (`STRUCTURING_CACHE_MAX_ENTRIES`). Cache hits record `outcome: 'cache_hit'` with `0` tokens and `$0` cost and never consume `BudgetGuard` budget.
- **Budget & usage accounting**: `BudgetGuard` reserves budget per chunk before each Gemini call and reconciles actual usage in `AiUsageRecord` (including `chunkId`, `cacheStatus`, and `incompleteCoverage`). If budget prevents complete coverage, the job fails cleanly (`BUDGET_EXCEEDED`), records covered/uncovered pages, and preserves the previous active generation.
- **Phase 5C.3 test commands**:
  - `npm run test:server:structuring:pipeline` — Unit tests for chunking, stage caching, async worker lifecycle, and multimodal visual selection/analysis/reconciliation.
  - `npm run test:server:structuring` — Full structuring unit suite (validator, service, chunker, stage cache, worker, multimodal visual analysis).
  - `npm run test:integration:structuring` — Real-MongoDB (`gaptera_test`) integration tests for async `202 Accepted` structuring, durable budgets, cache hits/invalidation, worker restart recovery, stale-lease protection, multimodal visual reconciliation, and cascade deletion.

## Multimodal Visual Analysis & Reconciliation (Phase 5C.4)

- **Integrated async pipeline**: Extends the existing `StructuringWorkerService` + `GeminiStructuringProvider` + `ContentStructuringService` lifecycle with three stages after text-chunk merging: `visual_selection` -> `visual_analysis` -> `reconciling` -> `persisting` -> atomic generation activation. Text-only materials without extracted visual assets continue through the text-only pipeline unchanged.
- **Visual candidate selection & classification** (`visualSelection.service.ts`): Evaluates stored `MaterialVisualAsset` + `MaterialVisualOccurrence` records against text-stage `visualReferences`, captions, surrounding page text, dimensions, extraction method, and page-level concept overlap, classifying each asset as `essential`, `supporting`, `decorative`, or `uncertain`. Substantial visuals on low-text pages are protected from accidental discard; tiny icons, extreme banners, and repeated logos without captions are classified `decorative` and excluded.
- **Economy vs Balanced profiles & resolution strategy**:
  - **Economy**: Selects only `essential` visuals (up to `STRUCTURING_MAX_VISUALS_ECONOMY`, default `4`) using `low` resolution by default (`medium` only for large dense essential diagrams/charts).
  - **Balanced** (default): Selects `essential`, relevant `supporting`, and high-signal low-text `uncertain` visuals (up to `STRUCTURING_MAX_VISUALS_BALANCED`, default `12`) using adaptive `low` / `medium` / `high` resolution (`MediaResolution` + in-memory `sharp` bounding while keeping original stored assets untouched).
  - `visual_rich` remains reserved and unavailable (`403 PROFILE_NOT_AVAILABLE`).
- **Multimodal Gemini analysis, caching & durable budget control** (`visualAnalysis.service.ts`): Sends inline image bytes plus caption, page/occurrence context, surrounding text, and candidate topic/concept slugs to Gemini with strict JSON schema validation (`visibleDescription`, `inferredMeaning`, `undeterminedAspects`, `labelsAndComponents`, `componentRelationships`, `educationalTakeaway`, `classification`, `confidence`, `sourcePageNumbers`). Shares the durable generation-scoped `DurableMaterialBudgetGuard` (including image tokens counted via `countTokens`) and `StageCacheService` (`stage: 'visual_analysis'`, zero-cost cache hits). When budget prevents analyzing a selected visual, its metadata and source references are preserved with `analysisStatus: 'budget_skipped'` and `visualCoverageIncomplete: true` rather than fabricating understanding.
- **Text-to-visual reconciliation & atomic generation lifecycle** (`visualReconciler.ts`, `visualInterpretation.model.ts`): Validates every persisted `materialVisualAssetId` and `occurrenceId` against actual stored records, links visuals only to supported existing topics/concepts (never duplicating concepts or inventing links solely from same-page co-occurrence), attaches `visualContext` to matched concepts while preserving original text-derived content, persists `VisualInterpretation` scoped to `generationVersion`, and activates the generation only after all text, visual, and reconciliation writes succeed (preserving the previous active generation on failure).
- **API exposure**:
  - `GET /api/materials/:id/structure` returns `visuals: PublicVisualInterpretation[]` and per-concept `visualContext[]` for the active generation (omitting storage keys and internal paths).
  - `GET /api/materials/:id/concepts/:conceptId` returns linked `visuals: PublicVisualInterpretation[]`.
  - `GET /api/materials/:id/structure/status` reports `visualCandidatesTotal`, `visualsAnalyzed`, `visualsSkippedBudget`, and `visualCoverageIncomplete` on job status DTOs.
- **New environment variables**:
  - `STRUCTURING_MAX_VISUALS_ECONOMY` (default `4`)
  - `STRUCTURING_MAX_VISUALS_BALANCED` (default `12`)

## Feynman Learning Engine & Knowledge-Gap Evaluation (Phase 6A)

- **Workflow**: Students select a structured material and either a topic or a single concept, start a `LearningSession` (`in_progress`) tied to the material's `activeStructuringVersion`, receive a Feynman instruction to explain the material in their own words without looking at the source, submit one typed explanation (10–15,000 chars), and receive a structured AI evaluation (`evaluating` -> `completed` or `failed`). Duplicate submissions are prevented atomically (`409 Conflict`).
- **Historical generation consistency**: Each session stores its `generationVersion`, `topicTitle`, `conceptTargets`, and a compact session-scoped `evaluationContextSnapshot` (restricted strictly to the selected topic/concepts, their connecting relationships, and linked analyzed visuals). Students can complete an in-progress session against its original generation context even if the material is restructured and older generation records are purged, and completed sessions remain readable without re-evaluating against newer concepts.
- **Evaluation dimensions & grounded scoring** (`evaluationScoring.ts`, `geminiLearningEvaluator.ts`):
  - **Correctness (35% weight)**: Factual accuracy strictly over *addressed* concepts (`status !== 'missing'`), bounded within ±15 points of the addressed-concept anchor (`covered=1.0`, `partial=0.65`, `incorrect=0.0`). Missing concepts do not automatically penalize correctness.
  - **Completeness (30% weight)**: Derived directly from concept coverage (`covered=1.0`, `partial=0.5`, `incorrect=0.25`, `missing=0.0`).
  - **Clarity (20% weight)**: Communication clarity (capped at `25` when zero concepts are addressed).
  - **Conceptual Connections (15% weight)**: Understanding of how concepts relate (capped when fewer than half of multi-concept targets are addressed, `0` when all missing).
  - **Overall Score**: Deterministic weighted average (`0.35 * correctness + 0.30 * completeness + 0.20 * clarity + 0.15 * conceptualConnections`).
- **Knowledge-gap classification**: Every target concept receives one of `covered`, `partial`, `incorrect`, or `missing` with `confidence`, `reasoning`, `whatStudentGotRight`, `whatIsMissingOrIncorrect`, and `sourcePages`. Unverifiable student claims are surfaced in `uncertainClaims`.
- **Context scoping & cost controls**: Sends only the selected topic/concepts, relevant relationships, and relevant analyzed visual interpretations (never the whole PDF), reusing `GeminiClient`, `ModelRouter` (`learning_evaluation`), per-evaluation `MaterialBudgetGuard` caps (`24,000` input tokens, `2,048` output tokens, `\$0.05` ceiling), and `AiUsageRecord` persistence (`stage: 'learning_evaluation'`).
- **API endpoints** (all require authentication and owner checks; POST routes verify origin):
  - `POST /api/materials/:materialId/learning-sessions` — Start a session (`{ topicId }` or `{ conceptId }`).
  - `GET /api/materials/:materialId/learning-sessions` — List the user's sessions for a material.
  - `GET /api/learning-sessions/:sessionId` — Retrieve a session and its evaluation.
  - `POST /api/learning-sessions/:sessionId/submit` — Submit `{ explanation }` and run evaluation (`{ session, evaluationStatus: 'completed' }`).
- **Phase 6A test commands**:
  - `npm run test:server:learning` — Unit tests for grounded scoring, evaluation schema validation, Gemini evaluator usage recording, and route/auth/duplicate guards.
  - `npm run test:integration:learning` — Real-MongoDB (`gaptera_test`) integration test for end-to-end session creation, submission, ownership isolation, failed evaluation handling, and historical generation consistency.

## Learning Experience Frontend (Phase 6B)

- **Entry points & scope selection** (`MaterialDetailPage` + `LearningScopePanel`): Structured materials expose a dedicated **Feynman Active Learning** panel where students choose either a **Full Topic** or a **Single Concept** without seeing concept definitions or answers beforehand, then start a session via `POST /api/materials/:id/learning-sessions`. Unprocessed, structuring, failed, or concept-empty materials are guarded cleanly.
- **Learning session workspace** (`/learn/session/:sessionId`, `LearningSessionPage`): Fetches the persisted session on load (survives browser refresh), displays the backend `promptInstruction` and concise Feynman tips, provides a spacious multiline explanation editor with `10–15,000` character validation, preserves unfinished drafts in `localStorage` scoped strictly to `(userId, sessionId)` (cleared on accepted submission, never storing credentials), prevents duplicate submissions, and inspects persisted session status on uncertain network failures rather than auto-resubmitting.
- **Evaluation results** (`EvaluationResultsView`): Displays the overall understanding score (framed as feedback on this explanation, not a grade), all four backend dimension scores via `ProgressBar`, color+text knowledge-gap counts (`Covered`, `Partial`, `Incorrect`, `Missing` with an explicit Missing-vs-Incorrect callout), filterable expandable `<details>` concept assessments with source-page links (`/materials/:id?page=N`), backend strengths/gaps/suggestions/uncertain claims, and generation-safe "Start Another Session" recovery.
- **Material session history** (`LearningSessionHistory`): Lists the user's sessions for a material with scope, status, generation badge, date, and score, allowing students to resume `in_progress` sessions or reopen persisted `completed` evaluations.
- **Phase 6B test commands** (mocked/deterministic evaluations; zero live Gemini calls):
  - `npm run test:client:learning` — Focused React Testing Library unit tests for scope selection, explanation validation, draft persistence, submission states, evaluation rendering, session history, and historical generation fallback.
  - `npm run test:e2e:learning` — Focused Playwright E2E suite (requires `MONGODB_TEST_URI` / `MONGODB_URI` pointing to `gaptera_test`) covering auth, scope selection, session creation, deterministic evaluation persistence, knowledge-gap inspection, and reopening from session history.

## Local PDF Visual Extraction & Storage (Phase 5C.2)

- **Pipeline**: Uses `unpdf`, `@napi-rs/canvas`, and `sharp` strictly on the backend to extract embedded raster images, detect CTM-aware vector diagram clusters for cropping, and retain full-page fallback renders on low-text or dense unsegmentable pages. Original PDFs stay untouched.
- **Scope**: Separates unique physical assets in `material_visual_assets` (`MaterialVisualAsset`, deduplicated per `(materialId, contentHash)`) from per-page PDF occurrences in `material_visual_occurrences` (`MaterialVisualOccurrence`, uniquely keyed by `(materialId, materialVisualAssetId, pageNumber, bboxKey)` independent of extraction method while preserving deterministic provenance via `extractionMethod` and `extractionMethods[]`, plus `materialPageId`, normalized `[0..1]` `bbox`, and `nearbyCaption`). Repeated identical images across pages share one stored binary while retaining all page source mappings, and multi-method detections of the same region merge into one occurrence. It does **not** perform OCR or Gemini semantic interpretation yet (those belong to later Phase 5C milestones).
- **Storage layout**: Visual binaries are stored outside MongoDB under `VISUAL_ASSETS_STORAGE_DIR` (default `server/storage/visuals`) using server-generated `<materialId>_<uuid>.<ext>` keys validated by regex + path containment + magic-byte checks, cleaned up atomically on failure and cascade-deleted (along with all `MaterialVisualOccurrence` and `MaterialVisualAsset` metadata) when a material is deleted.
- **Occurrence index migration (run before server startup on legacy DBs)**: Normal server startup uses Mongoose `autoIndex` (`createIndexes()`), which will attempt to build the new 4-key unique index on startup (failing with `E11000` if legacy cross-method duplicates exist) and will **not** drop the legacy 5-key index. Against any existing database containing legacy `material_visual_occurrences` records, run `npm run migrate:visual-occurrences --workspace=server` **before** starting the application (`npm run dev` / `npm start`). The migration persists merged provenance (`extractionMethod`, `extractionMethods[]`, `assetType`, `materialPageId`, and `nearbyCaption`) to each surviving occurrence *before* deleting duplicates, never touches physical assets, drops the legacy 5-key index, syncs the 4-key unique index, and is safe to rerun.
- **Owner-scoped read APIs**:
  - `GET /api/materials/:id/visuals` — List extracted public visual assets (with embedded per-asset occurrences) and page-ordered `occurrences` (storage keys and internal fields omitted).
  - `GET /api/materials/:id/visuals/:visualId/image` — Stream an owner-verified visual asset with `X-Content-Type-Options: nosniff` and `Cache-Control: private`.
- **Known limitations**: Vector clustering uses PDF.js path bounding boxes and spatial proximity heuristics, so arbitrarily overlapping illustrations or multi-column prose borders cannot always be segmented cleanly; dense unsegmentable pages fall back to a full-page render candidate.
