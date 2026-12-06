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
