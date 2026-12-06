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

- `POST /api/materials/:id/structure` — Initiate structuring (`{ regenerate?: boolean, confirmOverwriteUserEdits?: boolean, profile?: 'economy' | 'balanced' }`; `visual_rich` returns `403 PROFILE_NOT_AVAILABLE`)
- `GET /api/materials/:id/structure/status` — Retrieve structuring status, summary counts, and `hasUserEdits`
- `GET /api/materials/:id/structure?includeRelationships=true|false` — Retrieve active nested hierarchy (`topics` → `subtopics` + `directConcepts`) and concept relationships
- `GET /api/materials/:id/topics/:topicId` — Retrieve an active topic with its subtopics and concepts
- `PATCH /api/materials/:id/topics/:topicId` — Update allow-listed topic fields (`title`, `summary`, `order`) and mark `isUserEdited: true`
- `GET /api/materials/:id/concepts/:conceptId` — Retrieve an active concept and its incoming/outgoing relationships
- `PATCH /api/materials/:id/concepts/:conceptId` — Update allow-listed concept fields (`title`, `explanation`, `keyPoints`, `keyTerms`, `sourcePages`, `attributionStatus`) and mark `isUserEdited: true`

Controlled error codes: `PROVIDER_NOT_CONFIGURED` (`503`), `PROVIDER_AUTH_FAILED` (`503`), `MODEL_UNSUPPORTED` (`422`), `MODEL_UNAVAILABLE_FOR_TIER` (`422`), `PROVIDER_RATE_LIMITED` (`429`), `PROVIDER_QUOTA_EXCEEDED` (`503`), `BUDGET_EXCEEDED` (`422`), `PROFILE_NOT_AVAILABLE` (`403`), `EXTRACTION_REQUIRED` (`422`), `NO_EXTRACTABLE_TEXT` (`422`), `CONTENT_TOO_LARGE` (`422`), `STRUCTURING_TIMEOUT` (`504`), `INVALID_STRUCTURED_OUTPUT` (`422`), `STRUCTURING_FAILED` (`500`), and `CONFIRMATION_REQUIRED` (`409`).

## Local PDF Visual Extraction & Storage (Phase 5C.2)

- **Pipeline**: Uses `unpdf`, `@napi-rs/canvas`, and `sharp` strictly on the backend to extract embedded raster images, detect CTM-aware vector diagram clusters for cropping, and retain full-page fallback renders on low-text or dense unsegmentable pages. Original PDFs stay untouched.
- **Scope**: Separates unique physical assets in `material_visual_assets` (`MaterialVisualAsset`, deduplicated per `(materialId, contentHash)`) from per-page PDF occurrences in `material_visual_occurrences` (`MaterialVisualOccurrence`, uniquely keyed by `(materialId, materialVisualAssetId, pageNumber, bboxKey)` independent of extraction method while preserving deterministic provenance via `extractionMethod` and `extractionMethods[]`, plus `materialPageId`, normalized `[0..1]` `bbox`, and `nearbyCaption`). Repeated identical images across pages share one stored binary while retaining all page source mappings, and multi-method detections of the same region merge into one occurrence. It does **not** perform OCR or Gemini semantic interpretation yet (those belong to later Phase 5C milestones).
- **Storage layout**: Visual binaries are stored outside MongoDB under `VISUAL_ASSETS_STORAGE_DIR` (default `server/storage/visuals`) using server-generated `<materialId>_<uuid>.<ext>` keys validated by regex + path containment + magic-byte checks, cleaned up atomically on failure and cascade-deleted (along with all `MaterialVisualOccurrence` and `MaterialVisualAsset` metadata) when a material is deleted.
- **Occurrence index migration (run before server startup on legacy DBs)**: Normal server startup uses Mongoose `autoIndex` (`createIndexes()`), which will attempt to build the new 4-key unique index on startup (failing with `E11000` if legacy cross-method duplicates exist) and will **not** drop the legacy 5-key index. Against any existing database containing legacy `material_visual_occurrences` records, run `npm run migrate:visual-occurrences --workspace=server` **before** starting the application (`npm run dev` / `npm start`). The migration persists merged provenance (`extractionMethod`, `extractionMethods[]`, `assetType`, `materialPageId`, and `nearbyCaption`) to each surviving occurrence *before* deleting duplicates, never touches physical assets, drops the legacy 5-key index, syncs the 4-key unique index, and is safe to rerun.
- **Owner-scoped read APIs**:
  - `GET /api/materials/:id/visuals` — List extracted public visual assets (with embedded per-asset occurrences) and page-ordered `occurrences` (storage keys and internal fields omitted).
  - `GET /api/materials/:id/visuals/:visualId/image` — Stream an owner-verified visual asset with `X-Content-Type-Options: nosniff` and `Cache-Control: private`.
- **Known limitations**: Vector clustering uses PDF.js path bounding boxes and spatial proximity heuristics, so arbitrarily overlapping illustrations or multi-column prose borders cannot always be segmented cleanly; dense unsegmentable pages fall back to a full-page render candidate.
