# CLAUDE.md — Project Conventions, Commands & Decisions

## Overview
Trend-Aware Video Idea Engine — mobile-first, Arabic-first (RTL, Egyptian Arabic default, MSA & English supported) web app + PWA helping creators decide what short vertical (9:16) video to shoot next, why, and how to shoot it.

## Key Decisions
1. **Next.js 15 (App Router, TypeScript) + Tailwind CSS v4**: Unified SSR + API + UI + PWA stack, runs with one command.
2. **Drizzle ORM + SQLite (`better-sqlite3`, WAL mode)**: Zero-daemon local persistence; no Postgres/Docker in environment. All user-scoped reads/writes go through `src/db/scoped.ts` enforcing `userId`/`role` authorization in the DB access layer (plus `drizzle/postgres-rls.sql` provided for managed Postgres deployment).
3. **Provider-Agnostic AI Layer (`src/ai/`)**: Supports Gemini, OpenAI, Anthropic, and a clearly labelled `mock` provider when no key is configured. Uses `fast` tier for classification/critique and `strong` tier for final synthesis/scripts.
4. **Honesty & Provenance Rules**:
   - Real observed data (`dataOrigin: 'real' | 'manual'`) is strictly separated from mock/demo data (`dataOrigin: 'mock'`).
   - All collected external text is untrusted: sanitized before storage, wrapped in data delimiters in prompts, and never executed as instructions.
   - Expired trends and unverified memes are never used to generate ideas.
   - Algorithm knowledge entries must be `approved` to be used by the idea engine.

## Commands
- `npm run dev` — Start development server (port 3000)
- `npm run build` — Production build
- `npm start` — Run production server (one documented command after build, or `npm run app` to migrate + seed + start)
- `npm run db:migrate` — Apply SQLite schema migrations / push
- `npm run db:seed` — Seed initial platform rules, verified algorithm knowledge, and admin/demo setup
- `npm test` — Run Vitest unit, integration & authorization tests
- `npm run test:e2e` — Run Playwright mobile-viewport E2E tests
- `npm run eval` — Run the 20-profile idea quality evaluation suite

## Coding Conventions
- RTL-first UI: use logical CSS (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) instead of `left`/`right` wherever possible, and `<bdi dir="auto">` for mixed Arabic/English/Franco strings.
- Never put API keys in client components or git; keep secrets in `.env.local` (ignored by git).
- Validate all API inputs and AI outputs with Zod schemas.
- Keep `PROGRESS.md` updated after every milestone and commit to git at each passing milestone.
