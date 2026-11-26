# Gaptera Architecture

## Monorepo Overview

Gaptera uses **npm workspaces** at the repository root to manage two decoupled TypeScript applications alongside project documentation:

- `client/` (`@gaptera/client`) — Browser SPA built with React 19, Vite, Tailwind CSS v4, and React Router.
- `server/` (`@gaptera/server`) — REST API built with Node.js, Express, TypeScript, and Mongoose.
- `docs/` — Architectural notes and technical documentation.

## Separation of Responsibilities

- **Frontend (`client/src/`)**
  - `pages/` — Top-level route views.
  - `components/` — Reusable UI components.
  - `hooks/` — Custom React hooks.
  - `services/` — HTTP client helpers and API communication.
  - `types/` — Shared TypeScript interfaces and API response types.
  - `utils/` — Pure frontend helper functions.

- **Backend (`server/src/`)**
  - `config/` — Environment loading (`dotenv`) and database connection management (`mongoose`).
  - `routes/` — Express route definitions grouped by resource.
  - `controllers/` — HTTP request/response handlers delegating business logic to services.
  - `services/` — Domain and application logic isolated from HTTP transport.
  - `models/` — Mongoose schemas and data models.
  - `middleware/` — Cross-cutting Express middleware (404 handling, centralized error handling, etc.).
  - `utils/` — Shared backend utilities such as structured logging.

## Development Workflow

1. Root scripts delegate to workspace scripts (`--workspace=client`, `--workspace=server`).
2. Local CORS on the backend allows requests from `CLIENT_ORIGIN` (`http://localhost:5173` by default).
3. Health checks are exposed at `GET /api/health` to verify backend availability.
