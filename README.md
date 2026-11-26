# Gaptera

Gaptera is an AI-powered active-learning platform that helps students identify gaps in their understanding through active recall, the Feynman Technique, and a 3D Memory Palace.

## Monorepo Structure

- `client/` — Frontend application (React 19, TypeScript, Vite, Tailwind CSS, React Router)
- `server/` — Backend API server (Node.js, Express, TypeScript, Mongoose)
- `docs/` — Project and architectural documentation

## Prerequisites

- Node.js (v20+ recommended)
- npm (v10+ recommended)
- MongoDB (optional at initial setup; connection URI configured via `server/.env`)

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
