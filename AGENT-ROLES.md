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

## Coordination workflow

How the roles above cooperate on one bounded development task. This is a
process definition only — no runtime agents or automation — and it inherits
`AGENTS.md` (especially §8, §10, §11) and every rule in this file.

### Lifecycle

```text
USER TASK
    ↓
ORCHESTRATOR
    ↓
TASK AUDIT
    ↓
SCOPE + ACCEPTANCE CRITERIA
    ↓
TASK ROUTING
    ↓
┌──────────────────────────────┐
│ Backend / Frontend / Testing │
└──────────────────────────────┘
    ↓
IMPLEMENTATION
    ↓
TESTING / VERIFICATION
    ↓
REVIEW AGENT
    ↓
   ┌───────────────┐
   │               │
  PASS            FAIL
   │               │
   ↓               ↓
REPORT         TARGETED FIX
   │               ↓
   │          TESTING AGAIN
   │               ↓
   │          REVIEW AGAIN
   │               │
   └───────→ STOP ←┘
```

### Task intake

The Orchestrator extracts from every task: objective, scope, affected
area, acceptance criteria, constraints, required verification, explicit
exclusions, and authorization level (including whether commit/push is
authorized — §8). If a task is ambiguous or materially underspecified, the
Orchestrator raises the ambiguity instead of silently expanding scope
(§10); see Blockers and escalation.

### Task routing

| Task type   | Route                                                |
| ----------- | ---------------------------------------------------- |
| Backend     | Orchestrator → Backend → Testing → Review            |
| Frontend    | Orchestrator → Frontend → Testing → Review           |
| Test-only   | Orchestrator → Testing → Review                      |
| Cross-stack | Orchestrator → Backend → Frontend → Testing → Review |
| Review-only | Orchestrator → Review                                |

For cross-stack tasks (e.g., API + frontend integration) the Backend →
Frontend order stands unless repository evidence requires otherwise. Do
not force unnecessary roles into a task.

### Parallel vs sequential

Parallel work is allowed only when all of these hold:

- scopes are clearly independent
- agents will not edit the same files
- there is no dependency between outputs
- the Orchestrator has explicitly separated the scopes

Otherwise run sequentially (e.g., Backend API change → Frontend
integration → Testing → Review). Never encourage parallel edits to the
same files.

### Handoff rules

Every handoff uses the handoff contract above, plus:

1. A handoff cannot silently expand scope (§10).
2. The receiving agent acknowledges the actual scope it is taking.
3. If a dependency is missing, the agent reports BLOCKED.
4. Missing requirements are never invented.
5. Decisions already made by the Orchestrator are preserved unless new
   repository evidence contradicts them.
6. Findings are returned to the Orchestrator or the relevant
   implementation agent.

### Implementation → Testing boundary

After implementation, the implementation agent reports: files changed,
behavior changed, acceptance criteria addressed, tests already run, and
known limitations. The Testing agent then verifies the relevant behavior
**independently** — never "the implementer says it works, therefore it
works." Testing must not silently rewrite unrelated production behavior;
production-code defects are handed back to the relevant implementation
agent, then re-tested.

### Testing → Review boundary

Testing completes before normal review. Testing reports **PASS / FAIL /
BLOCKED** with: tests executed, results, failures, failure
classification, coverage relevant to the task, and environment/safety
observations.

### Review workflow

The Review agent evaluates the completed task against: requirements,
scope boundaries, architecture (§2), database and production safety
(§3, §9), test sufficiency, regression risk, code quality (unnecessary
changes, duplication, maintainability), and contract compatibility (§7).

**Review PASS** → Orchestrator final report → **STOP**. No automatic
commit, push, PR, or deployment — those remain separately authorized
operations (§8).

**Review FAIL** → return only actionable findings, classified as:

- **REQUIRED FIX** — enters the fix cycle
- **OPTIONAL IMPROVEMENT** — recorded, not blocking
- **OUT OF SCOPE** — reported, not fixed

Only REQUIRED FIX items re-enter:

```text
REVIEW FAIL
     ↓
REQUIRED FIXES
     ↓
Relevant Implementation Agent
     ↓
Testing
     ↓
Review
```

Do not restart the entire task unnecessarily.

### Fix-cycle limit

A fix cycle is Implementation/Fix → Testing → Review; the initial
implementation does not count. **Maximum 2 fix cycles per task.** If
review still fails after the maximum: **BLOCKED** → Orchestrator → human
decision required. Do not continue automatically.

### Blockers and escalation

Stop and escalate when:

- requirements are materially ambiguous
- required access is unavailable
- production access appears necessary
- database safety cannot be guaranteed
- task scope conflicts with repository rules
- agents disagree about architecture
- required information is missing
- review remains failed after the maximum fix cycles
- a destructive operation appears necessary
- an unrelated pre-existing failure prevents reliable verification

The Orchestrator reports:

```text
BLOCKED
Reason:
Evidence:
What is needed:
```

It must not invent a workaround that changes task scope.

### Failure classification

Every failure is classified with evidence, preserving the project
distinction in `AGENTS.md` §6:

- **NEW** — introduced by the current task.
- **PRE-EXISTING** — already present before the task; evidence required,
  never claimed merely because it is inconvenient.
- **ENVIRONMENT** — caused by environment, tooling, or configuration.
- **TEST-ISOLATION** — caused by test ordering, shared state, fixtures,
  or database isolation.

### Acceptance criteria tracking

The Orchestrator tracks every acceptance criterion to a terminal state:

```text
AC-1  PASS
AC-2  PASS
AC-3  FAIL
```

Allowed states: **PASS**, **FAIL**, **BLOCKED**, **NOT APPLICABLE**. A
task cannot be reported complete while required criteria remain
unresolved.

### Final states

- **PASS** — all required acceptance criteria satisfied and Review passed.
- **FAIL** — execution attempted but required criteria not satisfied.
- **BLOCKED** — execution cannot safely continue without human input,
  access, or decision.

The Orchestrator must never convert FAIL/BLOCKED into PASS merely because
implementation was attempted.

### Final report

Use the `AGENTS.md` §11 template and add: Task, Final Status, Acceptance
Criteria (tracked), Agents Used, Execution Flow, Review Result, and Fix
Cycles Used. The report must clearly distinguish the implementation
result, the testing result, the review result, and the final task status.

### Safety inheritance

Coordination creates no exceptions to `AGENTS.md` or this file:

```text
Production DB        → NEVER
Implicit Git write   → NEVER
Scope expansion      → NEVER
Destructive DB ops   → NEVER
Fabricated content   → NEVER
Automatic deployment → NEVER
```

Human authorization remains required wherever the repository rules
require it. After any authorized Git operation, the Git/CI/PR/merge stages
follow `AGENTS.md` §13 (Git & PR workflow).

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
