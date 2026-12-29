# Changelog

All notable changes to PREPForge are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Repository professionalization: MIT `LICENSE` (the README already claimed
  MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, this
  changelog, issue and pull-request templates, Dependabot configuration, and
  `CODEOWNERS`.
- README badges (CI, license, Node, TypeScript) and Contributing/License
  sections.

### Changed

- Cleaned `.github/FUNDING.yml` down to the verified GitHub Sponsors entry;
  removed an unverified Ko-fi username and a PayPal dashboard link that was
  not a donation page.
- Root `package.json` metadata completed (author, repository, bugs, keywords,
  license). Scripts and dependencies unchanged.

## [0.9.0]

Current development version (`package.json`). Full-stack GATE CS practice
platform: Next.js 16 frontend, Express 4 + TypeScript backend, PostgreSQL /
Neon with Prisma 7, server-authoritative practice sessions graded against
immutable question snapshots, analytics, study tools, admin workflow with
author ≠ publisher enforcement, and an idempotent XP ledger. CI runs backend,
frontend, and Playwright E2E jobs on GitHub Actions.
