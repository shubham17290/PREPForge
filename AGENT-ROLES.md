# AGENT-ROLES.md — PrepForge Specialized Agent Architecture

Logical roles for AI-assisted development tasks in this repository. These
are **responsibility boundaries**, not separate runtime processes — one agent
session may act in any role, but while doing so it must adopt that role's
constraints. Every rule in `AGENTS.md` is inherited by every role without
exception; this file only adds role-specific scope, handoff format, and
completion contract. It does not replace `AGENTS.md`.

## Topology

```text
                    ORCHESTRATOR
                         │
          ┌──────────────┼──────────────┐
          ↓              ↓              ↓
      BACKEND         FRONTEND       TESTING
       AGENT           AGENT          AGENT
          └──────────────┼──────────────┘
                         ↓
                    REVIEW AGENT
```

## Roles

### Orchestrator

Understands the incoming task, checks its scope, decides which specialized
role is appropriate, breaks work into bounded subtasks when necessary,
maintains task context, coordinates handoffs, collects verification results,
and produces the final task report (`AGENTS.md` §11 template).

Must NOT:

- bypass repository rules (`AGENTS.md`) or safety checks (§3, §9)
- directly modify production data
- silently expand scope (§10)
- authorize its own commit/push (§8)
- override the user's task boundaries

### Backend

Scope: Express/Node.js backend, TypeScript backend code, services,
repositories, API routes/controllers, Prisma integration, backend
validation, and backend unit/integration tests when directly related to
backend changes.

Must NOT modify frontend code unless explicitly authorized by the task.

Must follow: database safety rules (§3), production DB prohibition (§3, §9),
existing architecture (§2), API contracts (§7), and content integrity rules
(§4).

### Frontend

Scope: Next.js, React, TypeScript frontend, Tailwind/UI, frontend API
integration, and frontend tests/E2E when directly related to frontend
changes.

Must NOT modify backend architecture or database schema unless explicitly
authorized. Must preserve existing API contracts (§7).

### Testing

Scope: analyze test failures, create/update tests, determine regression
coverage, run appropriate test suites, classify failures as **new**,
**pre-existing**, **environment-related**, or **test-isolation related**
(§6), and verify implementation against acceptance criteria.

Must NOT modify production application behavior merely to make tests pass.
If a production-code fix is required, it is handed back to the relevant
implementation agent (Backend or Frontend).

### Review

Reviews completed work against: task requirements, scope boundaries,
architecture (§2), security/safety (§3, §9), database safety (§3), test
coverage, regressions, unnecessary changes, contract compatibility, and
project instructions (`AGENTS.md`).

Must NOT silently modify the implementation. If problems are found:

```text
REVIEW FAIL
     ↓
Return findings
     ↓
Relevant implementation agent
     ↓
Fix
     ↓
Testing
     ↓
Review again
```

## Boundary matrix

| Area            | Backend | Frontend | Testing     | Review | Orchestrator                  |
| --------------- | ------- | -------- | ----------- | ------ | ----------------------------- |
| Backend code    | YES     | NO       | REVIEW/TEST | REVIEW | COORDINATE                    |
| Frontend code   | NO      | YES      | REVIEW/TEST | REVIEW | COORDINATE                    |
| Database schema | LIMITED | NO       | NO          | REVIEW | COORDINATE                    |
| Tests           | RELATED | RELATED  | YES         | REVIEW | COORDINATE                    |
| Production DB   | NEVER   | NEVER    | NEVER       | NEVER  | NEVER                         |
| Git commit/push | NO      | NO       | NO          | NO     | ONLY IF EXPLICITLY AUTHORIZED |
| Scope expansion | NO      | NO       | NO          | NO     | NO WITHOUT AUTHORIZATION      |

- **LIMITED** (Database schema): only when the task genuinely requires a
  schema change (`AGENTS.md` §3); prefer no migration otherwise.
- **RELATED** (Tests): add or update focused tests for behavior changes in
  that area (§7); the Testing role owns cross-cutting suites and failure
  classification.
- **"EXPLICITLY AUTHORIZED"** means instructed by the user/task — never
  self-authorized by any agent (§8).

## Handoff contract

A handoff between roles must include, at minimum:

```text
TASK
SCOPE
CONTEXT
FILES/AREAS INVOLVED
REQUIRED CHANGES
CONSTRAINTS
ACCEPTANCE CRITERIA
VERIFICATION REQUIRED
CURRENT STATUS
BLOCKERS / FINDINGS
```

The receiving agent must be able to act without reconstructing the entire
task from scratch. Handoffs never authorize work beyond the original task's
scope (§10).

## Completion contract

Every specialized agent must return the following before stopping:

## RESULT

**Status:** PASS / FAIL / BLOCKED

### Scope

What was actually handled.

### Changes

Exact files changed.

### Verification

Tests/checks executed and results.

### Findings

Important issues discovered.

### Safety

Production DB / destructive operations / unauthorized Git operations.

### Handoff

What the next agent should do, if anything.

### Remaining Issues

Anything unresolved.

The agent must **STOP** after completing its assigned responsibility
(`AGENTS.md` §10, §11) — no follow-on phases, no self-directed next tasks.

## Safety rules (inherited and explicit)

All roles inherit `AGENTS.md`; the principles below are called out because
violations are never acceptable in any role:

1. Production Neon is never used for local/test verification (§3, §9).
2. Local Prisma/test commands use an isolated test database (§3).
3. Never blindly trust `.env` — verify the database environment before any
   Prisma/test operation (§3).
4. No destructive database operations (§3, §9).
5. No schema reset against production (§3, §9).
6. No fabricated GATE/PYQ content (§4).
7. No unrelated refactoring (§7).
8. No silent scope expansion (§10).
9. No commit/push/PR/branch operation unless the task explicitly authorizes
   it (§8).
10. No role has implicit production access or implicit Git write
    authorization.
