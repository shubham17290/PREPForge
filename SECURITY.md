# Security Policy

## Supported versions

PREPForge is actively developed on `main`. Security fixes land on `main`;
there are no separately maintained release branches.

| Version         | Supported |
| --------------- | --------- |
| `main` (v0.9.x) | ✅        |
| Older tags      | ❌        |

## Reporting a vulnerability

Please **do not** open a public issue for security vulnerabilities.

Report them privately by email to
[smourya1046@gmail.com](mailto:smourya1046@gmail.com) with:

- A description of the vulnerability and its potential impact
- Steps to reproduce (a proof of concept if you have one)
- The affected area (API route, frontend page, auth/session handling, etc.)

You can expect an acknowledgement within a few days. Please allow reasonable
time for a fix before any public disclosure.

## Scope notes

Areas of particular interest, given the app's design:

- Authentication and session handling (hashed session tokens, HttpOnly
  cookies, rate limiting, account lockout)
- Answer-leak paths: explanations and verdicts must stay hidden during live
  sessions, and grading is server-authoritative against frozen question
  snapshots
- Authorization boundaries between students, authors, publishers, and admins
  (including the author ≠ publisher rule)
- Input validation and injection (strict-key validation, Prisma parameterised
  queries)

The seeded dev login documented in the README (`dev-seed@gate-pyq.local`) is a
local-development account created by `prisma:seed`; it is not a production
credential, and production databases must never be seeded. Reports about that
account alone are out of scope.
