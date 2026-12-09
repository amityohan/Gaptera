# Gaptera

Gaptera is an AI-powered active-learning platform that helps students uncover knowledge gaps and retain complex material through **Feynman explanations**, **deterministic spaced repetition**, and an **interactive 3D Memory Palace**.

## Core V1 Capabilities

- **Authentication & Security:** HttpOnly cookie JWT authentication, per-user tenant isolation, and CSRF origin checks on state-changing requests.
- **PDF Processing & Visual Extraction:** Upload PDFs, extract page-by-page text (`unpdf`), and locally extract embedded diagrams/illustrations (`@napi-rs/canvas`, `sharp`) stored outside MongoDB.
- **Economy-Only AI Content Structuring:** Asynchronous MongoDB-backed structuring worker with Gemini text-first chunking, selective multimodal visual analysis, content-addressed stage caching, durable per-generation budget accounting, and atomic generation versioning. User-initiated structuring uses the `economy` profile automatically.
- **Structured Content Explorer:** Two-column Topic → Subtopic → Concept hierarchy, relationships, source-page jumping, and visual interpretations separating directly observed content from inferred meaning.
- **Feynman Learning Engine & Voice Explanations:** Topic- and concept-level active recall sessions with typed or browser-native speech-to-text explanations (`SpeechRecognition` / `webkitSpeechRecognition`), editable transcripts, local draft persistence, grounded four-dimension AI evaluation, and concept-level knowledge-gap classification (`Covered`, `Partial`, `Incorrect`, `Missing`).
- **Interactive 3D Memory Palace:** Lazy-loaded Three.js / React Three Fiber / Drei isometric dollhouse rooms with three selectable environments (**Living Room**, **Bedroom**, **Library**), user-customizable concept-to-object assignments with optional personal memory associations, Customize vs. Practice modes, subtle knowledge-status and due-for-revision indicators, and a non-3D WebGL fallback.
- **Spaced Repetition, Revision Queue, Dashboard & Global Progress:** Deterministic revision scheduling (`30m` for Incorrect/Missing, `1d` for Partial, `1d → 3d → 7d → 14d → 30d → 60d` for consecutive Covered), global timezone-aware Revision Queue (`/revision`) with **Locate in Palace**, live Learning Dashboard (`/`) with 7-day activity, and cross-material Global Progress (`/progress`).

## Tech Stack

- **Frontend (`client/`):** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Lucide Icons, Three.js, `@react-three/fiber`, `@react-three/drei`
- **Backend (`server/`):** Node.js, Express 5, TypeScript, Mongoose (MongoDB), `@google/genai`, `unpdf`, `@napi-rs/canvas`, `sharp`, `multer`, `bcryptjs`, `jsonwebtoken`
- **Testing (`client/`, `server/`, `e2e/`):** Vitest, React Testing Library, Supertest, Playwright

## Repository Structure

```text
Gaptera/
├── client/          # React 19 + Vite frontend (pages, learning UI, 3D Memory Palace, unit tests)
├── server/          # Express + Mongoose API (auth, PDF/visual extraction, Gemini structuring,
│                    # Feynman evaluation, ConceptProgress & revision scheduling, Memory Palace API)
├── e2e/             # Playwright browser & API end-to-end test suites (targets gaptera_test)
├── docs/            # Architectural documentation
└── package.json     # npm workspaces root scripts
```

## Prerequisites

- **Node.js** v20+ (verified on v22.13.0)
- **npm** v10+ (verified on v11.2.0)
- **MongoDB** (Atlas or local instance)
- **Gemini API key** (server-only, required for live AI structuring and evaluation)

## Local Setup & Environment Variables

1. Install dependencies across all workspaces:

   ```bash
   npm install
   ```

2. Copy the example environment files and populate local secrets:
   - `client/.env.example` → `client/.env` (`VITE_API_BASE_URL=http://localhost:4000/api`)
   - `server/.env.example` → `server/.env` (ignored by Git; never commit real credentials)

3. Key backend environment variables (`server/.env`):
   - **Core:** `PORT` (`4000`), `NODE_ENV`, `CLIENT_ORIGIN` (`http://localhost:5173`), `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN` (`7d`), `AUTH_COOKIE_NAME` (`gaptera_token`)
   - **Local Storage & PDF Processing:** `MATERIALS_STORAGE_DIR` (`storage/materials`), `MAX_MATERIAL_SIZE_BYTES`, `MAX_PDF_PAGES` (`200`), `MAX_EXTRACTED_TEXT_CHARS` (`2000000`), `EXTRACTION_TIMEOUT_MS` (`30000`), `VISUAL_ASSETS_STORAGE_DIR` (`storage/visuals`), `MAX_VISUAL_EXTRACTION_PAGES` (`50`), `MAX_VISUAL_ASSET_DIMENSION_PX` (`2048`), `MAX_VISUAL_ASSET_BYTES` (`5242880`), `MAX_MATERIAL_VISUAL_BYTES` (`52428800`), `VISUAL_RENDER_DPI` (`150`), `VISUAL_OUTPUT_FORMAT` (`png`)
   - **Gemini & Structuring Worker (server-only):** `GEMINI_API_KEY`, `GEMINI_MODEL_FAST` (`gemini-3.1-flash-lite`), `GEMINI_MODEL_STANDARD` (`gemini-3.8-flash`), `STRUCTURING_DEFAULT_PROFILE` (`economy`), `STRUCTURING_MAX_COST_USD_ECONOMY` (`0.06`), `STRUCTURING_MAX_VISUALS_ECONOMY` (`4`), `GEMINI_REQUEST_TIMEOUT_MS` (`30000`), `GEMINI_MAX_RETRIES` (`2`), `STRUCTURING_WORKER_CONCURRENCY` (`2`), `STRUCTURING_WORKER_POLL_MS` (`2000`), `STRUCTURING_MAX_JOB_ATTEMPTS` (`2`), `STRUCTURING_CACHE_TTL_DAYS` (`14`), `STRUCTURING_CACHE_MAX_ENTRIES` (`5000`)
   - **Security note:** Never expose `GEMINI_API_KEY` in `client/`, Vite `VITE_*` variables, logs, or API responses. Use a billed Gemini Paid Tier project before processing real student learning materials.

## Development & Build Commands

Run all commands from the repository root (`Gaptera/`):

```bash
# Start client (http://localhost:5173) and server (http://localhost:4000) together
npm run dev

# Start workspaces individually
npm run dev:client
npm run dev:server

# Type-check client, server, and test TypeScript configs
npm run typecheck

# Build production bundles for client and server
npm run build
```

## Testing & Verification

Normal unit, integration, and E2E suites use mocked/deterministic providers and **never** contact the live Gemini API. Database integration and Playwright suites strictly target `gaptera_test` (via `MONGODB_TEST_URI` or `MONGODB_URI` with `dbName: 'gaptera_test'`).

### Unit Tests (No MongoDB required)

```bash
# Full client + server unit test suites
npm test

# Workspace unit suites
npm run test:client
npm run test:server

# Feature-specific client suites
npm run test:client:materials:library
npm run test:client:materials:details
npm run test:client:learning
npx --workspace=client vitest run src/test/memoryPalaceLayout.test.ts
npx --workspace=client vitest run src/test/subjectPalaceLayout.test.ts

# Feature-specific server suites
npm run test:server:gemini
npm run test:server:structuring
npm run test:server:structuring:pipeline
npm run test:server:visuals
npm run test:server:learning
npx --workspace=server vitest run tests/palaceAssignment.test.ts
npx --workspace=server vitest run tests/revisionAndGlobalLearning.test.ts
npx --workspace=server vitest run tests/subjects.test.ts
npx --workspace=server vitest run tests/auth.test.ts tests/googleAuth.test.ts
npx --workspace=server vitest run tests/aiCacheOptimization.test.ts
npx --workspace=client vitest run src/test/GoogleAuth.test.tsx
```

### AI Usage Diagnostics (Developer CLI)

```bash
# Summarize measured Gemini usage, cache hits, and estimated tokens avoided (default 30 days)
npm run diagnostics:ai-usage --workspace=server -- 30
```

### Database Integration Tests (`gaptera_test`)

```bash
# Full server integration suite
npm run test:integration

# Feature-specific integration suites
npm run test:integration:structuring
npm run test:integration:visuals
npm run test:integration:learning
```

### Playwright E2E Tests (`gaptera_test`)

Install Chromium once (`npx playwright install chromium`) and stop any manually running servers on ports `4000` or `5173`:

```bash
# Playwright testing ui
npx playwright test --ui
# Full Playwright E2E suite
npm run test:e2e

# Feature-specific Playwright suites
npm run test:e2e:auth
npm run test:e2e:theme
npm run test:e2e:materials
npm run test:e2e:materials:ui
npm run test:e2e:processing
npm run test:e2e:learning
```

### Opt-In Live Gemini Smoke Test

```bash
RUN_LIVE_GEMINI_SMOKE_TESTS=true npm run test:gemini:smoke
```

### Coverage

```bash
npm run test:coverage
```

## Known V1 Limitations

- **Local filesystem storage:** Uploaded PDFs and extracted visual assets are stored on local disk (`server/storage/`). On ephemeral hosting platforms (such as Render free/standard dynos without a persistent disk), local files do not survive restarts or redeploys; attach a persistent disk or adopt object storage before production scale.
- **Browser speech recognition:** Voice-based Feynman explanations use the browser-native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), which is primarily available in Chromium/Edge/Safari and falls back cleanly to typed input when unavailable.
- **Economy-only structuring:** User-initiated structuring is locked to `economy` for V1 cost control (`balanced` remains preserved internally; `visual_rich` returns `403 PROFILE_NOT_AVAILABLE`).
- **Provisional spaced repetition:** Scheduling uses fixed deterministic intervals (`30m`, `1d`, `1→3→7→14→30→60d`) with no email/push reminders or adaptive SM-2/FSRS tuning.
- **Settings page:** Currently a placeholder pending post-V1 user preference controls.
