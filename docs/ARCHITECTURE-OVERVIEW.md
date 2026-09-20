# ARCHITECTURE OVERVIEW — GATE CS & IT PYQ Practice Platform

> Reverse-engineered from the working tree on `main` @ `feac235` (clean tree).
> This document describes **what is actually implemented**, not just what the
> Phase 1–5 design docs specify. Where they disagree, that is called out.

---

## 1. System Shape

npm-workspaces monorepo, two deployable apps, one shared type/config base.

```
gate-cs-and-it-pyq-acer/
├── apps/
│   ├── backend/     Express 4 + TypeScript + Prisma 5 + PostgreSQL (Neon)
│   └── frontend/    Next.js 16 (App Router) + React 18 + Tailwind 3
├── docs/            Phase 1–5 approved design docs + this overview
├── .agents/ .claude/ Neon agent skills (skills-lock.json pinned)
├── .kilo/           Kilo worktree metadata (valley-session worktree on disk)
├── render.yaml      Backend web service only (frontend deployed separately)
└── tsconfig.base.json / .prettierrc / .editorconfig
```

**Runtime topology**

```
Browser ──(cookie session, credentials: include)──▶ Backend :4000 /api/v1
   │                                                      │
   └── Next.js :3000 (App Router, CSR data fetching)      └── Prisma ──▶ PostgreSQL (Neon)
```

- Frontend is **client-rendered for data**: server components only resolve
  params and compose `<RequireAuth>` guards; all data goes through
  `fetch(credentials: "include")` from the browser.
- Auth transport = **HttpOnly cookie** (`gate_pyq_session`, SameSite=Lax,
  Secure in prod). The raw token is never stored; only its SHA-256 lands in
  `sessions.token_hash` (see `core/utils/crypto.ts`, `core/middleware/auth.ts`).

---

## 2. Backend Architecture

### 2.1 Layering (strict, one direction)

```
HTTP  api/<domain>/<domain>.routes.ts   validation (Validator) + envelope + status codes
 ↓
      core/services/*.service.ts        business rules, transactions, orchestrat
 ↓
      core/repositories/*.repo.ts       all Prisma access (only place Prisma is touched)
 ↓
      PostgreSQL
```

Cross-cutting, used by every layer:

| Path | Responsibility |
|---|---|
| `core/config/env.ts` | Typed config + **all enum value sets** (roles, question types, difficulties, statuses, practice modes, session statuses) |
| `core/errors/index.ts` | `AppError` + **central error-code registry** (`AUTH_*`, `FORBIDDEN_*`, `CONFLICT_*`, `VALIDATION_*`, …) + factory helpers |
| `core/utils/http.ts` | `asyncHandler`, `ok()`, `requestId()`, cookie set/clear, `pageParams`/`paginationMeta`, `clientIp` |
| `core/utils/crypto.ts` | PBKDF2 password hashing (310k iters, sha512) + SHA-256 token hashing |
| `core/validation/schema.ts` | Hand-rolled `Validator`: `strictKeys` (rejects unknown keys), `string/int/uuid/enumOf/boolean/stringArray`, `finish()` |
| `core/middleware/auth.ts` | `authenticate`, `optionalAuthenticate`, `requireAuth`, `authorize(...roles)`, `assertOwnership`, `requirePrincipal` |
| `core/middleware/rate-limit.ts` | In-memory fixed-window limiter (per IP+email for login) |

### 2.2 Composition root — `src/index.ts`

Middleware chain, in order:

1. `x-powered-by` disabled
2. **request-id** middleware → `X-Request-Id` always echoed
3. security headers (`nosniff`, `X-Frame-Options: DENY`)
4. **CORS** — single approved origin from `FRONTEND_ORIGIN`, `Allow-Credentials: true`, manual `OPTIONS` → 204
5. `express.json({ limit: "256kb" })`
6. `/api/v1` router (health + 7 domain routers)
7. catch-all 404 → normalized envelope (never a bare response)
8. global error handler → unwraps `AppError` (and Express `entity.parse.failed` → 400 `MALFORMED_REQUEST`); unexpected errors are logged server-side with the request id and returned as `INTERNAL_ERROR` with `{field: "request_id"}`

### 2.3 Universal response envelope (Phase 4 §4)

```jsonc
// success
{ "success": true, "data": { /* ... */ } }
// failure
{ "success": false, "error": { "code": "…", "message": "…", "details": [{ "field", "code", "message?" }] } }
```

Pagination meta: `{ page, page_size, total }`. All list DTOs are
**snake_case at the wire boundary**, mapped from camelCase Prisma models inside
the routes/services.


---

## 3. Database Layer (Prisma)

`apps/backend/prisma/schema.prisma` — 20 models, snake_case tables/columns via
`@map`/`@@map`, named constraints/indexes (`uq_*`, `ix_*`). Conventions:
fixed value sets = `text` + CHECK constraints (in migration SQL, since Prisma
cannot express them); extensible sets = lookup tables.

| Group | Models |
|---|---|
| Users & access | `Role`, `User`, `Session`, `PasswordResetToken` |
| Taxonomy | `Subject`, `Chapter`, `Topic`, `Subtopic` |
| Content | `QuestionType`, `QuestionSource`, `Question`, `QuestionVersion`, `QuestionOption`, `QuestionNumericAnswer` |
| Practice | `PracticeMode`, `PracticeSession`, `Attempt` |
| Student | `Bookmark`, `Note` |
| Governance | `QuestionReport`, `AuditLog` (`BigInt` autoincrement PK) |

Key design points:

- `Question` = mutable **live** row (body, status, lifecycle); `QuestionVersion`
  = **immutable snapshot** written on publish. `Attempt.questionVersionId`
  points at the frozen version, so grading never reads live content.
- `QuestionSource` identity = `(examYear, paperNumber, shift, questionNumber)`;
  because Postgres treats NULLs as distinct, the **deterministic source name**
  is the real dedupe anchor for PYQ imports.
- `QuestionNumericAnswer` carries `numericValue`, `toleranceAbs`,
  `toleranceRel`, `unit`, `precision` at `Decimal(20,8)` (NAT grading).
- Migrations: `20260823185000_init`, `20260828101248_negative_marks_precision`,
  `20260909030333_add_question_number_to_question_source`.
- `prisma/seed.ts` seeds roles, lookup tables and demo data.

---

## 4. API Surface (`/api/v1`)

| Method + path | Auth | Purpose |
|---|---|---|
| `GET /health` | public | liveness (`render.yaml` health check) |
| `POST /auth/register` | public | create student (optional `target_subject_id`) |
| `POST /auth/login` | public + login rate limit | sets `gate_pyq_session` cookie |
| `POST /auth/logout` | session | revokes session, clears cookie |
| `GET /auth/me` | session | current user + role |
| `POST /auth/reset-password` | public + 3/min limit | persists reset token (no mail transport — out of MVP scope) |
| `GET /subjects` | optional session | active subjects; adds **personal accuracy** when authenticated |
| `GET /subjects/:id` | optional session | subject detail |
| `GET /subjects/:id/topics` | session | topics + question counts |
| `GET /subjects/:id/topics/:topicId/questions` | session | paged public question view |
| `GET /questions` | session | filters: subject, topic, year, difficulty, type, question_number, source_id, sort, page; `include_answer=true` is **admin-only** |
| `GET /questions/:id` | session | non-published questions 404 for students; explanation + answers only for moderator/admin |
| `POST /practice-sessions` | session | create session (mode, filters, timed, question_count) |
| `POST /practice-sessions/:id/start` | session | activate + freeze pool |
| `POST /practice-sessions/:id/attempts` | session | submit answer → graded response (201 new / 200 re-answer) |
| `POST /practice-sessions/:id/complete` | session | finalize; `unanswered_policy` fixed to `"skipped"` (OD-06) |
| `GET /practice-sessions/:id` | session | session state |
| `GET /practice-sessions/:id/questions` | session | frozen question list |
| `GET /practice-sessions/:id/result` | session | score, per-question correctness, time |
| `GET /bookmarks` · `POST /bookmarks` · `DELETE /bookmarks/:id` | session | IDOR-checked (404 vs 403 distinguished) |
| `GET /mistakes` | session | incorrect-attempt pool, paged |
| `GET /performance/overview` · `/subjects` · `/topics` | session | derived analytics |
| `GET /dashboard/summary` · `/subjects` · `/topics` · `/weak` | session | dashboard + weak-topic recommendation (config-driven threshold) |
| `GET/POST/PUT/DELETE /admin/subjects` · `/admin/topics` | **admin** | taxonomy CRUD (soft deactivate) |
| `GET/POST/PUT /admin/questions`, `POST .../publish`, `POST .../reject` | admin (+ moderator read/review) | question lifecycle; **author cannot publish own question** |
| `GET /admin/users`, `PATCH /admin/users/:id` | **admin** | role/status change; disabling revokes all sessions |
| `GET /admin/audit` | **admin** | audit trail by entity/actor |

RBAC model: `student` < `moderator` (read + review/publish questions) < `admin`
(everything). Every admin route runs `authenticate` at router level first.


---

## 5. The Practice Loop (the core of the product)

```
POST /practice-sessions
  → practice.service.createSession        resolve PracticeMode code, persist config JSON
POST /:id/start
  → practice.repo.findEligiblePublishedQuestions   filtered SELECT over published questions
  → freeze pool  (frozenPoolSnapshot + selectionMetadata in PracticeSession.config)
POST /:id/attempts
  → practice.repo.upsertAnswer            (idempotent per session+question; response_version++)
  → grading.service.gradePracticeAnswer   reads the FROZEN QuestionVersion snapshot only
                                          ⇒ correctness, marks, negative marks applied
POST /:id/complete
  → practice.repo.calculateSessionScore   Σ marks over frozen versions
  → practice.repo.getMaxPossibleMarks     denominator for the score
  → status = completed → returns canonical result payload
GET /:id/result → same canonical payload (one contract, two entry points)
```

Grading rules implemented in `core/grading/grading.service.ts`:

- **MCQ** — exact single-option match ⇒ `marks`; wrong ⇒ `-negativeMarks`
- **MSQ** — set equality ⇒ `marks`; partial/incorrect ⇒ negative per policy
- **NAT** — numeric compare using `toleranceAbs` / `toleranceRel` (plus unit/precision)
- Skipped (no attempt) ⇒ 0 marks, never negative (OD-06 `"skipped"`)

Session statuses: `in_progress → completed` (also `submitted`, `abandoned`;
abandon window from `config.practice.abandonWindowMs`, default 24 h).

---

## 6. Ingestion Pipeline (offline, never routed)

`apps/backend/src/ingestion/*` — operates on the 24 immutable PDFs in
`apps/backend/data/raw/CS/` (2007 → 2026 CS papers). **Imported only by
`apps/backend/scripts/*`; no HTTP route reaches it.**

```
pdf-extractor   pdf-parse → text, page count; parseGATEFileName → {year, paper}
   ↓
question-parser detectQuestionBoundaries + parseQuestion
                (marks ranges "Q.1 – Q.5 carry ONE mark each",
                 option/type detection, answer keys)
   ↓
validator       VALID | WARNING | INVALID + issues
duplicate-detector  buildSourceIdentity + checkAllDuplicates (in-batch)
   ↓
staging         StagedQuestion / StagingOutput → data/staging/staged_*.json + report_*.md
   ↓
pyq-importer    plan → verify → import (per-question atomic transaction)
```

Importer invariants (Phase 12F.2):

- Exhaustive **pre-flight** classification (IMPORTABLE / SKIP) *before* the first
  write; config resolution never creates reference data.
- **Keyless draft policy** — nothing is fabricated: staged marks/options/answers
  are mapped verbatim, `null` stays `null`, no answer key invented, nothing is
  published and no `QuestionVersion` snapshot is written.
- Idempotent on the deterministic source name (`buildPyqSourceName`).
- Bounded retry for transient Neon failures (`withDbRetry`, `isTransientDbError`)
  plus post-import `verifyPyqImport` and an audit entry.


---

## 7. Frontend Architecture (Next.js App Router)

```
src/app/**            route files: resolve params → guard → render feature component
src/features/**       one file per feature area; all real UI + data fetching lives here
src/components/ui     design system: Button, Card, Field, Overlay(Modal/Toast), States(Spinner/Empty/Error)
src/components/layout Navbar, Breadcrumb, Pagination, RequireAuth / RequireAdmin guards
src/lib/api.ts        single fetch client: unwraps envelope, throws ApiError(+fieldErrors)
src/services/index.ts typed service functions — authService, subjectsService,
                      questionsService, practiceService, studentService,
                      analyticsService, adminService
src/hooks             useAuth() (React Context), useRequireAuth/useRequireRole, useApi
src/types/api.ts      hand-written wire types (snake_case) + Paginated<T>
```

Routes: `/` (landing), `/login`, `/register`, `/reset-password`, `/dashboard`,
`/subjects`, `/subjects/[subjectId]/topics`, `/questions/[id]`, `/practice`,
`/practice/[sessionId]`, `/results/[sessionId]`, `/bookmarks`, `/mistakes`,
`/analytics`, `/profile`, `/admin` (plus `/admin/questions`,
`/admin/questions/new`, `/admin/questions/[id]/edit`, `/admin/subjects`,
`/admin/topics`, `/admin/audit`).

Conventions worth noting:

- Data is fetched **client-side**; route files are thin server components that
  await `params` (Next 16 async params) and then delegate to a feature component.
- Auth state comes from `AuthProvider` (React Context) → `GET /auth/me` on mount.
  Guards are components, not middleware — `RequireAuth` renders `null` for guests
  (redirect handled in the hook) and a spinner while loading.
- Styling: Tailwind 3 with semantic tokens (`text-ink`, `text-muted`,
  `text-primary`) — see `styles/globals.css` + `tailwind.config.js`.
- Admin UI is grouped into 3 feature files: dashboard/audit, question editor,
  taxonomy.

---

## 8. Testing

| Layer | Tool | Location | Notes |
|---|---|---|---|
| Backend unit | Vitest | `practice.service.test.ts`, `practice.repo.test.ts` | stubbed repos |
| Backend integration | Vitest + supertest | `practice.integration.test.ts`, `content-integrity.test.ts`, `pyq-import.test.ts` | real Express → Prisma → **isolated Postgres** via `TEST_DATABASE_URL`; `fileParallelism: false` (shared DB + global sweeps) |
| Frontend E2E | Playwright | `e2e/practice.spec.ts`, `e2e/routes.spec.ts` | `webServer: npm run start` on :3000 |

`__tests__/helpers/test-db.ts` is the isolation gate: it **fails fast** when
`TEST_DATABASE_URL` is missing and never falls back to the production
`DATABASE_URL`.

Commands: `npm run typecheck|lint|build` (all workspaces), `npm test` in
`apps/backend`, `npm run test:e2e` in `apps/frontend`, and
`apps/backend/scripts/smoke-test.ps1` for API smoke checks.

---

## 9. Configuration & Deployment

| Variable | Consumer |
|---|---|
| `DATABASE_URL`, `TEST_DATABASE_URL`, `NEON_BRANCH`, `DATABASE_URL_UNPOOLED` | Prisma / tests (Neon Postgres) |
| `PORT`, `FRONTEND_ORIGIN`, `NODE_ENV`, `NEXT_PUBLIC_API_BASE_URL` | backend / frontend |
| `SESSION_TTL_HOURS`, `RATE_LIMIT_*`, `AUTH_LOCKOUT_*`, `PAGE_SIZE_*`, `PRACTICE_*`, `PBKDF2_ITERATIONS`, `AUDIT_DISABLED` | optional tuning, all defaulted in `core/config/env.ts` |

Deployment: `render.yaml` defines **only the backend** web service
(`npm ci && npm run build --workspace backend` → `npm run start --workspace backend`,
health check `/api/v1/health`). The frontend is deployed separately.


---

## 10. Known Gaps / Risks Observed in the Working Tree

1. **`README.md` is stale** — it claims "Phase 6 foundation only; no application
   features are implemented", while the tree actually contains a complete practice
   loop, admin CRUD, analytics and the ingestion pipeline.
2. **Backend `npm run typecheck` currently fails with 12 errors**, all confined to
   the ESM-style ingestion layer and its test (pre-existing):
   - `ingestion/pdf-extractor.ts` (3) and `ingestion/staging.ts` (1): `import.meta`
     is illegal under the CommonJS `tsconfig.json`
   - `ingestion/pdf-extractor.ts` (2 more): private `PDFParse.load` / `.doc` access
   - `ingestion/question-parser.ts` (2): unused `OPTION_PATTERNS`,
     `STANDALONE_OPTION_LABEL_PATTERN`
   - `src/__tests__/pyq-import.test.ts` (6): `second.verification` possibly `null`

   The ingestion layer runs through `tsx`/scripts, but it does not compile under
   `tsc`, and it **is** inside `rootDir: src` / `include: src/**/*.ts`, so it feeds
   `npm run build` for the backend. *(Frontend `tsc --noEmit` is clean: 0 errors.)*
3. **Stray duplicate tree `apps/apps/backend/data/staging/`** — 44 leftover staging
   artifacts from a path-resolution bug; safe to delete.
4. **In-memory rate limiter** — single-instance only; needs Redis for horizontal scale.
5. **Password reset has no email transport** — the token is persisted but never delivered.
6. **`Note` and `QuestionReport` models exist in the schema but have no routes yet.**
7. `apps/backend/scripts/` and the repo root hold many `debug-*` / `tmp-*` /
   `fix_r2_step*.py` / `*.log` scratch files — not part of the architecture.

