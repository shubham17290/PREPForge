# PREPForge

[![CI](https://github.com/shubham17290/PREPForge/actions/workflows/ci.yml/badge.svg)](https://github.com/shubham17290/PREPForge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20.12-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue.svg)](https://www.typescriptlang.org)

Full-stack GATE CS practice platform. Every attempt is graded server-side against immutable question snapshots; every session is server-authoritative; every PYQ is traceable to its source paper.

**Status:** v0.9.0 · actively developed · MIT

---

## Stack

| Layer    | Tech                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| Frontend | Next.js 16 (App Router), React, TypeScript, Tailwind, Framer Motion                                 |
| Backend  | Node 22 LTS, Express 4, TypeScript                                                                  |
| Data     | PostgreSQL 16 / Neon, Prisma 7 (23 models, 5 migrations, `@prisma/adapter-pg` + WASM schema engine) |
| Testing  | Vitest (backend), Playwright (E2E)                                                                  |
| CI/CD    | GitHub Actions; Render (API) + Vercel (web)                                                         |

---

## Features

- **Practice engine** — MCQ exact-match, MSQ set-equality, NAT tolerance windows; negative marking; timed mode withholds verdicts until completion; frozen `QuestionVersion` snapshots per attempt.
- **Analytics** — 11 performance endpoints (overview, subjects, topics, difficulty, types, trend), weakness detection, streaks, mistake log, dashboard cards.
- **Study tools** — notes, bookmarks, question detail with explanations (hidden during live sessions), taxonomy navigation with accuracy heatmaps.
- **Admin** — full taxonomy CRUD, question editor with publish/reject workflow, author ≠ publisher enforcement, bulk JSON import, audit log, user management.
- **Gamification** — idempotent XP ledger, level progression, atomic grants inside attempt transactions.
- **Security** — PBKDF2-SHA512 (310k iterations), SHA-256 hashed session tokens, HttpOnly SameSite=Lax cookies, login rate limiting, account lockout, strict-key input validation, answer-leak guards.

---

## Architecture

Strictly layered backend:

```
api/<area>/*.routes.ts      HTTP: parse + validate input, shape responses
core/services/*.service.ts  business rules (practice, grading, auth, content, analytics)
core/repositories/*.repo.ts Prisma data access; transactions live here
core/grading/               pure grader: MCQ / MSQ / NAT against a frozen snapshot
ingestion/                  offline PYQ pipeline: PDF → staging JSON → importer
```

Design docs live in [`docs/`](docs/): PRD, UX/IA, DB model, API contract, frontend UX, architecture overview.

---

## Repository layout

```
apps/backend    Express API + Prisma schema/migrations/seed + ingestion scripts
apps/frontend   Next.js app (App Router) + Playwright E2E
docs/           phase design documents
render.yaml     Render blueprint for the API
```

npm workspaces: run everything from the repository root with **npm** (`package-lock.json` is the source of truth that CI and Render install from).

---

## Getting started

**Prerequisites:** Node.js 22 LTS (≥ 20.12 works; see `.nvmrc`), npm 10, PostgreSQL 16 (local, Docker, or a Neon branch).

```bash
npm ci                                   # install all workspaces
cp .env.example .env                     # then edit DATABASE_URL etc.

npm run prisma:migrate                   # apply migrations (WASM schema engine)
npm run prisma:seed                      # roles, a dev student, 1 subject, 2 topics, 3 sample questions

npm run dev                              # API on :4000, web on :3000
```

The backend reads `.env` from the repository root (or `apps/backend/.env`). Real environment variables always take precedence. The frontend reads `NEXT_PUBLIC_*` variables at build time. Every variable is documented in [`.env.example`](.env.example).

The seed creates the student login `dev-seed@gate-pyq.local` / `dev-passw0rd-1`. To show these credentials on the login page in a demo build, set `NEXT_PUBLIC_SHOW_DEMO_LOGIN=true`. They are hidden by default.

### Useful scripts

| Command                                          | What it does                                          |
| ------------------------------------------------ | ----------------------------------------------------- |
| `npm run dev`                                    | backend (tsx watch) + frontend (next dev) together    |
| `npm run lint` / `npm run typecheck`             | all workspaces                                        |
| `npm run build`                                  | compile backend to `apps/backend/dist`, build Next.js |
| `npm test --workspace backend`                   | Vitest (serial; see below)                            |
| `npm run prisma:migrate` / `npm run prisma:seed` | apply migrations / seed via `apps/backend`            |
| `npm run test:e2e --workspace frontend`          | Playwright (needs the API and web app running)        |

---

## Testing

Backend tests run with Vitest. Unit tests (grader, importer, crypto, routes with mocked repositories) need no database.

Integration tests need an **isolated** Postgres database:

```bash
export TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/gate_pyq_test
DATABASE_URL=$TEST_DATABASE_URL npm run prisma:migrate
DATABASE_URL=$TEST_DATABASE_URL npm run prisma:seed --workspace backend
npm test --workspace backend
```

Safety rails:

- The test run never reads `.env`. Vitest points `DATABASE_URL` at `TEST_DATABASE_URL`. If that is unset, DB-backed tests fail fast against an unreachable placeholder host and cannot touch your dev or production database.
- The test DB helper refuses a `TEST_DATABASE_URL` that equals the original `DATABASE_URL`.
- Test cleanup only deletes rows that the tests themselves created.

CI (`.github/workflows/ci.yml`) runs lint, tests, typecheck, build and a compiled-server smoke for the backend against a throwaway Postgres service. It also runs the format check, lint, typecheck, unit tests with a coverage floor and build for the frontend, plus a Playwright E2E job against its own throwaway Postgres.

---

## Deployment

**Backend → Render.** `render.yaml` installs with dev dependencies, generates the Prisma 7 client, compiles, and applies migrations via `scripts/migrate-wasm.mjs deploy` (`@prisma/schema-engine-wasm`). In the Render dashboard, set `DATABASE_URL`, `FRONTEND_ORIGIN` and the `SMTP_*` variables. Without SMTP, password-reset emails are not sent. Health checks: `/api/v1/health` (liveness) and `/api/v1/health/db` (database).

**Frontend → Vercel** (root directory `apps/frontend`). Recommended settings:

```
API_PROXY_TARGET=https://<your-api>.onrender.com
NEXT_PUBLIC_API_BASE_URL=/api/v1
```

`API_PROXY_TARGET` is required on Vercel: a hosted build fails if it is missing or points at a localhost/private host, instead of silently proxying `/api/*` to `127.0.0.1:4000` and 404ing every API call at runtime. (Local dev still defaults to `http://127.0.0.1:4000`.)

With these settings, the browser only calls the frontend origin and Next.js proxies `/api/v1/*` to the API. This keeps the `HttpOnly; SameSite=Lax` session cookie first-party. Calling a different site directly (e.g. `*.vercel.app` → `*.onrender.com`) would silently drop the cookie. Set the backend's `FRONTEND_ORIGIN` to the Vercel URL. Add preview URLs to `EXTRA_ALLOWED_ORIGINS` if needed.

When traffic goes through the proxy, the API sees two hops (Vercel, then Render's load balancer). Set `TRUST_PROXY=2` only after checking that Vercel passes the real client address in `X-Forwarded-For`. Otherwise, anonymous per-IP limits are shared across Vercel's egress addresses.

### Production deploy checklist

1. **Database (Neon / managed Postgres):** use the pooled connection string with `?sslmode=require`. Confirm all migrations apply with `ALLOW_REMOTE_MIGRATE=1 DATABASE_URL=<url> npm run prisma:migrate` (Render's `buildCommand` does this automatically via `render.yaml`). Do **not** run `prisma:seed` against production.
2. **Render (`gate-pyq-backend`, Node 22):** set `DATABASE_URL`, `FRONTEND_ORIGIN=https://<your-app>.vercel.app` (exact origin, no trailing slash — also used for password-reset links), `ALLOW_REMOTE_MIGRATE=1` (already in `render.yaml` for Neon), `TRUST_PROXY=2` when fronted by Vercel rewrites, `COOKIE_SAMESITE=lax`, and `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` for password-reset email. Add Vercel preview origins to `EXTRA_ALLOWED_ORIGINS` if needed. Deploy `main` and wait for the deploy to go live.
3. **Vercel (root directory `apps/frontend`):** set for Production (and Preview if desired):
   - `NEXT_PUBLIC_API_BASE_URL=/api/v1`
   - `API_PROXY_TARGET=https://<your-api>.onrender.com` (no trailing slash)
   - `NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app`
   - `NEXT_PUBLIC_SHOW_DEMO_LOGIN=false`

   `NEXT_PUBLIC_*` values are inlined at build time — **Redeploy** Vercel after changing them.

4. **Post-deploy smoke check** (read-only):

   ```bash
   curl -fsS https://<your-api>.onrender.com/api/v1/health
   curl -fsS https://<your-api>.onrender.com/api/v1/health/db
   curl -fsS https://<your-app>.vercel.app/api/v1/subjects   # verifies Vercel → Render proxy + DB
   ```

   Then in the browser: register/login on `https://<your-app>.vercel.app` (session cookie must persist across `/dashboard` refresh) and complete a 1-question practice session.

---

## Security notes

- Passwords: PBKDF2-SHA512, 310k iterations, computed off the event loop. Logins for unknown emails pay the same hashing cost, so response timing does not reveal which emails are registered.
- Sessions: random 256-bit tokens. Only their SHA-256 is stored. A password reset revokes all sessions and any outstanding reset links in one transaction.
- Rate limits: login, register, password reset, plus a global per-client limit. `TRUST_PROXY` must match your hosting (Render: `1`), so per-IP limits see real client addresses.
- CSRF: SameSite=Lax cookies plus an `Origin` allow-list check on every state-changing request.

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for local
setup, the checks CI runs, and the pull-request process. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md); report security issues privately as
described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Shubham Maurya
