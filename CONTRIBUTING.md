# Contributing to PREPForge

Thanks for your interest in PREPForge — a full-stack GATE CS practice platform
(Next.js frontend, Express + TypeScript backend, PostgreSQL via Prisma). This
guide covers local setup, the checks CI runs, and how to land a change.

Please also read the [Code of Conduct](CODE_OF_CONDUCT.md). For security
issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Prerequisites

- Node.js 22 LTS (≥ 20.12 works; see `.nvmrc`)
- npm 10
- PostgreSQL 16 (local, Docker, or a Neon branch)

## Local setup

Run everything from the repository root — this is an npm-workspaces monorepo
(`apps/backend`, `apps/frontend`) and the root `package-lock.json` is the
source of truth.

```bash
npm ci                                   # install all workspaces
cp .env.example .env                     # then edit DATABASE_URL etc.

npm run prisma:migrate                   # apply migrations (WASM schema engine)
npm run prisma:seed                      # roles, a dev student, sample questions

npm run dev                              # API on :4000, web on :3000
```

Every environment variable is documented in [`.env.example`](.env.example).
Never commit a real `.env` file or credentials. The seed creates a local dev
login (`dev-seed@gate-pyq.local`); it is for local development only — never
seed a production database.

## Checks

CI (`.github/workflows/ci.yml`) runs three jobs — Backend, Frontend, and E2E
(Playwright) — and all of them must pass. Run the equivalents locally before
opening a pull request:

```bash
npm run format:check                     # Prettier, whole repo
npm run lint                             # ESLint, all workspaces
npm run typecheck                        # TypeScript, all workspaces
npm test --workspace backend             # Vitest backend suite (serial)
npm run test:coverage --workspace frontend
npm run build                            # compile backend + build Next.js
npm run test:e2e --workspace frontend    # Playwright (needs API + web running)
```

Notes:

- Backend integration tests need an **isolated** Postgres database via
  `TEST_DATABASE_URL` (see the Testing section of the README). Test runs never
  read `.env`, and the suite refuses a test URL that equals `DATABASE_URL`.
- `npm run verify` runs typecheck, lint, and unit tests across workspaces;
  `npm run verify:full` adds the build.
- Format with `npm run format` before committing — the format check is a CI
  gate for the whole repository.

## Making changes

1. Fork the repository and create a branch from `main`
   (e.g. `fix/grading-nat-tolerance`, `feat/topic-heatmap`).
2. Keep changes scoped: one concern per pull request. Backend code follows the
   layered layout described in the README (routes → services → repositories);
   grading logic stays pure in `core/grading/`.
3. Add or update tests for behaviour you change. Server-authoritative rules
   (grading, session timing, XP grants) need test coverage — they are the
   product's core guarantees.
4. Update documentation when behaviour, environment variables, or API
   contracts change (`README.md`, `.env.example`, `docs/`).
5. Open a pull request against `main` using the template, describing what
   changed, why, and how you verified it.

## Reporting bugs and requesting features

Use the issue templates. For bugs, include steps to reproduce, expected vs
actual behaviour, and your environment (browser, Node version, local vs
deployed). Question-content issues (wrong answer key, broken explanation)
should name the subject/topic and, if known, the source paper.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
