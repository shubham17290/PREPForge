# AGENTS.md — PrepForge AI Agent Instructions

Practical rules for AI coding agents working in this repository. Read this
before making changes. For full architecture details, see
`docs/ARCHITECTURE-OVERVIEW.md` (this file only summarizes what agents need).

## 1. Project identity

**PrepForge** (GATE CS & IT PYQ Practice Platform) is a full-stack preparation
platform for GATE CS & IT aspirants: subject/topic-wise Previous Year Question
practice, server-authoritative grading, performance analytics, notes/bookmarks,
and admin content management.

Actual stack:

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript, Prisma
- **Database:** PostgreSQL (Neon in deployment; local/isolated Postgres for tests)
- **Testing:** Vitest (unit + integration), Playwright (E2E)

Monorepo layout: npm workspaces — `apps/backend`, `apps/frontend`, `docs/`.

## 2. Architecture rules

Backend layering is strict and one-directional:

```text
Route          (src/api/<domain>/*.routes.ts)
  ↓
Service/Domain (src/core/services/*.service.ts)
  ↓
Repository     (src/core/repositories/*.repo.ts)
  ↓
Prisma
  ↓
PostgreSQL
```

- **Prisma access belongs in repositories.** Only repository files talk to
  PrismaClient.
- **Routes stay thin:** parse/validate input, call a service, shape the
  response envelope and status code. No business logic in routes.
- **Business logic belongs in services/domain** (grading rules, session
  lifecycle, analytics derivation, ownership checks).
- **Do not bypass the repository layer** to reach Prisma from a route or
  service without an explicit architectural reason stated in the task.
- Cross-cutting utilities live in `src/core/` (config, errors, middleware,
  validation, `utils/http.ts`, `utils/crypto.ts`).
- Frontend: route files in `src/app/**` stay thin; real UI and data fetching
  live in `src/features/**`. API calls go through `src/lib/api.ts` +
  `src/services/index.ts`. Wire types are snake_case in `src/types/api.ts`.
- Response envelope is universal: `{ success, data | error }`; list DTOs are
  snake_case at the wire boundary.

## 3. Database safety (critical)

- **NEVER** reset, wipe, drop, truncate, or destructively modify a database
  unless the task explicitly instructs it.
- **NEVER** run tests against the production Neon database.
- Integration tests must use the isolated test-DB mechanism already in the
  repo: `apps/backend/src/__tests__/helpers/test-db.ts`
  (`getTestDatabaseUrl()` / `createTestPrismaClient()`).
- `TEST_DATABASE_URL` **must not silently fall back** to production
  `DATABASE_URL`. The helper fails fast if it is missing, empty, or equal to
  `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — do not weaken this guard.
- Do not create or modify Prisma migrations unless the task genuinely requires
  a schema change. Prefer no migration over an unnecessary one.
- Backend integration suites share **one** test database;
  `apps/backend/vitest.config.ts` sets `fileParallelism: false` for this
  reason. Do not make integration test files run in parallel.
- **Local verification must target isolated PostgreSQL explicitly.**
  `@prisma/client` auto-loads `.env`, and a local `.env` may resolve
  `DATABASE_URL` to production Neon. Before any test or Prisma command run
  locally, set `DATABASE_URL`, `TEST_DATABASE_URL`, and
  `DATABASE_URL_UNPOOLED` in the shell to isolated local databases and
  confirm the resolved host is **not** `*.neon.tech`. CI does the equivalent
  with ephemeral service databases (`.github/workflows/ci.yml`); local runs
  must not silently fall back to `.env` defaults.

## 4. PYQ / content integrity

- **Never fabricate GATE questions.**
- **Never invent** answers, options, marks, explanations, paper numbers,
  shifts, or any source metadata.
- **Preserve source-provided null/missing information as null.** Keyless
  drafts stay keyless; `null` must not become `0`, `""`, or a guessed value.
- Follow the existing content lifecycle: draft → review → publish. An author
  must not publish their own question (author ≠ reviewer).
- **Published `QuestionVersion` rows are immutable snapshots.** Never update
  or rewrite a published version; publish creates a new version instead.
- Attempts pin the frozen `QuestionVersion` snapshot, so practice history and
  analytics must remain reconstructable after content edits.
- Raw PDFs under `apps/backend/data/raw/CS/` are immutable pipeline inputs.
- Ingestion runs offline via `apps/backend/src/ingestion/*` + scripts only —
  it is not exposed through HTTP routes.

## 5. Practice rules (do not redesign)

- Practice sessions are built from **published questions only**.
- Once started, the question pool is **frozen**
  (`frozenPoolSnapshot` + `selectionMetadata` in session config) and must
  never be regenerated mid-session.
- **Grading is server-authoritative** (`src/core/grading/grading.service.ts`).
  The client only submits answer payloads; it never computes final verdicts
  the server must trust.
- The client **must not choose or supply arbitrary QuestionVersion IDs**; the
  server resolves versions from the frozen pool.
- **Correct answers, tolerances, and explanations must not be leaked during
  active practice.** For timed in-progress sessions the verdict
  (`is_correct` / `marks`) is withheld until completion; do not surface answer
  keys in session responses or UI before the allowed moment.
- **Session ownership is enforced**: non-owner access returns 404 (not 403)
  for student-scoped resources.
- Preserve existing **MCQ / MSQ / NAT** contracts and open decisions:
  OD-01 (GATE negative marking), OD-03 (MSQ partial credit + NAT tolerance),
  OD-06 (unanswered at submit = skipped, never negative).
- Frozen grading inputs: attempts reference immutable question snapshots, not
  the live `questions` row.

## 6. Testing rules

Actual commands (from `package.json` files — do not invent alternatives):

| Task | Command |
| --- | --- |
| Backend unit + integration | `npm run test --workspace backend` (Vitest) |
| Frontend E2E | `npm run test:e2e --workspace frontend`, or `npx playwright test` from `apps/frontend` |
| Backend lint | `npm run lint --workspace backend` |
| Backend typecheck | `npm run typecheck --workspace backend` |
| Frontend lint | `npm run lint --workspace frontend` |
| Frontend typecheck | `npm run typecheck --workspace frontend` |
| Build (all workspaces) | `npm run build` |
| Format check | `npm run format:check` |

Notes:

- Integration tests require `TEST_DATABASE_URL` (isolated local Postgres or a
  dedicated Neon test branch). They fail fast without it — that is intended.
- E2E expects the backend on `:4000` (with the test DB) and the frontend built
  and served; `apps/frontend/playwright.config.ts` starts `npm run start` on
  `:3000` via `webServer`.
- Backend test files live in `apps/backend/src/__tests__/*.test.ts`
  (unit + integration mixed; integration ones use `helpers/test-db.ts`).
- E2E specs live in `apps/frontend/e2e/*.spec.ts`.

**Known pre-existing failures — report separately, do not "fix" silently:**

- Backend `npm run typecheck` fails with ~12 pre-existing errors confined to
  the ESM-style ingestion layer (`src/ingestion/pdf-extractor.ts`,
  `staging.ts`, `question-parser.ts`, `src/__tests__/pyq-import.test.ts`).
  Documented in `docs/ARCHITECTURE-OVERVIEW.md` §10.2. The repository is
  **not fully green** on backend typecheck today.
- Frontend typecheck is expected clean (0 errors) — treat new frontend
  typecheck errors as yours.
- When reporting results, distinguish **pre-existing failures** from failures
  introduced by the current change.

## 7. Change discipline

- **Inspect before modifying:** read the relevant files and surrounding
  context first; search for existing patterns and reuse them.
- Make the **smallest change** that solves the assigned task.
- Avoid unrelated refactoring, reformatting churn, or opportunistic cleanups.
- **Preserve existing contracts** (API shapes, DB constraints, UI test IDs,
  grading behavior) unless the task explicitly changes them.
- **Add or update focused tests** for behavior changes. Do not weaken, skip,
  or delete existing assertions to make a run pass.
- **Verify changed files** with the appropriate lint/typecheck/tests before
  reporting done.
- **Report pre-existing failures separately** from anything your change
  introduced.
- **Stop when the assigned task is complete** (see Scope rule). Do not
  "improve" beyond the request.

## 8. Git discipline

- **Do not commit, amend, revert, push, open PRs, or touch branches unless
  the task explicitly authorizes it.** Leaving changes in the working tree
  for review is the default outcome of any task.
- Commit subjects follow the current **task-ID prefix convention**, e.g.:

  ```text
  T24.4 Notes Module — ...
  T23.3 Fix — START-anchored deadline ...
  12G-T21 — Practice backend contract alignment ...
  ```

- Do **not** invent a new branching strategy yet.
- Do **not** configure automated commits, hooks, or bots yet.
- Do not commit secrets, `.env` files, or real connection strings (`.env` is
  git-ignored; only `.env.example` is tracked).
- Leave unrelated working-tree files alone; stage only what the task changed.

## 9. Production safety

- **No production DB changes** during normal development or testing.
- **No destructive commands** (DROP/DELETE/TRUNCATE/reset/migrate --force)
  against production or shared databases.
- **No deployment changes** (`render.yaml`, hosting, CI) unless explicitly
  requested by the task.
- **No secret values committed.** Use `.env.example` placeholders only.
- Never point test runs, scripts, or one-off queries at the production
  `DATABASE_URL`.

## 10. Scope rule (most important)

> An agent must complete **ONLY the assigned task**. It must not automatically
> continue to the next phase or task.

- If the task says **STOP**, stop — even if obvious follow-up work remains.
- Do not create extra files, agents, configs, migrations, or cleanups that were
  not requested.
- If you discover a real bug or gap outside the assigned scope, **report it**
  rather than fixing it silently (unless the task explicitly allows it).
- When acceptance criteria are given, treat them as the finish line: verify,
  report, and stop.

## 11. Development task workflow

Every AI-assisted development task in this repository follows one lifecycle.
Task/phase instructions define _what_ to finish; this section defines _how_
to get there without collateral damage.

```text
TASK → AUDIT → SCOPE → IMPLEMENT → VERIFY → REVIEW → REPORT → STOP
```

- **TASK** — read the assignment fully, including its scope/STOP rules.
- **AUDIT** — before changing anything: read the target files and their
  surroundings, search for existing patterns/helpers, and inspect git/CI
  state (§7 "Inspect before modifying"). Never skip this step.
- **SCOPE** — restate the bounded change set: which files may change and what
  is explicitly out of scope. No unrelated refactoring, no opportunistic
  cleanups, no "while I'm here" fixes — report out-of-scope findings instead
  (§7, §10).
- **IMPLEMENT** — smallest change that satisfies the task; respect content
  integrity (§4), architecture (§2), and database safety (§3, §9).
- **VERIFY** — run the checks appropriate to the changed files using the real
  commands in §6, against **isolated local databases only** (§3). Separate
  pre-existing failures from failures your change introduced (§6).
- **REVIEW** — diff the working tree against the scope: only intended files
  changed? contracts preserved? acceptance criteria met?
- **REPORT** — produce the final report (template below), then **STOP**. Do
  not start the next phase or task even if it is an obvious follow-up (§10).

### Final report template

Every task's final report must state:

1. **Files changed** — exact paths (or "none").
2. **Implementation summary** — what was done and why, briefly.
3. **Tests run** — exact commands executed.
4. **Verification results** — pass/fail per command.
5. **Pre-existing failures** — anything already red before the change, listed
   separately from item 4 (§6).
6. **Safety checks** — production DB contact (must be NO for normal tasks),
   schema/migration/seed/CI changes, destructive operations.
7. **Remaining issues** — gaps discovered but left untouched because they
   are out of scope.

## 12. Specialized agent roles

Development tasks may be handled by logical agent roles — **Orchestrator,
Backend, Frontend, Testing, Review** — defined in `AGENT-ROLES.md`. They are
responsibility boundaries, not separate processes, and they inherit every
rule in this file. Non-negotiable kernel:

- No role has implicit access to the production database (§3, §9).
- No role has implicit Git write authorization — commits/pushes only when
  the task explicitly authorizes them (§8).
- No role may silently expand scope (§10) or bypass the §11 lifecycle.
- Every role returns the completion contract from `AGENT-ROLES.md` and
  **STOP**s when its assigned responsibility is done.
- The Orchestrator coordinates handoffs and reports; it does not override
  this file, the user's boundaries, or its own authorization limits.
- Coordination on bounded tasks — task intake, routing, handoffs, the
  review PASS/FAIL loop, fix-cycle limit, and BLOCKED escalation — follows
  the **Coordination workflow** section of `AGENT-ROLES.md`.
