# PREPForge — Frontend Analysis Report (Consolidated)

**Consolidation date:** 2026-12-06 · **Branch:** `arena/e9261eb2-prepforge` (PRs #16–#19 reconciled)

This file is the **single canonical report**. It merges the two audits that landed
on `main` and on this branch:

- **Part 1** — audit of `main` @ `0ad9c9c` (this branch's original analysis of `apps/frontend`).
- **Part 2** — the remediation log: every design change this branch carries, its
  verification results, and the security-header/CSP ownership model after the merge.

### Final verification (post-merge `baedfea`, then commit after the follow-up fixes)

| Gate | Result |
|---|---|
| Backend unit | 280/280 (19 files, incl. `csp-report.unit.test.ts`) |
| Backend full | 397/397 (29 files) |
| Backend typecheck | `tsc --noEmit` (workspaces), exit 0 |
| Frontend unit (Vitest) | 51/51 (9 files, incl. `query-cache` hard-TTL + `auth-channel` `profile-updated`) |
| Frontend unit coverage | statements 89.4% · branches 84.8% · lines 94.0% (thresholds: 60/50/60/60, gate in CI) |
| Frontend typecheck / ESLint | clean, `--max-warnings 0` |
| `format:check` (whole repo) | clean |
| Next.js build | static prerender 29/29 + per-request nonce proxy |
| Playwright (chromium) | 39/39 (11 specs incl. main's `profile.spec.ts`); CI run `47688987517` all green |

### Architecture note — parallel splits (PR #19)

PR #19 split `practice-session.tsx` into `features/practice/session/*` and
`admin-question-pages.tsx` into `features/admin/questions/*` while this branch had
already split the same files into route-scoped modules (offline banner, capped
backoff save queue, shortcuts, unsaved-work guards, admin fingerprint without
`JSON.parse`). The two "ours vs theirs" variants were both deleted and this
branch's supersets kept — no consumers import the removed modules. If a new
contributor considers "restoring coverage" of `session/*`, do not: the exam
resilience handlers would regress silently. See `docs/reports/FRONTEND-ANALYSIS-REPORT.md`
Part 2, Appendix B (remediation log) for the merged decision log.

### Security-header ownership (after the merge)

| Header | Emitter | Notes |
|---|---|---|
| `Content-Security-Policy` | `apps/frontend/src/proxy.ts` (+ `lib/csp.ts`) | Per-request nonce + `strict-dynamic`; Vercel preview-only carve-outs when `VERCEL_ENV=preview`; no `'unsafe-inline'` scripts in prod; `report-uri /api/v1/csp-report` (rate-limited, 204-only, no storage). |
| `Permissions-Policy` | `proxy.ts` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Strict-Transport-Security` | `proxy.ts` (HTTPS only) | `max-age=63072000; includeSubDomains; preload` |
| `X-Frame-Options: DENY` / `nosniff` / `Referrer-Policy` | `next.config.mjs` | Basic, belt-and-braces with CSP `frame-ancestors 'none'` |

`next.config.mjs` must **not** re-add a static CSP: an earlier static
`'unsafe-inline'` policy in `next.config.mjs` silently shadowed the nonce policy.

---

## Part 1 — Audit of branch base (code state after PRs #13–#15)

# PREPForge — Complete Frontend Analysis Report

| | |
|---|---|
| **Date** | 2026-12-05 |
| **Code analysed** | `origin/main` @ **0ad9c9c** (includes PR #13, #14, #15) — `apps/frontend` |
| **Method** | Full static read of the source + a real build of a clean copy of `main` (in `/tmp`, since deleted): `npm ci`, `tsc`, `eslint`, `prettier --check`, `next build`, inspection of the generated HTML/CSS/JS |
| **Not done** | No browser screenshots (no browser available in the sandbox), Playwright e2e **not run** (needs browser + live backend), no Lighthouse |
| **Your working tree** | Untouched. It still differs from `main` in 47 files (looks like pre-PR #15 UI) — see §16 |

---

## 0. Executive summary

PREPForge's frontend is a **Next.js 16 / React 19 / Tailwind 3 client-rendered SPA** with a small, hand-built design system and a clean, consistent monochrome (Resend-style) look after PR #15. Code health is good: **TypeScript and ESLint are clean, the production build passes**, no `any`, no TODOs, one `console.warn`, consistent loading/error/empty states, and a well-designed API client.

The main problems are not visual — they are **exam-correctness in the practice screen, a few performance/SEO basics, accessibility contrast, and ~20 dead files**.

### Scorecard

| Area | Grade | One-line reason |
|---|---|---|
| Architecture & structure | **B+** | Clear `app → features → components/ui` layering; two 1,100+ line files |
| Code quality / type safety | **A−** | tsc 0 errors, eslint 0 problems, no `any`; 72 files not Prettier-formatted |
| Design system & visual consistency | **A−** | Token-driven, monochrome, no stray colours; fonts never loaded |
| Data layer | **B+** | Excellent fetch client; no shared cache, every page refetches |
| Practice / exam UX correctness | **C** | Submit dialog misreports unsaved answers (P0), failed saves ignored |
| Performance | **B−** | Every page server-renders at `opacity:0`; framer-motion on every route |
| Accessibility | **B** | Good ARIA/focus/modals; muted text fails WCAG AA contrast in dark theme |
| SEO / metadata | **C** | Every page has the same `<title>`; no favicon/OG image; no `public/` |
| Testing | **C+** | 27 Playwright tests exist but **CI does not run them**; no unit tests |
| Dead code / duplication | **C+** | ~20 unused files / exports, duplicate nav & format helpers |

### Top 10 things to fix (in order)

1. **P0** Practice submit dialog says unsaved selections are "skipped with zero penalty" but they are then **graded (with negative marks)**. `practice-session.tsx` 334–345, 631–632, 993–1025.
2. **P0** At submit, **failed saves are silently ignored** and the session is completed anyway → lost answers. `practice-session.tsx` 334–338.
3. **P1** Timer uses the device clock with no server-offset correction → early auto-submit or late lock. `practice-session.tsx` 237–245.
4. **P1** `app/template.tsx` wraps **every route** in a framer-motion fade that ships HTML with `style="opacity:0"` → page is invisible until JS hydrates (hurts FCP/LCP, blank without JS).
5. **P1** **Fonts are never loaded** — Inter / JetBrains Mono fall back to system fonts. Use `next/font`.
6. **P1** **Same `<title>` on all 26 pages** (only root `metadata`; the `%s · PREPForge` template is never used).
7. **P1** **Muted text `#737373` fails WCAG AA** on dark surfaces (4.18:1 on cards, 3.89:1 on `surface-2`), used 146×, often at 10–11px.
8. **P1** **CI never runs the 27 e2e tests**, so exam-safety regressions can merge.
9. **P2** Delete ~20 dead files/exports (motion widgets, landing Hero/FeatureGrid, `lib/routes.ts`, `lib/constants.ts`, `types/index|common|api-params`, `features/auth/index|use-login`, `brand.ts NAV` …).
10. **P2** Split `practice-session.tsx` (1,205 lines) and `admin-question-pages.tsx` (1,115 lines).

---

## 1. Technology stack & tooling

| Item | Value |
|---|---|
| Framework | **Next.js 16.3.2** (App Router, Turbopack build) |
| UI runtime | **React 19** |
| Styling | **Tailwind CSS 3.4** + CSS custom properties (`styles/globals.css`, 324 lines) |
| Variants | `class-variance-authority`, `clsx`, `tailwind-merge` (`cn()` in `lib/utils.ts`) |
| Animation | `framer-motion` 11 (route fade + optional motion widgets) |
| Icons | Custom inline-SVG set (`components/ui/icon.tsx`, ~45 icons, `aria-hidden`) — no icon library |
| Charts | Hand-written SVG (`components/ui/charts.tsx`) — no chart library |
| State | React state + Context (Auth, Toast, Motion). No Redux/Zustand/React-Query |
| Data fetching | Custom `lib/api.ts` client + `hooks/use-api.ts` hook |
| Types | Hand-written DTOs in `types/api.ts` (577 lines) |
| Testing | Playwright (8 spec files, 27 tests) — not in CI |
| Lint/format | ESLint 9 flat config (`eslint-config-next/core-web-vitals`), Prettier 3 + tailwind plugin |
| Runtime deps | **7** (very lean) |

**Tooling inconsistencies**
- `package.json` declares `"packageManager": "pnpm@9.15.0"` and `engines.pnpm`, and the repo has `pnpm-workspace.yaml`, but CI and the lockfile use **npm** (`package-lock.json`, `npm ci`).
- Two Prettier configs: root `.prettierrc` and `apps/frontend/prettier.config.js`. **72 of the `src` files fail `prettier --check`**; CI does not check formatting.

**Environment variables (`lib/env.ts`, `next.config.mjs`)**

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | API base; default same-origin `/api/v1` (validated) |
| `API_PROXY_TARGET` (or `BACKEND_INTERNAL_URL` / `API_INTERNAL_URL`) | Server-side rewrite target for `/api/*`. **Falls back to `http://127.0.0.1:4000` if unset** — on Vercel this silently breaks the app instead of failing the build |
| `NEXT_PUBLIC_APP_URL` | App URL |
| `NEXT_PUBLIC_SHOW_DEMO_LOGIN` | Shows demo login button |
| `NEXT_PUBLIC_ANALYTICS_KEY` | Declared, not used by any analytics code |

`next.config.mjs` also sets security headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`. No CSP.

---

## 2. Source layout

```
apps/frontend/src
├─ app/                 26 page.tsx (thin wrappers) + layout.tsx, template.tsx, not-found.tsx
├─ features/            page-level screens (≈ 7,800 lines)
│  ├─ practice/         practice-session 1205 · practice-setup 517 · result-page 483
│  │                    question-detail 294 · question-options 205 · report-question-dialog 120
│  ├─ admin/            admin-question-pages 1115 · admin-dashboard-pages 567 · admin-taxonomy-pages 449
│  ├─ auth/             auth-pages 514 · auth-provider 145 · use-login 121 (unused) · index 42 (unused)
│  ├─ dashboard/ 373 · landing/ 363 · analytics/ 322 · student/ 317 · subjects/ 251
│  └─ history/ 199 · notes/ 171
├─ components/
│  ├─ ui/               button 80 · card 271 · field 233 · overlay 253 · states 141
│  │                    charts 188 · icon 282 · theme-toggle 65
│  ├─ layout/           app-shell 63 · rail 308 · topbar 165 · mobile-bar 159 · navigation 132
│  │                    page-header 51 · guards 63 · brand-logo 53
│  ├─ motion/           14 files (framer-motion widgets — mostly unused)
│  ├─ landing/          Hero, FeatureGrid (unused)
│  ├─ dashboard/        StateCard (unused)
│  └─ pyq/              AnswerOption, BookmarkButton (unused)
├─ hooks/               use-api 168 · use-auth · use-guards · useMediaQuery · useReducedMotion
├─ lib/                 api 286 · env 129 · format 186 · brand 81 · navigation 69 · routes 85 (unused)
│                       constants 127 (unused) · init-scripts · utils · motion/presets
├─ services/index.ts    234 — every backend endpoint, grouped by domain
├─ types/               api 577 (used) · index 150 · common 85 · api-params 196 (all three unused)
├─ utils/format.ts      43 — second set of format helpers
└─ styles/globals.css   324 — all design tokens
```

**Pattern:** `app/<route>/page.tsx` is a 1–10 line file that wraps a `features/*` component in a guard (`<RequireAuth>` / `<RequireAdmin>`). Every feature component is a **client component** (`"use client"` in 51 files). Server Components are only used for the thin page wrappers and root layout.

---

## 3. App shell, routing & auth flow

### 3.1 Root layout (`app/layout.tsx`)
`<html data-theme="dark">` → inline pre-hydration script (theme + sidebar state, from `lib/init-scripts.ts`) → `AuthProvider` → `ToastProvider` → `MotionProvider` → `AppShell` → `template.tsx` (framer fade) → page.

### 3.2 Shell variants (`components/layout/app-shell.tsx`)

| Context | What renders |
|---|---|
| `/login`, `/register`, `/reset-password` | No shell; auth page owns its split layout |
| `/practice/[sessionId]` | **Focus mode** — no nav at all, just `<main>` |
| `/` logged-out | `MarketingHeader` + landing |
| Every authenticated page | **Rail** (sidebar, 244px ↔ 76px collapsible from `md`, state in `localStorage['prepforge-sidebar-collapsed']`) + **Topbar** (sticky h-16, breadcrumb + theme toggle, hidden below `md`) + **MobileBar** (fixed bottom tab bar below `md`, 4 tabs + "More" sheet) + skip link |

Navigation data: `lib/navigation.ts` (`WORKSPACE_NAV`, `REVIEW_NAV`, `ADMIN_SECTION_NAV` with `adminOnly`). A second nav list in `lib/brand.ts` (`NAV`) is **never imported**.

### 3.3 Authentication
- `AuthProvider` calls `GET /auth/me` on mount; status = `loading | authenticated | unauthenticated | guest`. Session is an **HttpOnly cookie** (same-origin via the `/api` rewrite).
- Guards (`components/layout/guards.tsx`) are **client-side only** — there is no `middleware.ts`. Unauthenticated users briefly see "Checking your session…" then are redirected. Real authorization is enforced by the backend, so this is a UX issue, not a security hole.
- `RequireAdmin allowModerator={false}` restricts audit, users, subjects, topics, new-question to admins; moderators can see dashboard, question list/edit, reports.
- Login `?next=` redirect is sanitised by `safeNext()` (must start with `/`, not `//`). It does **not** reject `/\evil.com`, which browsers normalise to `//evil.com` — **needs verification** whether Next's router follows it (P2).
- `safeNext` is duplicated in `auth-pages.tsx`, `use-login.ts` (unused) and `lib/routes.ts` (unused).

### 3.4 Build output (verified)
`next build` succeeded. 21 routes are static (`○`), 5 dynamic (`ƒ`: `/admin/questions/[id]/edit`, `/practice/[sessionId]`, `/questions/[id]`, `/results/[sessionId]`, `/subjects/[subjectId]/topics`). Because all content is client-fetched, the prerendered HTML of authenticated pages is just the "Checking your session…" loader, and `/login` / `/register` prerender **blank** (they sit in `<Suspense>` with no fallback because of `useSearchParams`).

---

## 4. Data layer

### 4.1 `lib/api.ts` — API client (well designed)
- Unwraps the backend `{ data, error }` envelope, throws a typed `ApiError { status, code, message, details, fieldErrors }`.
- 30s default timeout, combines caller `AbortSignal` with the timeout signal, distinct codes for network / timeout / abort / non-JSON (`INVALID_RESPONSE`).
- `credentials` same-origin cookie auth; base URL from validated env.

### 4.2 `services/index.ts` — endpoint catalogue
`authService`, `subjectsService`, `questionsService`, `practiceService` (create, start, state, questions, attempt, saveDraft, attempts, complete, result, history), `studentService` (bookmarks, mistakes, report question), `notesService`, `analyticsService` (overview, subjects, topics, difficulty, types, trend, dashboard summary/weak), `adminService` (subjects, topics, questions CRUD/publish/reject, users, audit, question reports).

### 4.3 `hooks/use-api.ts` — fetching hook
`useApi(fetcher, deps)` → `{ data, loading, initialLoading, fetching, error, status, retry }`; aborts on unmount/dep change; keeps previous data during refetch.

**Limitations**
- **No shared cache / dedupe** — navigating Dashboard → Analytics → Dashboard refetches everything. Dashboard fires 4 requests, Analytics 7, Admin dashboard pages up to 9.
- No mutation/invalidation helpers — each screen hand-rolls `retry()` after writes.
- One `eslint-disable react-hooks/exhaustive-deps` (line 152) — intentional, caller-supplied deps.

### 4.4 Types
`types/api.ts` is the single source used by services. `types/index.ts`, `types/common.ts`, `types/api-params.ts` (431 lines total) are **never imported**.

---

## 5. Design system

### 5.1 Tokens (`styles/globals.css` → `tailwind.config.js`)

| Group | Dark (default) | Light |
|---|---|---|
| Background | `bg #000`, `surface #0A0A0A`, `surface-2 #141414`, `surface-3 #1A1A1A`, navbar `#050505`, sidebar `#080808` | white inverse |
| Text | `ink #FFF`, `secondary #A3A3A3`, `muted #737373` | `#000`, `#525252`, `#737373` |
| Borders | `line #262626`, `subtle #171717`, `strong #3F3F3F` | `#E5E5E5 / #F0F0F0 / #D4D4D4` |
| Primary | white bg / black text (hover `#E5E5E5`) | black bg / white text |
| Semantic | success `rgb(74 222 128)`, warning `rgb(251 191 36)`, danger `rgb(248 113 113)`, info = grey | same |
| Legacy | `iris`, `forge` tokens neutralised to grey; all gradients/glows `none` | |
| Radius | `sm2 6px`, `md2 8px`, `lg2 12px` | |
| Shadow | `low none`, `med 0 8px 24px -8px`, `high 0 20px 48px -12px` | |
| Type | body 15px relaxed; headings `-0.025em` tracking, `text-wrap: balance` | |
| Fonts | `Inter`, `JetBrains Mono` declared — **not loaded** (verified in built CSS: no `@font-face`) | |
| Layout | `max-w-content 76rem`; Tailwind default breakpoints | |
| Motion | overlay 120ms, pop/toast 140ms (opacity only), route fade 150ms; `prefers-reduced-motion` honoured | |

**Strengths:** zero hard-coded Tailwind colour classes in TSX; charts use CSS variables; semantic colours are restricted to grading feedback, accuracy, danger actions, and mark-for-review (amber).

**Theme:** `theme-toggle.tsx` uses `useSyncExternalStore`, key `localStorage['prepforge-theme']`, dark default, pre-hydration script prevents flash. `viewport.themeColor` is hard-coded `#000000` (wrong in light theme — P2).

### 5.2 Component library (`components/ui`)

| Component | Notes |
|---|---|
| `Button` (cva) | variants `primary`, `forge` (= primary alias), `secondary`, `danger`, `ghost`, `link`; sizes `sm 36px`, `md 40px`, `lg 44px`, `icon`; `loading` spinner; 8px radius |
| `Card`, `CardTitle` | `rounded-lg2 border-line bg-surface p-5`, optional interactive hover |
| `Badge`, `difficultyTone` | 11px, 6px radius |
| `StatCard`, `SegmentProgress`, `ProgressBar` | dashboard/analytics/result tiles |
| `Field` set | `FieldShell`, `Input`, `PasswordInput`, `Select`, `NumberInput`; `aria-invalid` + `aria-describedby` wired |
| `Modal` | `role="dialog"`, `aria-modal`, focus trap, Esc, scroll lock, bottom-sheet on mobile, `max-h 92dvh` |
| `ToastProvider` / `useToast` | `role="alert"` / `"status"` |
| States | `Spinner`, `PageLoading`, `SkeletonList`, `EmptyState`, `ErrorState` (with retry) |
| Charts | `AccuracyRing`, `TrendAreaChart`, `accuracyColor` helpers |
| `PageHeader` | eyebrow (11px uppercase) + h1 `text-2xl` / `sm:28px` + actions |

### 5.3 Fit with the approved Resend reference
Already matches: pure black, white text, grey secondary, charcoal cards, thin grey borders, white primary buttons with black text, no gradients/neon, restrained shadow & motion, monochrome icons. **Remaining gaps:** fonts not loaded (P1); in-app page titles are modest at 24–28px vs "large headings" (P2); amber mark-for-review is the only non-grading colour (product decision); dead motion widgets (`CursorGlow`, `MagneticButton`, `TiltCard`, `AmbientBackground`) still in the repo (P2).

---

## 6. Feature-by-feature analysis

### 6.1 Landing (`/`, `features/landing/landing-page.tsx`)
Marketing header, hero h1 40→64px "GATE CS & IT preparation, built on real PYQs.", live stats (published questions, syllabus topics, core subjects, question formats), feature sections with 30–36px h2s, footer. Fully server-rendered content (good) **but hidden by `opacity:0` until hydration** (see §9). Unused older `components/landing/Hero.tsx` / `FeatureGrid.tsx` remain.

### 6.2 Auth (`/login`, `/register`, `/reset-password`, `features/auth/auth-pages.tsx`)
Split-panel layout: brand panel (36–42px heading, value bullets) + form. Inline field errors from `ApiError.fieldErrors`, password reveal, safe `next` redirect, demo login gated by env, reset request + token confirm flows. Prerendered HTML is blank (Suspense without fallback). Has its own `<main>`.

### 6.3 Dashboard (`/dashboard`)
Greeting + streak line, 4 `StatCard`s (Accuracy, Attempts, Avg time/Q, Streak), accuracy trend, weak topics table (top 8, "Attempts" column hidden on mobile), CTA to practice. 4 API calls. h1 24→30px.

### 6.4 Subjects & topics (`/subjects`, `/subjects/[id]/topics`)
Searchable subject grid, topic list with filter and question counts, link into practice setup. Consistent Empty/Error/Skeleton states (4/3/3).

### 6.5 Practice setup (`/practice`)
"Session builder": mode cards **Topic focus / Subject drill / Mistake review**, subject/topic pickers, filters (difficulty, GATE year, question type), question count, **Timed session** switch, live summary (est. time, feedback mode). Validation messages ("Pick a subject to continue."). Reads `?mode=` / filters from URL.

### 6.6 Practice session (`/practice/[sessionId]`) — the core screen
Focus mode, 1,205 lines. Features: timer HUD (thresholds scale with duration), question palette with answered/marked/unanswered states, MCQ/MSQ/NAT inputs (`question-options.tsx`, `fieldset disabled` when locked), Save / Update answer, Mark for review, previous/next, keyboard shortcuts, bookmarks, private notes modal, report-question dialog, save-status indicator ("Unsaved change / Saved ✓"), `beforeunload` warning, draft hydration on reload, auto-submit at 0, untimed sessions show instant verdict, timed sessions show "verdict revealed after submit".

**Frontend exam-safety findings (from code)**

| ID | Severity | Finding | Lines |
|---|---|---|---|
| PS-1 | **P0** | Submit dialog counts only *saved* answers and promises unanswered are "skipped with zero penalty", but `onComplete` flushes and **grades every unsaved selection** first → unexpected negative marks | 334–345, 631–632, 993–1025 |
| PS-2 | **P0** | `flushAllDirty` ignores failed saves; `complete` proceeds → answers silently lost on network error | 334–338 |
| PS-3 | P1 | Countdown = `expires_at − Date.now()` with **no server clock offset** → early submit (fast clock) or live UI past deadline (slow clock) | 237–245 |
| PS-4 | P2 | Mark-for-review button not disabled when locked/expired | 862–878 |
| PS-5 | P2 | Toggling mark (or navigating away) silently **submits a dirty selection for grading** — "Save" is effectively autosave; make this explicit in UX copy | 391–440 |
| PS-6 | P2 | 1,205-line component; timer, persistence, palette, notes, keyboard are all in one file | — |

Backend protections confirmed in code (server deadline, post-deadline rejection, frozen pool, server grading, ownership, verdict hiding) — see the T2 audit. One backend leak affects the frontend experience: XP is granted immediately for correct answers in timed sessions and is visible via `/gamification/summary`.

### 6.7 Result (`/results/[sessionId]`)
"Session report": large net score (36→48px), Attempted / Correct / Incorrect / Skipped / Negative marks / Net score tiles, per-topic breakdown, filterable question review with explanations, "Review your mistakes" CTA. Heaviest semantic-colour user (20 refs) — appropriate (grading).

### 6.8 Question preview (`/questions/[id]`)
Question body (`whitespace-pre-wrap`), options, "How would you answer it?" prompt, private note, bookmark. Students never receive answers/explanations from this endpoint.

### 6.9 Review area
- **History** (`/history`): session log with mode/status filters, net score per session, pagination.
- **Bookmarks** (`/bookmarks`): saved questions list.
- **Mistakes** (`/mistakes`): "Recovery loop", filter by subject, start mistake session.
- **Notes** (`/notes`): personal annotations list, edit modal.
- **Analytics** (`/analytics`): overall stats, 12-week accuracy trend, subject-wise, topic-wise (filter by subject), by difficulty, by question type, weak topics & recommendations. 7 API calls. Empty data shows inline "No data yet." text rather than `EmptyState`.
- **Profile** (`/profile`): account info (read-only — no name/target-subject editing), Preferences (theme toggle), Security (reset-password link, sign out).

### 6.10 Admin (`/admin/*`)
- **Admin console** (`/admin`): counts (Questions, Published, In review, Open reports).
- **Questions** (`/admin/questions`): filterable table (`min-w-[820px]`, horizontal scroll on mobile), status filter.
- **Editor** (`/admin/questions/new`, `/[id]/edit`): "Content studio" — body, type, options with correct flags, accepted numeric answers (value/tolerance/range), marking scheme (custom/negative marks), classification (subject/topic/year/difficulty), explanation, preview, publish/reject ("Moderator review"). 1,115 lines.
- **Reports** (`/admin/reports`): student question reports with review/dismiss/resolve.
- **Subjects / Topics**: CRUD tables, deactivate. No `EmptyState` used.
- **Users**: role/status management (admin-only). **Audit log**: entity-type filter (admin-only).

---

## 7. Route inventory (all 26)

| # | Route | Guard | Shell | Feature file | Render | Main issues | Priority |
|---|---|---|---|---|---|---|---|
| 1 | `/` | — | Marketing | landing-page | static, SSR content | opacity:0 until hydration, fonts | P1 |
| 2 | `/login` | — | none | auth-pages | static, blank SSR | Suspense no fallback | P2 |
| 3 | `/register` | — | none | auth-pages | static, blank SSR | same | P2 |
| 4 | `/reset-password` | — | none | auth-pages | static | — | P2 |
| 5 | `/dashboard` | Auth | App | dashboard-page | CSR | modest h1, refetch on every visit | P2 |
| 6 | `/subjects` | Auth | App | subject-pages | CSR | — | P2 |
| 7 | `/subjects/[subjectId]/topics` | Auth | App | subject-pages | CSR | — | P2 |
| 8 | `/practice` | Auth | App | practice-setup | CSR | — | P2 |
| 9 | `/practice/[sessionId]` | Auth | **Focus** | practice-session | CSR | **PS-1, PS-2 (P0)**, PS-3..6 | **P0** |
| 10 | `/results/[sessionId]` | Auth | App | result-page | CSR | — | P2 |
| 11 | `/questions/[id]` | Auth | App | question-detail | CSR | — | P2 |
| 12 | `/history` | Auth | App | history-list | CSR | — | P2 |
| 13 | `/bookmarks` | Auth | App | student-pages | CSR | — | P2 |
| 14 | `/mistakes` | Auth | App | student-pages | CSR | — | P2 |
| 15 | `/notes` | Auth | App | notes-page | CSR | — | P2 |
| 16 | `/analytics` | Auth | App | analytics-page | CSR | 7 requests, inline empty text | P2 |
| 17 | `/profile` | Auth | App | student-pages | CSR | profile not editable | P2 |
| 18 | `/admin` | Admin/Mod | App | admin-dashboard-pages | CSR | — | P2 |
| 19 | `/admin/questions` | Admin/Mod | App | admin-question-pages | CSR | wide table scrolls | P2 |
| 20 | `/admin/questions/new` | Admin | App | admin-question-pages | CSR | 1,115-line file | P2 |
| 21 | `/admin/questions/[id]/edit` | Admin/Mod | App | admin-question-pages | CSR | same | P2 |
| 22 | `/admin/reports` | Admin/Mod | App | admin-dashboard-pages | CSR | — | P2 |
| 23 | `/admin/subjects` | Admin | App | admin-taxonomy-pages | CSR | no EmptyState | P2 |
| 24 | `/admin/topics` | Admin | App | admin-taxonomy-pages | CSR | no EmptyState | P2 |
| 25 | `/admin/users` | Admin | App | admin-dashboard-pages | CSR | — | P2 |
| 26 | `/admin/audit` | Admin | App | admin-dashboard-pages | CSR | — | P2 |

Plus `not-found.tsx` (custom 404). **Missing:** `error.tsx` / `global-error.tsx` (render crashes fall back to Next's default page), `loading.tsx` (handled in-component instead — acceptable).

---

## 8. Quality checks (actually run on a clean copy of `main`)

| Check | Result |
|---|---|
| `npm ci` | ✅ OK (Node 22.22) |
| `tsc --noEmit` | ✅ **0 errors** |
| `eslint .` | ✅ **0 problems** |
| `prettier --check src/**/*.{ts,tsx,css}` | ❌ **72 files** would be reformatted |
| `next build` | ✅ Compiled successfully, 23 static pages generated |
| Playwright e2e | ⏸ Not run (no browser / backend in sandbox). 27 tests exist: routes 5, timed-gating 5, hardening 4, history 4, notes 4, analytics 3, practice 1, reports-rbac 1 |
| CI (`.github/workflows/ci.yml`) | Frontend job runs **lint + typecheck + build only** — no e2e, no format check |
| Unit tests | None in frontend |

Static code signals: no `any`, no TODO/FIXME, 1 `console.warn` (auth lookup failure), 2 `eslint-disable` lines, 153 `aria-*` attributes across 33 files.

---

## 9. Performance

| Finding | Evidence | Severity |
|---|---|---|
| **Whole page ships at `opacity:0`** | `app/template.tsx` uses `motion.div initial={{opacity:0}}`; built `index.html` contains `style="opacity:0"` around content. Nothing is visible until framer-motion hydrates | **P1** |
| framer-motion loaded on every route | Because of `template.tsx`; the motion chunk is ~105 KB raw / 34 KB gz. Replace with a CSS fade (tokens already define 120–150ms opacity keyframes) | P1 |
| All screens client-rendered | 51 `"use client"` files; authenticated pages prerender only a loader | P2 (by design) |
| No request cache/dedupe | `useApi` per component; revisits refetch | P2 |
| Bundle totals | 25 JS chunks, 1.2 MB raw on disk; largest 223 KB raw / 69 KB gz (framework); CSS 39 KB raw / 8 KB gz — reasonable | OK |
| No images at all | No `next/image`, no `<img>`, no `public/` → nothing to optimise, but also no favicon/OG image | P2 |
| Fonts | Not loaded → no font cost today, but also no brand typography | P1 (visual) |

---

## 10. Accessibility

**Good**
- Skip-to-content link in app shell; `<main id="main-content">` landmark.
- Modal: focus trap, Esc, `aria-modal`, labelled; Toast live regions; save status `aria-live="polite"`.
- Fields: `aria-invalid`, `aria-describedby` errors; icons `aria-hidden` + `focusable="false"`.
- Mark-for-review uses `aria-pressed`; tables use `scope="col"`; reduced-motion respected everywhere.
- Min touch targets 40–44px on primary controls.

**Problems**

| ID | Finding | Severity |
|---|---|---|
| A-1 | `text-muted #737373` contrast: **4.43:1 on #000, 4.18:1 on surface #0A0A0A, 3.89:1 on surface-2 #141414** — below WCAG AA 4.5:1. Used 146 times, and 39 usages are 10–11px text. Raise dark-theme muted to ≈ `#8A8A8A` (≥ 4.5:1 on all surfaces) | **P1** |
| A-2 | Interactive nesting `<Link><Button/></Link>` (button inside anchor) in `guards.tsx:34`, `practice-session.tsx:601, 604` | P2 |
| A-3 | Landing & auth layouts have no skip link (both do have a `<main>` landmark) | P2 |
| A-4 | Borders `#262626` on `#000` are 1.39:1 — fine for decoration, but inputs rely on border alone for their boundary (WCAG 1.4.11 asks 3:1 for UI component boundaries) | P2 |
| A-5 | No math rendering — GATE questions with formulas display as plain `whitespace-pre-wrap` text (affects screen-reader and visual clarity) | P2 (product) |

---

## 11. SEO & metadata

- Only `app/layout.tsx` exports `metadata`; the `"%s · PREPForge"` title template is **never used** → verified every built page has `<title>PREPForge — GATE CS & IT PYQ Practice</title>` (dashboard, login, history…). Add `metadata` to each `page.tsx`.
- No favicon / app icon / Open Graph image / `robots` / `sitemap` / web manifest (no `public/` folder at all).
- `themeColor` fixed to `#000000` even in light theme.

---

## 12. Security (frontend scope)

| Item | Status |
|---|---|
| Cookie session, same-origin `/api` proxy | ✅ Good (no tokens in JS / localStorage) |
| Security headers | ✅ nosniff, `X-Frame-Options: DENY`, Referrer-Policy. ❌ No Content-Security-Policy |
| `dangerouslySetInnerHTML` | Only the static theme/sidebar init script in `layout.tsx` ✅ |
| User content rendering | React-escaped text; no HTML/Markdown injection paths ✅ |
| Answers never sent to students during practice | ✅ (backend DTOs) |
| `next` redirect sanitiser | ⚠️ Doesn't reject `/\…` — verify (P2) |
| `API_PROXY_TARGET` fallback to 127.0.0.1 | ⚠️ Fail-open default; should fail the build in production (P1 ops) |
| Client-only route guards | ⚠️ UX flash only; backend enforces auth (P2) |

---

## 13. Dead code & duplication

| Item | Status |
|---|---|
| `components/landing/Hero.tsx`, `FeatureGrid.tsx` | unused (landing-page has its own markup) |
| `components/dashboard/StateCard.tsx` | unused |
| `components/pyq/AnswerOption.tsx`, `BookmarkButton.tsx` | unused |
| `components/motion/AnimatedSection`, `useMountValue` | unused |
| `components/motion/CursorGlow`, `MagneticButton`, `TiltCard`, `AmbientBackground`, `Stagger` | only referenced by the unused files above |
| `lib/routes.ts` (85), `lib/constants.ts` (127) | 0 imports |
| `types/index.ts`, `types/common.ts`, `types/api-params.ts` (431 lines) | 0 imports |
| `features/auth/index.ts`, `features/auth/use-login.ts` | 0 imports |
| `lib/brand.ts` `NAV` | duplicate of `lib/navigation.ts`, unused |
| `lib/format.ts` vs `utils/format.ts` | **two** format modules, both with `formatDate`/`formatDateTime`; `lib/format` used by 1 file, `utils/format` by 11 |
| `safeNext()` | implemented 3 times |
| `iris` / `forge` tokens, `Button variant="forge"` | legacy aliases of grey/primary |

Removing these is ≈ **1,500+ lines** with zero behaviour change (verify with `tsc` + build after deletion).

---

## 14. Issue register (prioritised)

| ID | P | Area | Issue | Where | Suggested fix |
|---|---|---|---|---|---|
| PS-1 | **P0** | Exam | Submit dialog misreports unsaved answers; they get graded | practice-session 334–345, 631, 993–1025 | Decide policy (grade vs discard unsaved); make dialog counts match |
| PS-2 | **P0** | Exam | Failed flush ignored, submit proceeds | practice-session 334–338 | Abort submit + retry UI if any save fails |
| PS-3 | P1 | Exam | No server clock offset | practice-session 237–245 | Compute offset from server response time |
| PERF-1 | P1 | Perf | `opacity:0` route wrapper, framer on every route | app/template.tsx | Replace with CSS `animate-fade-in` or remove |
| VIS-1 | P1 | Visual | Fonts not loaded | layout.tsx / globals.css | `next/font/google` Inter + JetBrains Mono, wire CSS vars |
| SEO-1 | P1 | SEO | Same title on every page | all page.tsx | Per-page `metadata` |
| A11Y-1 | P1 | A11y | Muted text < 4.5:1 in dark theme | globals.css `--muted-rgb` | ≈ `#8A8A8A` |
| CI-1 | P1 | Testing | e2e not in CI | ci.yml | Add Playwright job against built backend+frontend |
| OPS-1 | P1 | Config | `API_PROXY_TARGET` falls back to localhost | next.config.mjs | Throw in production builds when unset |
| PS-4 | P2 | Exam | Mark button enabled after expiry | practice-session 862–878 | `disabled={isLocked}` |
| PS-5 | P2 | UX | Navigation/mark silently saves & grades | practice-session 391–440 | Make autosave explicit in copy |
| ERR-1 | P2 | Resilience | No `error.tsx` / `global-error.tsx` | app/ | Add branded error boundaries |
| SSR-1 | P2 | UX | Auth pages prerender blank | app/login, register | Give `<Suspense>` a fallback |
| A11Y-2 | P2 | A11y | `<Link><Button>` nesting | guards 34, practice-session 601/604 | `Button asChild` or styled Link |
| SEC-1 | P2 | Security | `safeNext` allows `/\` | auth-pages 42 | Reject `\` and parse with `new URL` |
| SEC-2 | P2 | Security | No CSP | next.config.mjs | Add CSP (script-src self + hash of init script) |
| DATA-1 | P2 | Perf | No fetch cache | hooks/use-api | Small module cache or adopt SWR/React Query |
| DEAD-1 | P2 | Hygiene | ~20 dead files, duplicate helpers | §13 | Delete / merge |
| FMT-1 | P2 | Hygiene | 72 files unformatted, two Prettier configs, pnpm vs npm | repo | One config, `format` once, add `format:check` to CI |
| VIS-2 | P2 | Visual | In-app h1 24–28px | page-header.tsx | Scale to ~32–36px per Resend |
| VIS-3 | P2 | Visual | Inline "No data yet" instead of EmptyState | analytics, admin taxonomy | Use `EmptyState` |
| SEO-2 | P2 | SEO | No favicon/OG/manifest; fixed themeColor | app/ | Add `icon.tsx`/`opengraph-image`, per-theme `themeColor` |
| MAINT-1 | P2 | Maint. | 1,205 & 1,115-line files | practice-session, admin-question-pages | Extract hooks (`useSessionTimer`, `useAnswerPersistence`) & sub-components |
| PROD-1 | P2 | Product | No math rendering; profile not editable | question views, profile | KaTeX; profile edit form |

---

## 15. Recommended roadmap

| Phase | Scope | Items | Est. size |
|---|---|---|---|
| **F1 — Exam safety** | Frontend practice screen | PS-1, PS-2, PS-3, PS-4 (+ backend XP deferral in parallel) | S–M |
| **F2 — Foundations** | Perf / SEO / a11y basics | PERF-1, VIS-1, SEO-1, A11Y-1, ERR-1, SSR-1, OPS-1 | S |
| **F3 — Quality gates** | CI | CI-1 (e2e in CI), FMT-1 (format + check) | S–M |
| **F4 — Cleanup** | Hygiene | DEAD-1, duplicate format/safeNext, legacy tokens | S |
| **F5 — Polish** | Resend refinement | VIS-2, VIS-3, A11Y-2, SEO-2, DATA-1 | M |
| **F6 — Product** | Features | Math rendering, profile editing, MAINT-1 refactor | M–L |

Before starting F1 one product decision is needed: **at submit, should never-saved selections be graded (current behaviour) or discarded (GATE-style, only saved answers count)?**

---

## 16. Repository state note

- Your local branch `arena/8d0eb242-prepforge` (HEAD b469548) has **201 uncommitted changes** and its frontend files resemble **pre-PR #15** `main`. Any frontend work should start from `origin/main` (0ad9c9c), otherwise the Resend redesign could be overwritten.
- `main` history has been rewritten several times (it is currently a single root commit) — reference PRs by number rather than old SHAs.

---

## Part 2 — Remediation & verification log (this branch)

# PREPForge — Complete Frontend Analysis Report

**Date:** 2026-12-06
**Branch audited:** `arena/e9261eb2-prepforge` (base `0ad9c9c` + uncommitted logic/smoothness improvements)
**Scope:** `apps/frontend` (`src/**`, `e2e/**`, build/runtime config) plus frontend↔backend contract & RBAC parity checks.
**Method:** Static code inspection of all 131 TS/TSX modules + `globals.css`, live production-build (`next build` / `next start`) asset measurement from rendered HTML on `:3000`, RSC client-reference manifest inspection, WCAG 2.1 AA contrast computation, WHATWG URL redirect testing, and 30-test Playwright E2E results.
**Audit mode:** Read-only — no application source files were modified during this analysis.

---

## 1. Executive Summary

PREPForge's frontend is a **modern, disciplined, client-heavy Next.js 16 App Router application** with a strong custom monochromatic design system, a well-designed zero-dependency client SWR cache, server-resolved session bootstrap, and a carefully hardened live-exam state machine. Typecheck, ESLint (React Compiler rules included), production build, and **30/30 Playwright E2E tests** all pass.

The recent logic/smoothness pass eliminated the largest UX bottlenecks (browser `/auth/me` waterfalls on cold loads, per-question bookmark/note N+1 requests, timer-tick option re-renders, mid-flight save races, focus loss on async buttons, and blank loading states).

The remaining gaps are concentrated in **six areas**:
1. **One real security bug (P0):** `safeNext()` in `auth-pages.tsx` is bypassable via backslashes (`/login?next=/\evil.com` resolves cross-origin under WHATWG URL parsing).
2. **Muted text contrast fails WCAG AA (P1):** `--muted-rgb: #737373` measures **3.67–4.43:1** on dark surfaces and **3.98–4.35:1** on light elevated surfaces (minimum for normal text is **4.5:1**).
3. **Uniform page metadata & missing static assets (P1):** `layout.tsx` defines a `title.template` (`"%s · PREPForge"`), but **none of the 26 `page.tsx` files export `metadata`** — every tab has the identical title. There is no `public/` directory, `app/icon.*`, favicon (`GET /favicon.ico → 404`), OpenGraph image, `robots.txt`, or `sitemap.xml`.
4. **Client-component-only data architecture (P1/P2):** all 26 pages delegate immediately to `"use client"` feature modules; React Server Components are used only for `layout.tsx` auth bootstrap and `params` unwrapping. Consequently **~196.6 KB gzip of JS is shared across every route**, including `framer-motion` (**14.6 KB gz**) pulled into all routes via `MotionProvider` even though only `/` animates with it.
5. **Dead/duplicate modules and oversized files (P2):** 5 fully unused modules (`components/pyq/*`, `components/dashboard/StateCard.tsx`, `lib/constants.ts`, `lib/routes.ts`), two overlapping date/number formatters (`lib/format.ts` vs `utils/format.ts`) where the actively used one can throw/render `"Invalid Date"`, and two feature files exceeding 1,100 lines.
6. **Test coverage blind spots (P2):** 30 strong E2E tests cover practice/timed-gating/notes/history/analytics/report RBAC/smoothness, but there are **zero frontend unit/component tests** and no E2E coverage for admin CRUD (questions/subjects/topics/users), password reset, profile editing, bookmarks/mistakes/subjects pages, light theme, mobile viewports, or automated a11y (`axe`).

### Health Scorecard

| Dimension | Rating | Summary |
|---|---|---|
| **Architecture & layering** | **A−** | Clean `app → features → services → lib/api` flow; thin route shells; browser-only cache invariant. Under-utilizes RSC for data fetching. |
| **Data fetching & caching** | **A** | Typed SWR cache (150-entry LRU), in-flight dedupe, render-phase key hydration, prefix invalidation, focus revalidation, primed result cache. |
| **Exam reliability & UX** | **A** | Versioned serial save queue, flush-before-complete, visibility/beforeunload flush, memoized clock/palette/options, sealed timed verdicts, shortcuts. |
| **Visual design system** | **A** | Cohesive Resend-style monochrome tokens in dark + light, 8 reusable UI primitives, restrained semantic color discipline, zero external font requests. |
| **Performance / bundle** | **B+** | ~209–219 KB gz initial JS+CSS per route; idle route prefetch; pure-CSS transitions. `framer-motion` in root bundle and client-only pages cap further gains. |
| **Accessibility (a11y)** | **B** | Modal focus trap + focus restore, skip link (authed shell), `aria-current`, reduced-motion CSS + context, `aria-busy` buttons. `muted` contrast fails AA; missing skip link on public/auth/exam shells; no shortcut help legend. |
| **Security** | **B+** | First-party HttpOnly cookie proxy, strict `onUnauthorized` handling, exact FE↔BE RBAC parity, `nosniff`/`DENY` frame headers. **1 open-redirect bypass (P0)**; no CSP/Permissions-Policy headers. |
| **Code health** | **B+** | Strict TS, discriminated unions, React 19 compiler lint clean. Some dead code, duplicate formatters, two >1,100-line feature files, mixed npm/pnpm metadata. |
| **Testing & CI readiness** | **B+** | 30/30 E2E passing with stable `data-testid`s + smoothness regression specs. Missing unit tests, mobile/light-mode/a11y automation, and several page flows. |

---

## 2. Codebase Snapshot

### 2.1 Technology Stack

| Layer | Choice | Version / Notes |
|---|---|---|
| Framework | Next.js (App Router, Turbopack builds) | `^16.3.2`, `reactStrictMode: true` |
| UI runtime | React / React DOM | `^19.0.0` |
| Language | TypeScript | `^5.9.3`, `moduleResolution: "bundler"`, path alias `@/* → ./src/*` |
| Styling | Tailwind CSS + CSS custom properties | `^3.4.10` + PostCSS + Autoprefixer; RGB channel tokens (`rgb(var(--…-rgb) / <alpha-value>)`) |
| Class composition | `clsx` + `tailwind-merge` + `class-variance-authority` | `cn()` in `lib/utils.ts`; `buttonVariants` via CVA |
| Animation | CSS keyframes (global) + `framer-motion` (landing/motion kit) | `^11.18.2` |
| Charts / icons | Hand-rolled inline SVG (`components/ui/charts.tsx`, `icon.tsx`) | Zero chart/icon library dependencies |
| Dates / numbers | Native `Intl.*` + custom helpers | Zero `date-fns`/`dayjs` dependency |
| Lint / format | ESLint 9 flat config (`eslint-config-next/core-web-vitals`) + Prettier | Includes React Hooks v6 / React Compiler rules (`refs`, `set-state-in-effect`) |
| E2E | Playwright | `^1.62.1`, Desktop Chrome only in `playwright.config.ts` |
| Package manager | **npm workspaces** at root (`package-lock.json`), `pnpm@9.15.0` declared in `apps/frontend/package.json` + `pnpm-workspace.yaml` | Tooling metadata mismatch (P3) |

**Dependency footprint is very lean:** only 7 runtime dependencies (`next`, `react`, `react-dom`, `framer-motion`, `clsx`, `tailwind-merge`, `class-variance-authority`). No component library, state library, or data-fetching library is bundled.

### 2.2 Size & Module Distribution

- **Total TS/TSX source:** **131 files**, **15,467 lines** (excluding `src/types` breakdown below; `globals.css` adds **381 lines**).
- **`"use client"` directives:** **53 files** (~40% of modules; **100% of feature screens**).
- **Unit/component test files in frontend:** **0**. **E2E spec files:** **9** (30 tests).

| Directory | Files | Lines | Role |
|---|---:|---:|---|
| `src/app` | 49 | 374 | 26 `page.tsx` shells, root `layout.tsx`, `template.tsx`, `error.tsx`, `not-found.tsx`, 19 `loading.tsx` |
| `src/components/ui` | 8 | 1,680 | Design-system primitives (button, card/badge/stats, charts, fields, icon, overlay, states, theme-toggle) |
| `src/components/layout` | 9 | 1,166 | `AppShell`, `Rail`, `MobileBar`, `Topbar`/`MarketingHeader`, guards, breadcrumbs/pagination, route progress |
| `src/components/motion` | 15 | 1,021 | `MotionProvider`, `Reveal`, `Stagger`, `MagneticButton`, `TiltCard`, `AnimatedCounter`, etc. |
| `src/components/landing` + `dashboard` + `pyq` | 5 | ~120 + dead files | `Hero` + landing pieces + 3 unused illustrative components |
| `src/features/practice` | 8 | 3,139 | Setup, live session, save queue, exam parts, options, detail, results, report dialog |
| `src/features/admin` | 3 | 2,134 | Admin dashboard/users/audit/reports, question studio/editor/review, taxonomy CRUD |
| `src/features/auth` | 4 | 853 | `AuthProvider` + login/register/reset-password split-panel screens |
| `src/features/{dashboard,landing,analytics,student,subjects,history,notes}` | 7 | 1,935 | Student workspace screens |
| `src/lib` (+ `lib/motion`) | 12 | 1,240 | API client, query cache, SSR auth, env, init scripts, navigation, motion presets (+ unused modules) |
| `src/services` | 1 | 318 | Typed service facade (`authService`, `practiceService`, `analyticsService`, `adminService`, …) + cache invalidation |
| `src/hooks` | 5 | 268 | `useApi`, `useAuth`, `useRequireAuth`, `useMediaQuery`, `useReducedMotion` |
| `src/types` | 4 | ~700 (`api.ts` = 577) | API DTOs & envelope types mirroring Phase 4 contracts |
| `src/styles/globals.css` | 1 | 381 | Dark/light token layers, base styles, reduced-motion overrides, keyframes |

### 2.3 Largest Source Files (Split Candidates)

| File | Lines | Observation |
|---|---:|---|
| `src/features/admin/admin-question-pages.tsx` | **1,116** | Hosts question list, editor route wrapper, moderator review view, `EditorForm`, option/NAT editors, import flow. |
| `src/features/practice/practice-session.tsx` | **1,111** | Hosts session bootstrap, timer state machine, save-queue wiring, palette/notes/bookmark/shortcuts, expired handling. Already extracted `exam-parts.tsx` + `exam-save-queue.ts`; still large. |
| `src/types/api.ts` | 577 | Single shared API contract module (acceptable, though split by domain would improve navigation). |
| `src/features/admin/admin-dashboard-pages.tsx` | 569 | Combines admin overview, user management, audit log, and report queue (4 distinct screens in 1 file). |
| `src/features/practice/practice-setup.tsx` | 517 | Filter builder + question-count/mode/timed config + recent presets. |
| `src/features/auth/auth-pages.tsx` | 514 | Login, register, and reset-password screens in one module → all three routes share the same auth chunk. |

---

## 3. Architecture & Rendering Model

### 3.1 Layered Data Flow

```text
Browser URL
   │
   ▼
RootLayout (async Server Component — app/layout.tsx)
   │  1. THEME_INIT_SCRIPT + SIDEBAR_INIT_SCRIPT inline in <head> (prevents theme/rail flash)
   │  2. await resolveServerAuth() → reads gate_pyq_session cookie
   │        • no cookie  → { kind: "unauthenticated" } (0 network calls)
   │        • cookie set  → server fetch GET <internal-api>/auth/me (cache: no-store, 2.5s timeout)
   │        • 401/403     → unauthenticated
   │        • error/5xx   → { kind: "unknown" } (client falls back to /auth/me; never false-logs-out)
   ▼
<AuthProvider initialAuth> → <ToastProvider> → <MotionProvider> → <AppShell>
   │
   ├─ Auth screens (/login, /register, /reset-password): bare children (no rail/topbar)
   ├─ Live exam (/practice/[sessionId]): focus mode (<main> only + RouteProgress)
   ├─ Marketing home (/): MarketingHeader + LandingPage (guest) / AppShell (authed)
   └─ Authenticated shell: Skip-link + <Rail> + <MobileBar> + <Topbar> + <main id="main-content">
           │
           ▼
      <Template> (.route-enter CSS animation, remounts per segment)
           │
           ▼
      page.tsx (Server Component) → <RequireAuth | RequireAdmin> (client guard) → FeatureScreen ("use client")
           │
           ▼
      useApi(key, staleTime) ──► query-cache.ts (browser-only LRU + in-flight dedupe + SWR events)
           │
           ▼
      services/index.ts ──► lib/api.ts (fetch, 30s timeout, combined AbortSignal, ApiError, 401 broadcast)
           │
           ▼
      Same-origin /api/v1/* ──► next.config.mjs rewrite ──► API_PROXY_TARGET / BACKEND_INTERNAL_URL
```

### 3.2 Strengths of the Current Architecture

1. **Security-safe SSR cache boundary:** `lib/query-cache.ts` explicitly no-ops on the server (`isClient()`), preventing cross-user data leakage through module-level Node state. `lib/server-auth.ts` forwards **only** `gate_pyq_session`, never arbitrary incoming cookies.
2. **Graceful degradation on SSR auth failure:** if the backend is briefly unreachable during SSR, `resolveServerAuth()` returns `"unknown"` and the client retries `/auth/me` rather than bouncing a valid user to `/login`. This fallback was directly exercised and proven during E2E isolation.
3. **Thin route layer:** all 49 files under `src/app` total only **374 lines** — routing, loading boundaries, and guards are separated from business/UI logic in `src/features`.
4. **Shell specialization:** live exams drop the sidebar/topbar into focus mode; auth screens render a dedicated split-panel layout; mobile uses `MobileBar` + safe-area insets (`env(safe-area-inset-bottom)`).
5. **React 19 / Next 16 compliance:** passes React Compiler lint rules (`react-hooks/refs`, `react-hooks/set-state-in-effect`), uses `useSyncExternalStore` for mount detection without hydration mismatches, and awaits Next 16 async `params` / `cookies()`.

### 3.3 Architectural Limitation — RSC Is Not Used for Data Fetching

Every `page.tsx` renders a client guard wrapping a `"use client"` feature screen. Consequences:
- **Two-step data waterfall on cold loads:** HTML streams → JS downloads & hydrates → `useApi` fetches `/dashboard/summary`, `/analytics/*`, etc. Server auth is resolved on the server, but page data is not.
- **Client guards return `null` while redirecting:** unauthenticated hits to `/dashboard` return HTTP `200` with a client guard that calls `router.replace("/login?next=/dashboard")` after hydration, rather than a server `redirect()` (HTTP 307). (Verified: `GET /dashboard` unauth → `200`.)
- **Larger universal JS baseline:** all pages ship the client guard + feature component + `useApi` code instead of streaming server-rendered data.

**Opportunity (P2, structural):** for read-heavy screens (`/subjects`, `/questions/[id]`, `/results/[sessionId]`, `/analytics`, `/dashboard`), perform server `redirect()` when `initialAuth.kind === "unauthenticated"`, and optionally fetch initial data in RSC route shells (forwarding the session cookie server-to-server) while keeping `useApi` with `initialData` for client revalidation/polling. Keep interactive surfaces (live exam, editors, filters) as client components.

---

## 4. Route & Access-Control Inventory (26 Pages)

All 19 protected routes have dedicated streamed `loading.tsx` skeletons (`RouteSkeleton`). Public/auth routes render fast shells without `loading.tsx`.

| Route | Access guard (FE) | Backend RBAC match | Feature component | `loading.tsx` | E2E coverage |
|---|---|---|---|---|---|
| `/` | Public (shell if authed) | Public | `LandingPage` | — | ✅ `routes`, nav links |
| `/login` | Public | Public | `LoginPage` (`<Suspense>`) | — | ✅ Used by ~20 specs |
| `/register` | Public | Public | `RegisterPage` (`<Suspense>`) | — | ✅ `practice`, `smoothness` |
| `/reset-password` | Public | Public | `ResetPasswordPage` (`<Suspense>`) | — | ❌ None |
| `/dashboard` | `RequireAuth` | Authenticated | `DashboardPage` | `dashboard` | ⚠️ Indirect (smoothness cache) |
| `/practice` | `RequireAuth` | Authenticated | `PracticeSetupPage` (`<Suspense>`) | `form` | ✅ Setup → start |
| `/practice/[sessionId]` | `RequireAuth` | Owner-scoped | `PracticeSessionPage` | `exam` | ✅ 15+ exam specs |
| `/results/[sessionId]` | `RequireAuth` | Owner + completed | `ResultPage` | `detail` | ✅ Practice + timed gating |
| `/questions/[id]` | `RequireAuth` | Published / authorized | `QuestionDetailPage` | `detail` | ⚠️ Via notes flow |
| `/history` | `RequireAuth` | Owner-scoped | `HistoryList` | `list` | ✅ 4 history specs |
| `/analytics` | `RequireAuth` | Owner-scoped | `AnalyticsPage` | `dashboard` | ✅ 3 analytics specs |
| `/subjects` | `RequireAuth` | Public taxonomy / authed | `SubjectsPage` | `list` | ❌ None direct |
| `/subjects/[subjectId]/topics` | `RequireAuth` | Public taxonomy / authed | `TopicsPage` | *(inherits `/subjects` only if grouped — currently none at this segment)* | ❌ None direct |
| `/bookmarks` | `RequireAuth` | Owner-scoped | `BookmarksPage` | `list` | ⚠️ In-exam bookmark only; page untested |
| `/mistakes` | `RequireAuth` | Owner-scoped | `MistakesPage` | `list` | ❌ None |
| `/notes` | `RequireAuth` | Owner-scoped | `NotesPage` | `list` | ✅ 4 notes specs |
| `/profile` | `RequireAuth` | Owner-scoped | `ProfilePage` | `form` | ❌ None |
| `/admin` | `RequireAdmin` (mod+admin) | `modOrAdmin` (with admin-only user/audit widgets gated by `isAdmin`) | `AdminDashboardPage` | `dashboard` | ⚠️ Indirect via report flow |
| `/admin/questions` | `RequireAdmin` (mod+admin) | `modOrAdmin` ✅ | `AdminQuestionsPage` | `list` | ⚠️ Indirect |
| `/admin/questions/new` | `RequireAdmin allowModerator={false}` | `adminOnly` ✅ | `AdminQuestionEditorPage` | *(none — inherits `/admin/questions/loading.tsx`)* | ❌ None |
| `/admin/questions/[id]/edit` | `RequireAdmin` (mod sees `ModeratorReviewView`, admin sees `EditorForm`) | `GET` = `modOrAdmin`, `PUT` = `adminOnly`, publish/reject = `modOrAdmin` ✅ | `AdminQuestionEditorPage` | *(inherits `/admin/questions/loading.tsx`)* | ❌ None |
| `/admin/subjects` | `RequireAdmin allowModerator={false}` | `adminOnly` ✅ | `AdminSubjectsPage` | `list` | ❌ None |
| `/admin/topics` | `RequireAdmin allowModerator={false}` | `adminOnly` ✅ | `AdminTopicsPage` | `list` | ❌ None |
| `/admin/users` | `RequireAdmin allowModerator={false}` | `adminOnly` ✅ | `AdminUsersPage` | `list` | ❌ None |
| `/admin/audit` | `RequireAdmin allowModerator={false}` | `adminOnly` ✅ | `AdminAuditPage` | `list` | ❌ None |
| `/admin/reports` | `RequireAdmin` (mod+admin) | `modOrAdmin` ✅ | `AdminReportsPage` | `list` | ✅ `reports-rbac.spec.ts` |
| `*` (404) | Public | — | `not-found.tsx` | — | ❌ None |

**Verified RBAC parity:** frontend moderator/admin gates match `apps/backend/src/api/admin/admin.routes.ts` on **every** admin route, including the four-eyes rule ("you authored this question — another moderator or admin must publish it") and hiding admin-only widgets from moderators on `/admin`. Server enforcement remains authoritative; client guards are UX-only.

**Minor route-boundary gap:** `/subjects/[subjectId]/topics`, `/admin/questions/new`, and `/admin/questions/[id]/edit` do not have their own sibling `loading.tsx` (`loading.tsx` only applies to its own segment and children, not sibling `[subjectId]`/`new`/`[id]` segments). Adding `loading.tsx` in those three folders removes client-side `PageLoading` flashes on cold deep links.

---

## 5. Data Fetching, Caching & State Management

### 5.1 API Client (`src/lib/api.ts` — 317 lines)
- Envelope unwrapping (`{ success, data, error }`) into typed `ApiError` with frozen `details` and a `fieldErrors` map for inline form errors.
- **Timeouts & cancellation:** 30s default timeout (`timeoutMs: 0` disables); combines caller `AbortSignal` with an internal timeout `AbortController`; distinguishes `TIMEOUT`, `ABORTED`, `NETWORK_ERROR`, and `INVALID_RESPONSE`. Fixed `TimeoutError` misclassification so timeouts are not silently swallowed as cancellations.
- **Global 401 broadcast:** `onUnauthorized` subscribers notify `AuthProvider`, which clears the query cache and flips status to `unauthenticated` → route guards redirect to `/login?next=…` instead of rendering 10 card-level 401 errors.

### 5.2 Client Query Store (`src/lib/query-cache.ts` + `src/hooks/use-api.ts`)
- **Bounded LRU:** `MAX_ENTRIES = 150`, Map-insertion-order eviction with `touch()` on read/write.
- **In-flight dedupe:** `runQuery(key, fetcher)` returns the existing `entry.inFlight` promise when two components request the same key simultaneously (verified on `/dashboard` + topbar sharing `dash:summary`).
- **SWR behavior:** `peekQuery` hydrates synchronously in render-phase state adjustment (`renderedIdentity !== identity`), so back-navigation and filter switches paint cached data with **zero intermediate skeleton frame**, then quietly revalidate if `Date.now() - updatedAt >= staleTime`.
- **Event bus:** `invalidateQueries(...prefixes)` marks `updatedAt = 0` (keeps stale data on screen — no flash) and notifies matching mounted hooks; `visibilitychange → visible` triggers throttled focus revalidation; `setQueryData` supports optimistic writes and response priming; `clearQueryCache()` runs on login, logout, and 401.
- **Discriminated state:** `loading | success | error` plus `initialLoading` vs `fetching` (used for subtle "Updating…" badges and pagination busy guards).

### 5.3 Cache Key & Freshness Matrix (`src/services/index.ts` + feature callers)

| Domain | Keys | Default `staleTime` | Invalidated / primed by |
|---|---|---:|---|
| Taxonomy & questions | `subjects:*`, `topics:*`, `questions:${id}` | **120s** | Admin taxonomy/question mutations (`admin:*` + `subjects`/`topics`/`questions`) |
| Dashboard | `dash:summary`, `dash:weak:5`, `dash:weak:10` | **60s** (topbar `dash:summary` shares dashboard request) | `complete()` / attempt finalization |
| Analytics | `perf:overview`, `perf:subjects:1`, `perf:topics:1:${subjectId\|all}`, `perf:difficulty`, `perf:types`, `perf:trend:12` | **60s** | `complete()` |
| History | `history:${page}:${status}:${mode}` | **20s** | `complete()`, draft/attempt save |
| Results | `results:${sessionId}` | **300s**, **primed by `complete()`** | `complete()` writes result payload directly via `setQueryData` |
| Bookmarks / Notes / Mistakes | `bookmarks:page:${page}`, `bookmarks:q:${qid}`, `notes:page:${page}`, `notes:q:${qid}`, `mistakes:${page}:${subjectId}` | **20s** | Bookmark toggle (optimistic), note save/delete, `complete()` |
| Admin | `admin:questions:*`, `admin:question:${id}`, `admin:users:*`, `admin:audit:*`, `admin:reports:*`, `admin:subjects:*`, `admin:topics:*` | **20s** (taxonomy 60s) | Respective admin mutations |

### 5.4 Live Exam State (`practice-session.tsx` + `exam-save-queue.ts`)
- **Explicit-save model:** selecting an option marks the question dirty locally; no auto-POST on every click. Saves happen on **Save & Next**, question navigation, `visibilitychange → hidden` (uses `keepalive` draft where applicable), `beforeunload`, and `flushAll()` before `/complete`.
- **Versioned per-question serial queue:** if an edit happens while a save POST is in flight, the queue re-sends the newest snapshot after the in-flight request settles (E2E-verified: wrong answer → leave mid-flight → return → correct → submit = 100%).
- **Timed verdict sealing:** timed sessions store `is_correct: null` client-side until completion; palette cells show answered/marked state without leaking correctness.
- **Render isolation:** `memo(QuestionOptions)` keyed by stable `option.id`, plus memoized `ExamClock`, `Palette`, `SaveIndicator` in `exam-parts.tsx` — 1s timer ticks never re-render options (verified via DOM probe in `smoothness.spec.ts`).
- **Batch bootstrap:** bookmarks and notes load via batch `question_ids` endpoints instead of N requests.

### 5.5 Remaining Data/State Edge Cases

| Issue | Location | Impact | Priority |
|---|---|---|---|
| **Query string dropped on auth redirect** | `src/hooks/use-guards.ts:17` | `usePathname()` omits `useSearchParams()`. Visiting `/practice?subject=…&topic=…` while logged out redirects after login to `/practice` with filters lost. | P2 |
| **No cross-tab session sync** | `src/features/auth/auth-provider.tsx` | Logging out in tab A leaves tab B showing cached user data until its next API call returns 401 (HttpOnly cookie cannot be observed via `storage`; needs a `BroadcastChannel("prepforge-auth")` signal on login/logout/401). | P2 |
| **Uncached `AbortController` semantics with SWR dedupe** | `src/lib/query-cache.ts:runQuery` | A shared `inFlight` promise uses the first caller's `AbortSignal`. If component A (which started the fetch) unmounts while component B still needs `dash:summary`, A's abort cancels B's request too. B retains stale data / shows error until retry. Rare in practice because identical-key mounts overlap briefly, but a subscriber-refcounted abort would be cleaner. | P3 |
| **`practice-session.tsx` bypasses `useApi`** | `practice-session.tsx` | Intentional for the exam state machine, but initial session fetch doesn't dedupe into `query-cache`; acceptable trade-off given server-authoritative exam state. | — (by design) |

---

## 6. Design System & UI Component Audit

### 6.1 Token Architecture (`globals.css` + `tailwind.config.js`)
- **Dark theme (default):** pure black `--bg #000000`, `--navbar #050505`, `--sidebar #080808`, `--surface #0A0A0A`, `--surface-2 #141414`, `--surface-3 #1A1A1A`; hairline borders `#171717` (subtle), `#262626` (default), `#3F3F3F` (strong); white `--primary #FFFFFF` with black `--fill-ink #000000` on primary buttons.
- **Light theme:** monochrome counterpart (`#FFFFFF` / `#F5F5F5` / `#EBEBEB`, black primary, `#525252` secondary) so `ThemeToggle` works without reintroducing chromatic brand colors.
- **Semantic color discipline:** `success`/`warning`/`danger` are restricted to grading/verdicts, form errors, and destructive actions. Difficulty, subject, role, mode, and active-user badges are neutral (`difficultyTone` in `card.tsx:97`).
- **Legacy chromatic aliases safely neutralized:** `iris`, `forge`, `accent`, `.text-gradient-brand`, `.surface-sheen`, `.bg-hex-grid`, `--glow-*` all map to greyscale / `none`. Zero blur/glow/chromatic gradient regressions found.
- **Typography & layout:** system font stack (no web-font network waterfall, zero font CLS); radii `sm2/md2/lg2 = 6/8/12px`; content max width `--content` via `max-w-content`.
- **Motion restraint:** CSS keyframes `overlay-in` (140ms), `pop-in` (180ms), `route-enter` (180ms, 4px translate), `toast-in/out` (180/150ms), `bar-grow` (550ms scaleX). Full `prefers-reduced-motion: reduce` overrides disable all custom animations and smooth scrolling.

### 6.2 Primitive Inventory (`src/components/ui/*` — 8 files)

| Module | Exports | Quality notes |
|---|---|---|
| `button.tsx` | `Button`, `buttonVariants` (6 variants: `primary`/`forge`/`secondary`/`danger`/`ghost`/`link`; 5 sizes) | `loading` uses `aria-disabled` + `aria-busy` + click guard instead of native `disabled` → **preserves focus** during async submission; spinner overlay hides label with `invisible` to prevent width shift. |
| `card.tsx` | `Card`, `CardTitle`, `Badge`, `difficultyTone`, `StatCard`, `SegmentProgress`, `ProgressBar` | `BarFill` bars animate via `bar-grow`; difficulty tones neutral. |
| `charts.tsx` | `AccuracyRing`, `TrendAreaChart`, `accuracyColor`, `accuracyToneClass` | Pure SVG, `<title>` tooltips on trend points; zero chart library weight. |
| `field.tsx` | `FieldShell`, `Input`, `PasswordInput`, `Select`, `NumberInput`, `CONTROL_BASE` | Label/hint/error wiring via `FieldShell`; password visibility toggle. |
| `icon.tsx` | `Icon`, `IconName` (44 icons) | Inline stroke SVGs, tree-shakeable single module. |
| `overlay.tsx` | `ToastProvider`, `useToast`, `Modal` | Toast dedupe + max 3 visible + `role="alert"` for errors / `role="status"` otherwise; `Modal` has focus trap, Escape close, `[data-autofocus]`, focus restore on unmount, and **ref-counted scroll lock with scrollbar-width compensation** (no layout shift). |
| `states.tsx` | `Spinner`, `PageLoading`, `SkeletonList`, `EmptyState`, `ErrorState`, `RouteSkeleton` (5 variants) | Consistent loading/empty/error vocabulary across all 19 feature files. |
| `theme-toggle.tsx` | `ThemeToggle`, `useTheme`, `setTheme`, re-export `THEME_INIT_SCRIPT` | Init script applied before paint prevents theme flash. |

---

## 7. Bundle Size & Runtime Performance (Measured on Production Build)

Measured by fetching rendered HTML for 17 representative routes from `next start` (`:3000`), resolving every `<script>`/`<link>` under `/_next/static/`, and computing raw + gzip-6 sizes from `.next/static/**`.

### 7.1 Global Baseline
- **Global CSS:** `.next/static/chunks/2z18a1irwafrq.css` = **42.5 KB raw / 9.1 KB gzip** (all routes).
- **Common JS across all 17 measured routes:** 10 chunks = **638.2 KB raw / 196.6 KB gzip**.
- **Polyfill chunk (`0cz1d0mv5g_q7.js`):** **110.0 KB raw / 38.5 KB gzip**. Next's default browser target still emits a sizable polyfill/runtime chunk; verify whether your production browser matrix (modern Chromium/Firefox/Safari) needs all of it (`browserslist` targeting `defaults and supports es6-module` / modern only can trim legacy polyfills).

### 7.2 Initial JS + CSS Payload per Route (gzip)

| Route | Assets | Raw | **Gzip** | Route-specific Δ vs common |
|---|---:|---:|---:|---:|
| `/` (landing) | 12 | 692.1 KB | **209.2 KB** | +12.6 KB |
| `/login` | 12 | 694.4 KB | **209.8 KB** | +13.2 KB |
| `/register` | 12 | 694.4 KB | **209.8 KB** | +13.2 KB |
| `/history` | 12 | 694.3 KB | **210.2 KB** | +13.6 KB |
| `/notes` | 12 | 696.8 KB | **210.9 KB** | +14.3 KB |
| `/subjects` | 12 | 700.2 KB | **211.4 KB** | +14.8 KB |
| `/dashboard` | 12 | 700.6 KB | **211.6 KB** | +15.0 KB |
| `/questions/[id]` | 12 | 700.5 KB | **211.9 KB** | +15.3 KB |
| `/bookmarks`, `/mistakes`, `/profile` | 12 | 701.9 KB | **212.0 KB** | +15.4 KB |
| `/analytics` | 12 | 704.3 KB | **212.6 KB** | +16.0 KB |
| `/practice` (setup) | 12 | 705.2 KB | **213.0 KB** | +16.4 KB |
| `/admin` | 12 | 708.3 KB | **213.4 KB** | +16.8 KB |
| `/results/[sessionId]` | 12 | 713.0 KB | **214.8 KB** | +18.2 KB |
| `/admin/questions` | 12 | 718.9 KB | **216.3 KB** | +19.7 KB |
| `/practice/[sessionId]` (live exam) | 13 | 723.5 KB | **218.6 KB** | +22.0 KB |

*Note: `/admin/questions/new` and `/admin/questions/[id]/edit` additionally pull `EditorForm` (part of the 1,116-line `admin-question-pages.tsx` module).*

### 7.3 Key Chunk Breakdown

| Chunk | Raw | Gzip | Role |
|---|---:|---:|---|
| `02fh7_m5mrih8.js` | 223.8 KB | **70.0 KB** | React DOM + framework client runtime |
| `2-rtuqsgzmno4.js` | 161.9 KB | **44.0 KB** | Next.js App Router client / shared vendor |
| `0cz1d0mv5g_q7.js` | 110.0 KB | **38.5 KB** | Polyfills / baseline runtime |
| **`1h777nfa2ozw6.js`** | **48.7 KB** | **14.6 KB** | **`framer-motion` (`MotionConfig` subtree) — loaded on ALL routes via `MotionProvider`** |
| `1lgf48moc3_3z.js` | 35.4 KB | **12.0 KB** | Shared root client boundary (shell/providers) |
| `19mx3mg6lkumu.js` | 28.2 KB | **7.4 KB** | Root main shared modules |
| `3m5f_ik-ew6fh.js` (login) | 14.8 KB | **4.4 KB** | App shell + auth screen modules |

### 7.4 Performance Wins Already in Place
- **Cold-load auth waterfall removed:** server-resolved session means 0 browser `/auth/me` requests when SSR resolves the cookie.
- **Shared summary query:** topbar + dashboard dedupe `dash:summary` into 1 request.
- **Instant back-nav:** SWR cache paints cached pages immediately.
- **Idle prefetching:** `AppShell` warms `/dashboard`, `/practice`, `/history`, `/analytics`, `/subjects` via `router.prefetch()` inside `requestIdleCallback` once per session for authenticated users.
- **Delayed route progress bar:** `RouteProgress` only appears when navigation is genuinely slow, avoiding distracting flashes on instant transitions.
- **Timer isolation:** exam options do not re-render every second.
- **No layout shift on modal open:** scrollbar compensation + fixed-dimension buttons during loading.
- **Zero external font/image requests:** system font stack + inline SVG icons/charts.

### 7.5 Performance Opportunities

1. **Keep `framer-motion` out of non-landing routes (−14.6 KB gz on 16+ routes) — P2, easy.**
   `app/template.tsx` explicitly documents *"Keeps framer-motion out of the root client bundle entirely"*, but `MotionProvider.tsx` now imports `MotionConfig` from `framer-motion` in the root layout. Move `<MotionConfig reducedMotion="user">` out of root `MotionProvider` into `components/landing/Hero.tsx` / `features/landing/landing-page.tsx` (or a `next/dynamic` wrapper loaded only by motion components). `MotionProvider` itself only needs React context + media-query hooks.
2. **Code-split heavy, rarely visited surfaces — P2.**
   - Dynamically import `EditorForm` / JSON bulk-import UI inside `admin-question-pages.tsx` so `/admin/questions` list doesn't parse editor code.
   - Split `auth-pages.tsx` into `login-form.tsx`, `register-form.tsx`, `reset-password-form.tsx` sharing `AuthCard` so `/login` doesn't ship register/reset validation code.
   - Lazy-mount the inline `note-editor` modal and `report-question-dialog` on the live exam screen (saves exam-critical parse cost).
3. **RSC initial data for read-heavy pages — P2, medium effort.** Stream `/subjects`, `/dashboard`, `/analytics`, `/results/[sessionId]` with server-fetched initial data (cookie forwarded server-side) to eliminate post-hydration fetch waterfalls on cold visits.
4. **Review modern browser targets — P3.** Audit the 38.5 KB gz polyfill chunk against your supported browsers.

---

## 8. Accessibility (WCAG 2.1 / 2.2 AA) Audit

### 8.1 What Passes / Is Strong
- **Modal accessibility:** `role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-describedby` via `useId()`, full Tab/Shift+Tab focus trap (filters hidden elements via `offsetParent`), Escape closes, `[data-autofocus]` support, and focus restoration to the trigger element on close.
- **Async buttons:** `aria-busy` + `aria-disabled` while loading; `:focus-visible` 2px outline with offset on buttons and controls.
- **Live regions:** toast container `aria-live="polite"`, error toasts `role="alert"`, access-denied panel `role="alert" aria-live="assertive"`, `ErrorState` retry semantics.
- **Navigation state:** `aria-current="page"` on `Rail`, `MobileBar`, `Breadcrumbs`, and `Pagination`; `<nav aria-label="…">` landmarks; `<main id="main-content">`.
- **Reduced motion:** both CSS (`@media (prefers-reduced-motion: reduce)`) and JS (`useReducedMotion` → `MotionContext.enableRich = false` disables cursor/magnetic/tilt effects).
- **Semantic colors exceed AA easily:** on dark `surface-2` (`#141414`): `success #4ADE80` = **10.57:1**, `warning #FBBF24` = **11.04:1**, `danger #F87171` = **6.66:1**; `secondary #A3A3A3` = **7.30:1** (AAA).
- **Touch target minimums:** smallest icon buttons are `h-7 w-7` (28px, toast dismiss) and `h-8 w-8` (32px, modal close) — pass **WCAG 2.2 AA 2.5.8 (24×24 CSS px)**. Primary buttons are 36–44px tall; `.touch-target` (44×44px) exists for coarse pointers (below Apple/Google 44–48px recommendation on a few icon-only buttons — minor).

### 8.2 Confirmed Failure — `--muted-rgb` Text Contrast (P1)

Computed via WCAG relative luminance formula on exact hex tokens:

| Theme | Foreground | Background | Ratio | AA Normal Text (≥4.5:1) | AA Large Text / UI (≥3.0:1) |
|---|---|---|---:|---|---|
| Dark | `--muted #737373` | `--bg #000000` | **4.43:1** | ❌ **FAIL** (by 0.07) | ✅ Pass |
| Dark | `--muted #737373` | `--surface #0A0A0A` | **4.18:1** | ❌ **FAIL** | ✅ Pass |
| Dark | `--muted #737373` | `--surface-2 #141414` | **3.89:1** | ❌ **FAIL** | ✅ Pass |
| Dark | `--muted #737373` | `--surface-3 #1A1A1A` | **3.67:1** | ❌ **FAIL** | ✅ Pass |
| Light | `--muted #737373` | `--bg / --surface #FFFFFF` | **4.74:1** | ✅ Pass | ✅ Pass |
| Light | `--muted #737373` | `--surface-2 #F5F5F5` | **4.35:1** | ❌ **FAIL** | ✅ Pass |
| Light | `--muted #737373` | `--surface-3 #EBEBEB` | **3.98:1** | ❌ **FAIL** | ✅ Pass |

`text-muted` is used for breadcrumbs, table headers, timestamps, helper labels, placeholders, and icon buttons — frequently at `text-xs` (12px) inside `surface`/`surface-2` cards, where it sits at **3.89–4.18:1**.

**Minimal, monochrome-preserving fix (2 token lines in `globals.css`):**
- Dark `--muted-rgb`: `115 115 115` (`#737373`) → **`138 138 138` (`#8A8A8A`)** → **6.08:1** on `#000`, **5.34:1** on `#141414`, **5.04:1** on `#1A1A1A` (still clearly dimmer than `--secondary #A3A3A3`).
- Light `--muted-rgb`: `115 115 115` → **`102 102 102` (`#666666`)** → **4.84:1** on `#EBEBEB`, **5.15:1** on `#F5F5F5`, **5.74:1** on `#FFFFFF`.

### 8.3 Other Accessibility Gaps

| Finding | Location | Details | Priority |
|---|---|---|---|
| **Skip-to-content link only in authenticated shell** | `app-shell.tsx` | Live exam (`/practice/[id]`), marketing home (`/`), and auth screens render `<main>` or content without a skip link (live exam has `<main id="main-content">` but no skip anchor; marketing/auth don't wrap content in `<main>` landmark). | P2 |
| **Identical document titles across all 26 pages** | All `page.tsx` | WCAG 2.4.2 (Page Titled): every tab announces `"PREPForge — GATE CS & IT PYQ Practice"`. Screen-reader users and browser history can't distinguish Dashboard vs Analytics vs Exam. | P1 |
| **Keyboard shortcuts have no visible help / `aria-keyshortcuts`** | `practice-session.tsx` | `←`/`→`, `1`–`6`, `M`, `B` work outside inputs/modals, but there is no `?` shortcut cheatsheet or `aria-keyshortcuts` on options/buttons. `1`–`6` on radio/checkbox options can also surprise users who expect number keys to type into NAT fields (already guarded inside inputs). | P2 |
| **MSQ options vs ARIA role semantics** | `question-options.tsx` | Verify MCQ uses `role="radio"` inside `role="radiogroup"` (or native inputs) and MSQ uses `role="checkbox"` with `aria-checked`; custom clickable `<div>`/`<button>` cards need Space/Enter parity and clear `aria-checked`/`aria-pressed`. | P2 (verify + add `axe` test) |
| **Timer announcements** | `exam-parts.tsx` (`ExamClock`) | `data-testid="timer"` updates every second; ensure it is **not** `aria-live` (good — 1s live announcements would flood screen readers), and add a polite low-time warning announcement once at 60s remaining. | P3 |
| **No automated a11y gate** | `e2e/` | Add `@axe-core/playwright` checks on dashboard, practice exam, results, login, and one admin form. | P2 |

---

## 9. Security Audit

### 9.1 P0 — Open-Redirect Bypass in `safeNext()` (`src/features/auth/auth-pages.tsx:42`)

```ts
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}
```

**Verified exploit:** WHATWG URL parsing treats backslashes as path separators for special schemes (`http:`/`https:`):

```text
new URL("/\\evil.com", "https://prepforge.app").href  →  "https://evil.com/"
```

`"/\evil.com"` starts with `"/"` and does **not** start with `"//"`, so `safeNext` accepts it. After login/register (`router.push(next)`), Next.js resolves the URL and can navigate the user to an attacker-controlled origin — enabling phishing right after a legitimate PREPForge login (`/login?next=/\evil.com`).

**Fix (strict relative-path validation):**
```ts
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  // Reject backslashes and C0/control/whitespace chars before any URL parsing.
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u0020\u007f]/.test(raw)) return "/dashboard";
  try {
    const base = "https://prepforge.local";
    const parsed = new URL(raw, base);
    if (parsed.origin !== base) return "/dashboard";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/dashboard";
  }
}
```
Also check any other `next` consumers (`RegisterPage`, `ResetPasswordPage` links) reuse the same hardened helper.

### 9.2 What Is Secure / Well-Designed

| Control | Status | Evidence |
|---|---|---|
| **Session token storage** | ✅ Strong | Raw session token exists **only** in an `HttpOnly` `SameSite=Lax` cookie (`gate_pyq_session`); never in `localStorage` or JSON login response. |
| **First-party API proxy** | ✅ Strong | Browser calls relative `/api/v1/*`; `next.config.mjs` rewrites server-side to `API_PROXY_TARGET` / `BACKEND_INTERNAL_URL` (never `NEXT_PUBLIC_*`), keeping cookies first-party across Vercel + Render split hosting and avoiding `localhost` calls from the user's browser. |
| **SSR cookie forwarding** | ✅ Strong | `server-auth.ts` forwards only `gate_pyq_session=<encoded value>` with `cache: "no-store"`; never forwards arbitrary cookies or auth headers. |
| **Cross-user cache isolation** | ✅ Strong | `query-cache.ts` is strictly client-only; `clearQueryCache()` on login, logout, and any 401 prevents account-switch data bleed. |
| **Timed-exam verdict sealing** | ✅ Strong | `is_correct` stays `null` on the client during timed exams; no answer keys rendered in `QuestionOptions`/palette until `/complete`. |
| **RBAC parity** | ✅ Verified | All 9 admin routes match backend `adminOnly` vs `modOrAdmin` rules; moderators cannot reach question creation/editing forms or user/taxonomy/audit admin APIs. |
| **`dangerouslySetInnerHTML`** | ✅ Safe | Single usage in `app/layout.tsx` for static, compile-time `THEME_INIT_SCRIPT` + `SIDEBAR_INIT_SCRIPT` (`lib/init-scripts.ts`) — zero user-controlled HTML interpolation anywhere in `src`. |
| **Security headers** | ⚠️ Partial | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` set in `next.config.mjs`. |

### 9.3 Missing Security Headers (P2 — `next.config.mjs`)

1. **Content-Security-Policy (CSP):** none set. Because `layout.tsx` injects an inline theme/sidebar `<script>` and Next requires `'unsafe-inline'` for styles unless nonced, adopt a **nonce-based CSP** via `middleware.ts` (Next 16 supports nonce propagation to inline scripts) with at minimum:
   - `default-src 'self'`
   - `script-src 'self' 'nonce-<random>' 'strict-dynamic'` (plus `'unsafe-eval'` only in dev)
   - `style-src 'self' 'unsafe-inline'` (Tailwind inline style props for dynamic bar widths require this unless moved to CSS vars — still safe with `script-src` nonced)
   - `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'` (+ explicit API origin if split-origin mode is used), `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, `upgrade-insecure-requests` (prod).
2. **`Permissions-Policy`:** add `camera=(), microphone=(), geolocation=(), interest-cohort=()`.
3. **HSTS (`Strict-Transport-Security`):** terminate/enforce at Vercel/Render edge or add `max-age=63072000; includeSubDomains; preload` in production only.
4. **Replace `X-Frame-Options` complement:** `frame-ancestors 'none'` in CSP covers modern browsers; keep `X-Frame-Options: DENY` for legacy agents.

---

## 10. Reliability, Error Handling & Edge Cases

### 10.1 Strong Coverage Already Verified
- **Consistent UI states:** every data-driven feature file wires `ErrorState` (with `retry`), `EmptyState` (with CTA), and `PageLoading`/`SkeletonList`/`initialLoading`. `analytics-page.tsx` `retryAll()` now retries all 7 queries.
- **Route-level recovery:** `app/error.tsx` (`reset()` + dashboard link + `[route-error]` digest logging) and `app/not-found.tsx` (clean 404 with home CTA).
- **Busy-guarded pagination:** `Pagination` `busy` prop wired across **all** student (history, notes, bookmarks, mistakes) and admin (questions, subjects, topics, users, audit, reports) lists, with reduced-motion-aware `scrollToListTop()`.
- **Expired timed sessions:** both backend (`listPracticeSessions` mode-include + SQL deadline-aware status filtering) and frontend expired-on-load screen handle first-contact-after-expiry without crashing; racing `/complete` `409 SESSION_ALREADY_COMPLETED` is treated as completed.
- **Optimistic logout:** immediate local session + cache clear even if `/logout` network call is slow.

### 10.2 Remaining Reliability Issues

| Issue | File(s) | Behavior / Risk | Fix | Priority |
|---|---|---|---|---|
| **Unsafe date formatting in active util** | `src/utils/format.ts:35-43` | `formatDate` / `formatDateTime` call `new Date(iso).toLocaleDateString(...)` directly. Malformed non-empty strings throw `RangeError: Invalid time value` in some engines (or render `"Invalid Date"`), which can take down an entire list render (caught only by root `error.tsx`). Also uses runtime-default locale (`undefined`) instead of `en-IN`. | Consolidate into null/invalid-safe `toDate()` guard from `lib/format.ts` with fixed `"en-IN"` locale. | **P1** |
| **Duplicate formatter modules with different contracts** | `src/lib/format.ts` vs `src/utils/format.ts` | `lib/format.ts` is null-safe + `en-IN` (`formatDate`, `formatPercent`, `formatDuration`, `truncate`, `initials`, `formatName` — almost entirely unused; only `formatNumber` imported once). `utils/format.ts` is imported in 13 places and uses `Math.round(value * 100)` for ratios vs `lib/format`'s `/100` raw percent — high risk of 100× bugs if a developer imports from the wrong module. | Merge into one `@/lib/format` with explicit names (`formatRatioPercent` vs `formatPercent`) and delete the duplicate. | P2 |
| **Deep-link query params lost on login redirect** | `src/hooks/use-guards.ts:17` | `router.replace(\`/login?next=${encodeURIComponent(pathname)}\`)` drops `?subject_id=…&mode=…`. | Compose `pathname + (search ? \`?${search}\` : "")` via `useSearchParams()` (wrap guard consumer in `<Suspense>` as required by Next). | P2 |
| **No offline / poor-network indicator on exam saves** | `exam-parts.tsx` (`SaveIndicator`) | Save failures retain dirty state, but if the browser goes fully offline mid-exam, the student only discovers it on a failed save/submit. | Add a passive `window.addEventListener("offline"/"online")` banner in focus mode ("You're offline — answers stay on this device and will retry when reconnected") backed by retry-with-backoff in `ExamSaveQueue`. | P2 |
| **`localStorage` quota / private-mode throws** | `lib/init-scripts.ts`, `rail.tsx`, `theme-toggle.tsx` | Check every `localStorage.setItem` is wrapped in `try/catch` (Safari private mode / storage-disabled contexts can throw `QuotaExceededError`/`SecurityError`). | Guard all storage writes/reads with a tiny `safeStorage` helper. | P2 (verify) |

---

## 11. Code Quality & Maintainability Findings

### 11.1 Confirmed Dead Code (Safe to Delete — Zero Importers in `src`)

| File | Lines (approx) | Evidence |
|---|---:|---|
| `src/components/pyq/AnswerOption.tsx` | ~60 | Header says `(illustrative)`; 0 imports outside itself. Superseded by `features/practice/question-options.tsx`. |
| `src/components/pyq/BookmarkButton.tsx` | ~40 | Header says `src/components/pyq/BookmarkButton.tsx`; 0 importers. Live exam owns `bookmark-button`. |
| `src/components/dashboard/StateCard.tsx` | ~20 | Header says `(illustrative)`; 0 importers. Superseded by `components/ui/card.tsx` `StatCard`. |
| `src/lib/constants.ts` | ~30 | 0 imports across `src`. |
| `src/lib/routes.ts` | ~40 | 0 imports across `src` (`lib/navigation.ts` is the one actually used). |
| Unused exports in `src/lib/format.ts` | ~180 of ~200 | Only `formatNumber` is imported (1 file); `formatDate`, `formatDateTime`, `formatRelative`, `formatPercent`, `formatDuration`, `formatScore`, `truncate`, `initials`, `formatName` have 0 callers. |
| `src/types/common.ts`, `src/types/api-params.ts` | — | 0 direct imports (check whether re-exported via `types/index.ts` before deleting). |

### 11.2 Maintainability Improvements

1. **Split oversized feature modules (P2):**
   - `admin-question-pages.tsx` (1,116 lines) → `questions-list.tsx`, `question-editor-form.tsx`, `moderator-review-view.tsx`, `question-import-dialog.tsx`.
   - `practice-session.tsx` (1,111 lines) → `use-exam-session.ts` (bootstrap + timer + expiry state machine), `use-exam-shortcuts.ts` (keyboard handling), `exam-note-sheet.tsx`, leaving `practice-session.tsx` as composition.
   - `admin-dashboard-pages.tsx` (569 lines) → one file per route (`overview`, `users`, `audit`, `reports`) — already 4 separate routes in `app/admin/*`.
   - `auth-pages.tsx` (514 lines) → shared `auth-card.tsx` + 3 route-specific form files.
2. **Unify workspace tooling metadata (P3):** root uses **npm workspaces** (`package-lock.json`, `"workspaces": ["apps/*"]`), but `apps/frontend/package.json` declares `"packageManager": "pnpm@9.15.0"` + `"engines.pnpm"` and root has `pnpm-workspace.yaml`. Remove stale pnpm declarations (or standardize on one) so Corepack/CI doesn't pick the wrong package manager.
3. **Dependency alignment (P3):** `framer-motion ^11.18.2` predates React 19 / Next 16 (v12 / `motion` package is the actively maintained React 19-compatible line). Current build + E2E pass, so no urgency, but plan an upgrade alongside moving it out of the root bundle. Also keep `@types/node` (`^20`) aligned with runtime Node (`.nvmrc`/CI Node version).
4. **Prettier scope (P3):** `npm run format` at root rewrites unrelated historical files; add/verify `.prettierignore` covers generated Prisma client, `.next`, `dist`, `package-lock.json`, and legacy docs so formatting diffs stay scoped.

---

## 12. Testing & Quality Gates

### 12.1 Current Gates (All Passing)

| Gate | Command | Status |
|---|---|---|
| Type safety | `npx tsc --noEmit` | ✅ Pass |
| Lint (incl. React Compiler rules) | `npx eslint .` | ✅ Pass |
| Production build | `npx next build` (Turbopack) | ✅ Pass |
| Browser E2E (isolated `prepforge_test` DB + compiled backend) | `playwright test --workers=1` | ✅ **30/30 passed (~1.5 min)** |
| Live smoke | `/`, `/login`, `/dashboard`, `/api/v1/subjects` proxy, `/health/db` | ✅ 200 OK (17–53 ms warm) |

### 12.2 E2E Coverage Map (9 Specs, 30 Tests)

| Spec | Tests | What it proves |
|---|---:|---|
| `practice.spec.ts` | 1 (+ describe) | Register → setup → start → answer → complete → result happy path |
| `practice.hardening.spec.ts` | 4 | Refresh rehydration (answer/mark/palette/timer), MSQ multi-select, NAT tolerance bounds, bookmark persistence |
| `practice.timed-gating.spec.ts` | 5 | Timed verdict sealing, untimed instant verdict, timed refresh, countdown auto-submit, expired-on-load |
| `history.spec.ts` | 4 | 2 sessions listed with labels, status filter, Resume, View result |
| `analytics.spec.ts` | 3 | Populated analytics sections, fresh-user empty placeholders, nav link |
| `notes.spec.ts` | 4 | Empty state, create/edit/delete via question detail, nav link, inline exam note |
| `reports-rbac.spec.ts` | 1 | Student report → moderator gated UI → resolve in report queue |
| `routes.spec.ts` | 5 | Landing, `/login`, `/register` load; `/dashboard` & `/practice` protected |
| `smoothness.spec.ts` | 3 | Cold load skips browser `/auth/me` + deduped summary + cached back-nav; option DOM identity across timer ticks + save focus retention; mid-flight edit race → 100% + primed result |

### 12.3 Missing Test Coverage (Recommended Additions)

1. **Frontend unit tests (Vitest + React Testing Library — currently 0):**
   - `safeNext()` (including `/\evil.com`, `//evil.com`, `%5c`, control chars, valid nested paths + query strings).
   - `query-cache.ts` (LRU eviction at 150, in-flight dedupe, `invalidateQueries` prefix matching, server no-op).
   - `ExamSaveQueue` (version supersession mid-flight, `flushAll` ordering, retry on 5xx/network vs terminal 4xx).
   - Unified `format` helpers (null, `NaN`, invalid ISO string, negative marks `1/3` rounding).
2. **E2E gaps (Playwright):**
   - **Admin CRUD:** create subject → topic → MCQ/MSQ/NAT question → four-eyes publish by second staff user → student sees it in practice; user role change + self-lockout guard; audit log entry written; bulk JSON import validation errors.
   - **Auth flows:** reset-password request → token confirm → old sessions revoked → login with new password; `?next=` preserves query params and rejects external/backslash targets.
   - **Student pages:** `/bookmarks` (remove from list), `/mistakes` (practice-mistakes launch), `/profile` (update name/target subject), `/subjects → /subjects/[id]/topics → start practice`.
   - **Viewports & themes:** add Playwright projects for **Mobile Chrome (390×844)** and **Tablet/iPad**, plus a **light-theme** pass checking token contrast and mobile bottom-nav safe areas.
   - **Automated accessibility:** `@axe-core/playwright` on 5 key screens after fixing `--muted-rgb`.

---

## 13. Prioritized Action Plan

> **None of the fixes below have been applied yet** — this turn was a read-only audit. Items marked *(Quick win)* are small, isolated edits.

### P0 — Security (Fix Immediately)

| # | Finding | File(s) | Fix | Effort |
|---|---|---|---|---|
| **P0-1** | Open-redirect bypass via `/\evil.com` in `safeNext()` | `src/features/auth/auth-pages.tsx:42` | Reject `\` + control/whitespace chars and verify `new URL(raw, base).origin === base`; add unit + E2E regression tests. | **15 min** *(Quick win)* |

### P1 — High-Value UX, Accessibility & Correctness

| # | Finding | File(s) | Fix | Effort |
|---|---|---|---|---|
| **P1-1** | `--muted #737373` fails WCAG AA on dark (3.67–4.43:1) & light elevated surfaces (3.98–4.35:1) | `src/styles/globals.css` | Dark `--muted-rgb: 138 138 138` (`#8A8A8A`, ≥5.04:1); light `--muted-rgb: 102 102 102` (`#666666`, ≥4.84:1). Purely monochrome, no layout change. | **5 min** *(Quick win)* |
| **P1-2** | All 26 pages share identical `<title>`; missing favicon/OG/robots/sitemap | `src/app/**/page.tsx`, `src/app/icon.svg`, `src/app/robots.ts`, `src/app/sitemap.ts` | Export `metadata = { title: "Dashboard" }` (etc.) on every page (`title.template` already appends `· PREPForge`); dynamic `generateMetadata` on `[id]` routes; add monochrome SVG icon + `opengraph-image` + `robots.ts`/`sitemap.ts` + `metadataBase`. Eliminates `/favicon.ico` 404. | **45–60 min** |
| **P1-3** | Active `utils/format.ts` date helpers can throw/render `"Invalid Date"` | `src/utils/format.ts`, `src/lib/format.ts` | Add invalid-date guard (`Number.isNaN(d.getTime()) → "—"`), pin `"en-IN"` locale, consolidate duplicate formatters into one module. | **30 min** *(Quick win)* |

### P2 — Performance, Resilience & Maintainability

| # | Finding | File(s) | Fix | Effort |
|---|---|---|---|---|
| **P2-1** | `framer-motion` (14.6 KB gz) loaded on all routes via root `MotionProvider` | `components/motion/MotionProvider.tsx`, `features/landing/landing-page.tsx` | Remove `MotionConfig` from root provider; wrap only landing/motion consumers in `<MotionConfig reducedMotion="user">`. Restores `template.tsx`'s zero-framer root invariant. | **15 min** *(Quick win)* |
| **P2-2** | Query params lost on login redirect; no cross-tab logout sync | `hooks/use-guards.ts`, `features/auth/auth-provider.tsx` | Include `useSearchParams()` in `?next=`; broadcast login/logout/401 over `BroadcastChannel` so other tabs expire + clear cache immediately. | **45 min** |
| **P2-3** | Missing CSP & Permissions-Policy headers | `next.config.mjs`, new `src/middleware.ts` | Nonce-based CSP (`script-src 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`) + `Permissions-Policy`. | **1–2 hrs** (test Next inline bootstrap carefully) |
| **P2-4** | Missing `loading.tsx` on 3 nested segments; skip link / `<main>` gaps on public & exam shells | `app/subjects/[subjectId]/topics/`, `app/admin/questions/{new,[id]/edit}/`, `app-shell.tsx`, `landing-page.tsx` | Add 3 sibling `loading.tsx` files (`form`/`detail` variants); add global skip-link + `<main>` landmarks on marketing/auth/exam shells. | **30 min** |
| **P2-5** | Dead code & 1,100-line feature files; un-split auth/admin bundles | `components/pyq/*`, `components/dashboard/StateCard.tsx`, `lib/{constants,routes}.ts`, `admin-question-pages.tsx`, `practice-session.tsx`, `auth-pages.tsx` | Delete 5 dead modules; split `auth-pages.tsx` and `admin-question-pages.tsx` by route + `next/dynamic` for editor/import; extract `use-exam-session.ts` + `use-exam-shortcuts.ts`. | **2–3 hrs** |
| **P2-6** | Test blind spots | `e2e/*`, new Vitest setup | Add Vitest for `safeNext`/cache/save-queue/format; Playwright specs for admin CRUD, reset-password, profile/bookmarks/mistakes, mobile viewport, light theme, `@axe-core/playwright`. | **Half–1 day** |
| **P2-7** | Offline exam resilience & shortcut discoverability | `practice-session.tsx`, `exam-save-queue.ts`, `exam-parts.tsx` | Offline/online banner + capped exponential retry in queue; `?` keyboard-shortcut modal + `aria-keyshortcuts`. | **1–2 hrs** |
| **P2-8** | RSC data streaming & server-side auth redirects | `app/dashboard/page.tsx`, `app/subjects/page.tsx`, `app/results/[sessionId]/page.tsx`, `app/analytics/page.tsx` | Server `redirect("/login?next=…")` on cold unauthenticated hits + RSC initial fetch seeded into client SWR cache for read-heavy pages. | **Half day** (optional structural upgrade) |

### P3 — Nice-to-Have / Hygiene

- Audit the 38.5 KB gz polyfill chunk against a modern-only `browserslist`.
- Standardize on npm workspaces (remove stale `pnpm@9.15.0` / `pnpm-workspace.yaml` declarations).
- Plan `framer-motion` v11 → v12 (`motion`) upgrade when touching landing animations; align `@types/node` with CI Node version.
- Ref-counted abort for shared `runQuery` in-flight requests so one unmounting subscriber doesn't cancel another subscriber's identical request.

### Suggested First Batch ("< 2 hours, high impact, zero visual redesign")
1. **P0-1** `safeNext` hardening + unit test (15 min)
2. **P1-1** AA-compliant muted tokens in dark + light (5 min)
3. **P1-3** Null-safe unified date/number formatting (30 min)
4. **P2-1** Move `MotionConfig` out of root (−14.6 KB gz on every non-landing route) (15 min)
5. **P1-2** Per-page `metadata` titles + `app/icon.svg` + `robots.ts` + `metadataBase` (45 min)
6. **P2-4** 3 missing nested `loading.tsx` boundaries + global skip-link (20 min)

---

## Appendix A — Verified Contract Invariants to Preserve During Any Refactor

- **API envelope:** `{ success: boolean, data | error }` with snake_case DTOs; `ApiError.details` → `fieldErrors`.
- **Session cookie:** `gate_pyq_session` (HttpOnly, SameSite=Lax; overridable via `SESSION_COOKIE_NAME` in SSR).
- **Batch endpoints:** `GET /bookmarks?question_ids=` and `GET /notes?question_ids=` accept CSV or repeated params, max **100 UUIDs**; `notes` rejects combining `question_id` with `question_ids`.
- **Exam grading & verdicts:**
  - Untimed: `save-answer-button` reveals `"Correct"`/`"Incorrect"` immediately; `palette-cell-${i+1}` `aria-label` reflects verdict.
  - Timed: `is_correct` remains `null` until `/complete` (or lazy expiry finalization); palette shows answered/marked only.
  - Net-signed `marksAwarded` (1/3 negative marking on MCQ; MSQ/NAT rules unchanged).
- **Keyboard shortcuts (outside inputs/textareas/selects/modals):** `←`/`→` prev/next question, `1`–`6` option select, `M` mark for review, `B` bookmark.
- **Icon names allowed (`IconName`):** `dashboard, subjects, practice, history, bookmark, mistakes, analytics, notes, admin, sparkles, flame, target, clock, trophy, shield, check, check-circle, x-circle, alert, info, arrow-right, arrow-left, chevron-right, chevron-left, chevron-down, menu, x, search, filter, flag, edit, trash, logout, user, sun, moon, inbox, layers, trend-up, refresh, eye, eye-off, lock, mail`.
- **State component signatures:**
  - `<ErrorState error retry title? />`
  - `<EmptyState icon? title? message cta? onCta? secondaryCta? />`
  - `<PageLoading label? />`
  - `<RouteSkeleton variant={"dashboard"|"list"|"detail"|"form"|"exam"} />`
  - `<Pagination meta onPage busy? />`
- **Critical E2E selectors (must not rename):**
  - Landing: `h1` containing `"GATE CS & IT"`
  - Auth: `input[autocomplete="current-password"]`, `input[autocomplete="new-password"]`, `input[autocomplete="email"]`
  - Exam: `timer`, `palette`, `palette-cell-${i+1}`, `option-${id}`, `nat-input`, `nat-unit-input`, `bookmark-button`, `note-button`, `note-editor`, `note-save-button`, `mark-review-button`, `save-answer-button`, text `"Question 1 of N"`
  - History: `history-item`, `view-result-${id}`, `resume-${id}`

---

## Appendix B — Remediation & Verification Log (2026-12-06)

All P0/P1 items and the P2/P3 roadmap items above have been implemented in the working tree (uncommitted pending user review). Design tokens, monochrome Resend-style visual language, API contracts, RBAC rules, timed-verdict sealing (`is_correct: null` until complete), and all existing `data-testid` selectors were preserved.

### B.1 Milestones delivered

| Milestone | Scope | Key changes |
|---|---|---|
| **M1 — Foundations, formatting, dead weight, metadata** | P0 redirect fix, P1 contrast/metadata/assets, P2 cleanup | `lib/redirect.ts` (`safeNext` rejects protocol-relative, backslash, control-char, and percent-decoded bypasses incl. `/%09/evil.com`, `/%5cevil.com`, `/%2f%2fevil.com`); null-safe `en-IN` `lib/format.ts` (12 importers migrated); 21 dead files deleted; `framer-motion` uninstalled (0 bytes shipped); AA `--muted-rgb`; `SkipLink` + idle `canIdlePrefetch()`; per-route `metadata` on 26 `page.tsx` + `not-found.tsx`; `icon.svg`, `favicon.ico`, `robots.ts`, `sitemap.ts`, route `loading.tsx` skeletons. |
| **M2 — Auth sync, guards, tooling** | Cross-tab auth, query preservation, package-manager consistency | `lib/auth-channel.ts` (`BroadcastChannel` + `storage` fallback) wired into `auth-provider.tsx` for `signed-in`/`signed-out` across tabs; `use-guards.ts` preserves full `pathname?query` in `?next=`; `<Suspense>` around `useSearchParams()` guards; pnpm fields/`pnpm-workspace.yaml` removed (single `npm ci` lockfile); root `verify` / `verify:full` scripts; FE devDeps `vitest`, `@axe-core/playwright`, `@types/node@^22`. |
| **M3 — Route-scoped code splitting** | Oversized multi-route feature files | Split all 5 multi-route feature files into 14 route-scoped modules + shared helpers (`auth-shared.tsx`, `auth-errors.ts`, `admin-question-shared.ts`); updated all 15 `app/**/page.tsx` imports; deleted dead `features/auth/use-login.ts` (second vulnerable `startsWith("/")` check). |
| **M4 — Security headers & unit-test gate** | CSP nonces, Permissions-Policy, HSTS, Vitest + CI | `lib/csp.ts` + Next 16 `src/proxy.ts` mint a per-request nonce forwarded via request CSP header so Next nonces its own scripts; response emits `script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `Permissions-Policy`, and HSTS + `upgrade-insecure-requests` on prod HTTPS; `app/layout.tsx` nonces inline theme/sidebar script; CI frontend `Unit tests (gate)` added before Build. |
| **M5 — Exam resilience, shortcuts, unsaved-work guards** | Offline/reconnect, debounce autosave, stacked dialogs | 1.2s trailing-debounce autosave on answer/NAT/mark edits (previously saved only on navigation/tab-hide/explicit save); manual submit aborts if pre-submit `flushAll` fails so stale answers are never silently scored; `useOnlineStatus` + `OfflineBanner` + immediate reconnect flush + capped exponential backoff (3s→30s) restricted by `isRetryableSaveError` (no 4xx loops) + click-to-retry `SaveIndicator`; pure `dispatchExamShortcut` + `?` `ShortcutHelpDialog`; `ConfirmDialog` (`role="alertdialog"`) with top-most modal stack for `Escape`/backdrop; dirty guards on practice note editor and admin question editor; polite 60-second `ExamClock` live-region announcement. |
| **M6 — Expanded E2E & automated a11y** | `e2e/frontend-quality.spec.ts` (8 new tests) | Real CSP nonce coverage + inline-handler block + zero hydration errors; open-redirect & `?query` preservation; `@axe-core/playwright` WCAG 2.1 A/AA scans on `/login`, `/dashboard`, `/practice/[id]`, and shortcut dialog in dark + light themes; shortcuts + stacked `Escape` + offline→reconnect auto-save; cross-tab logout; admin editor dirty guard; reset-password weak-password error + session revocation + single-use token + old/new password login; mobile 390×844 light-theme drawer + zero horizontal overflow. |

### B.2 Additional defects caught & fixed while adding E2E coverage

- **WCAG 2.5.3 Label-in-Name violations (`label-content-name-mismatch`):** brand links (`aria-label="PREPForge home"` over visible `"PF PREPForge GATE CS & IT"`), topbar profile link (`"Open profile"` over avatar initial + first name), rail account-menu button, and practice-setup timed switch (`"Timed session"` hiding dynamic hint). Fixed by deriving accessible names from visible content (+ `sr-only` action context) and hiding decorative initials from the a11y tree.
- **Unnamed progress bars (`aria-progressbar-name`):** `SegmentProgress` (both variants) and `ProgressBar` in `components/ui/card.tsx` now expose `aria-label` + human-readable `aria-valuetext`.
- **ARIA semantics in exam:** single-choice MCQ container is now `role="radiogroup"` (MSQ stays `role="group"`); `aria-keyshortcuts` added on options (`1`–`6`), bookmark (`b`), mark (`m`), help (`?`), previous (`ArrowLeft`); removed prohibited `aria-label` on generic `<span>` in shortcut dialog; NAT unit input sets `autoComplete="off" spellCheck={false}`.
- **Opaque validation errors:** reset-password previously ignored `ApiError.fieldErrors` (weak password showed only `"Validation failed"` or raw `"new_password" must be…`). Extracted pure `features/auth/auth-errors.ts` (`describeError` + `humanizeFieldMessage`) surfaces concrete humanized messages inline and in banners; admin question editor error toast likewise surfaces the first field error.
- **Backend `test:unit` DB independence:** excludes all 10 DB-backed suites (`*.integration.test.ts`, `content-integrity`, `gamification.repo`, `gamification.routes`, `pyq-import`); `npm run verify` now passes with no database. Full DB suite available via `npm run test:integration --workspace backend`.


### B.3 Pre-commit review hardening

A full diff review before commit caught and fixed six additional edge cases (all covered by new unit/E2E assertions):

1. **Cross-account cache repopulation race (`lib/query-cache.ts`):** an in-flight request started before logout/account switch previously called `touch()` on resolve and re-inserted the prior user's data into the cleared cache. A monotonic `cacheEpoch` now drops writes from pre-clear requests.
2. **Cross-tab auth ordering race (`features/auth/auth-provider.tsx`):** a slower `/auth/me` triggered by an earlier `signed-in` broadcast could resolve after a newer `signed-out` event in a sibling tab. A monotonic `authEpochRef` plus synchronous `statusRef` updates make out-of-order resolutions no-ops.
3. **True `storage` fallback + cross-transport dedupe (`lib/auth-channel.ts`):** adds a `localStorage` `storage`-event fallback for browsers/frames without `BroadcastChannel`, with strict `{ v, id, event }` envelope validation (extra/PII keys rejected) and ID dedupe so dual-transport tabs never fire duplicate `/auth/me` lookups. Verified in E2E with `window.BroadcastChannel` disabled.
4. **Programmatic navigation progress (`lib/route-progress-store.ts`):** `router.push` / `router.replace` transitions (login/register redirect, start/finish practice, admin save/Cancel, profile logout, guard bounce) now activate `RouteProgress` via `pushWithProgress` / `replaceWithProgress`.
5. **Guest 404/error SkipLink landmark (`components/layout/app-shell.tsx`):** guest non-auth fallback screens now render `<main id="main-content">` while auth pages keep their single own `<main>`; asserted via `toHaveCount(1)` + axe on guest 404, `/login`, and `/dashboard`.
6. **Precision & hygiene:** `extractNonceFromCsp` matches exact directive names (`script-src-elem` no longer shadows `script-src`); admin editor dirty fingerprint is structural (no JSON string patching); removed the last custom `eslint-disable` in exam code (FE lint passes with `--report-unused-disable-directives --max-warnings 0`); E2E auth selectors use accessibility-tree `getByRole("textbox", …)` + `:visible` so hidden RSC streaming segments during `<Suspense>` swaps never cause strict-mode ambiguity; restored literal em-dash in root `package.json` and fixed `auth.ts` import/type ordering.

### B.4 Final verification results

| Gate | Result |
|---|---|
| Root `npm run verify` (BE + FE `tsc`, ESLint, DB-free unit tests) | **PASS** — ESLint 0 warnings |
| Frontend Vitest (`npm run test:unit --workspace frontend`) | **50/50 PASS** across 9 suites (`redirect`, `format`, `csp`, `query-cache` incl. post-logout epoch guard, `auth-channel` incl. storage fallback + dedupe, `route-progress-store`, `auth-errors`, `use-exam-shortcuts`, `exam-save-queue` incl. `isRetryableSaveError`) |
| Backend Vitest — DB-free (`test:unit`) | **277/277 PASS** (18 files) |
| Backend Vitest — full incl. DB integration (`TEST_DATABASE_URL=…prepforge_test`) | **388/388 PASS** (28 files) |
| Playwright E2E (10 spec files, isolated `:3001` → `:4001` on `prepforge_test`) | **38/38 PASS** (~2.1 min), zero axe WCAG 2.1 A/AA violations on scanned pages/themes (incl. guest 404); cross-tab logout verified with `BroadcastChannel` disabled |
| Production build (`next build`) | **PASS** |
| Live preview smoke (`:3000` → `:4000` on `prepforge_dev`, real Chromium login + 5 authenticated routes) | **PASS** — `/login`, `/favicon.ico`, `/icon.svg`, `/robots.txt`, `/sitemap.xml`, `/api/v1/health` all `200`; correct per-route `<title>`s; CSP/Permissions-Policy headers present; **0 console errors, 0 page errors, 0 ≥400 responses** |
| Modern-browser transfer on `/login` | ~**170 KB gz** JS+CSS (39.5 KB gz `noModule` legacy polyfill chunk is not downloaded by modern browsers; `framer-motion` 0 bytes) |

### Follow-up fixes (commit `8cc11d3`)

- Stale `dash:`/`perf:` SWR invalidation prefixes repointed at `analytics:`.
- Cross-tab `profile-updated` channel event; `query-cache` 10-minute hard TTL; coverage gate (v8 floor 60/50/60/60, wired into CI); axe + `/profile` + `/reset-password`; consolidated e2e helpers; `upload-artifact@v5`; consolidated this report; CSP reporting endpoint; reset-confirm rate limit env-tunable.

### Open recommendations (explicitly not implemented)

1. **Vercel preview CSP carve-out** (`VERCEL_ENV=preview`): kept intentionally. Preview branches need relaxed script/style allowances to work behind Vercel's ephemeral domains and remote-font subresource patterns; production builds remain strict `strict-dynamic` + nonce. The carve-out is gated on `VERCEL_ENV` and cannot activate in production. Revisit only if `VERCEL_ENV` semantics change.
2. **`next/image`**: not applicable — this app ships no raster imagery (all icons/logos are inline SVG/favicon). If product imagery is later introduced, adopt `next/image` with explicit `sizes` instead of raw `<img>`.
3. **HSTS**: terminate at the hosting edge (Vercel/Render) in production; app-level HSTS left out intentionally to avoid dual-authority confusion.
