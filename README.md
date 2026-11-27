# PrepForge

Full-stack GATE CS practice platform. Every attempt is graded server-side against immutable question snapshots; every session is server-authoritative; every PYQ is traceable to its source paper.

**Status:** v0.9.0 · actively developed · MIT

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 16 (App Router), React, TypeScript, Tailwind, Framer Motion |
| Backend | Node 20+, Express 4, TypeScript |
| Data | PostgreSQL 16 / Neon, Prisma (22 models, 4 migrations) |
| Testing | Vitest (backend), Playwright (E2E) |
| CI/CD | GitHub Actions, Docker |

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
