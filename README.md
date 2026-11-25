<!-- ═══════════════════════════════════════════════════════════════════════ -->
<!--                          🎯 PREPFORGE README                            -->
<!-- ═══════════════════════════════════════════════════════════════════════ -->

<!-- ─────────────────────────── 🎨 HERO HEADER ─────────────────────────── -->

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:6366f1,50:8b5cf6,100:ec4899&height=220&section=header&text=PrepForge&fontSize=90&fontColor=ffffff&fontAlignY=38&desc=Master%20GATE%20CS%20with%20Real%20PYQs&descAlignY=58&descSize=22&animation=fadeIn&stroke=ffffff&strokeWidth=0" width="100%" alt="PrepForge Header"/>

<a href="https://github.com/shubham17290/prepforge">
  <img src="https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=700&size=28&duration=3000&pause=1000&color=8B5CF6&center=true&vCenter=true&multiline=true&repeat=true&width=900&height=100&lines=%F0%9F%8E%AF+Server-Authoritative+Grading+Engine;%F0%9F%93%9A+22-Model+Prisma+Schema+%7C+4+Migrations;%F0%9F%94%90+PBKDF2-SHA512+%2B+Hashed+Sessions;%F0%9F%93%84+OCR+Ingestion+Pipeline+for+GATE+PYQs" alt="Typing SVG" />
</a>

<br/>

<!-- ───────────────────────── 🏅 PRIMARY BADGES ───────────────────────── -->

[![Status](https://img.shields.io/badge/Status-Actively%20Developed-22c55e?style=for-the-badge&logo=statuspage&logoColor=white)](#project-status)
[![Version](https://img.shields.io/badge/Version-v0.9.0-6366f1?style=for-the-badge&logo=semver&logoColor=white)](#roadmap)
[![License](https://img.shields.io/badge/License-MIT-fbbf24?style=for-the-badge&logo=opensourceinitiative&logoColor=black)](#license)

<!-- ───────────────────────── 🧬 TECH BADGES ROW ──────────────────────── -->

<img src="https://skillicons.dev/icons?i=ts,nodejs,express,nextjs,react,tailwind,prisma,postgres,redis,vitest,githubactions,docker&theme=dark&perline=12" alt="Tech Stack" />

<br/><br/>

<!-- ────────────────────── 📈 LIVE GITHUB STATS ROW ───────────────────── -->

<p>
  <img src="https://komarev.com/ghpvc/?username=shubham17290&label=Profile%20Views&color=8b5cf6&style=for-the-badge" alt="Profile Views" />
  <img src="https://img.shields.io/github/stars/shubham17290/prepforge?style=for-the-badge&color=fbbf24&logo=github" alt="Stars" />
  <img src="https://img.shields.io/github/forks/shubham17290/prepforge?style=for-the-badge&color=22c55e&logo=github" alt="Forks" />
  <img src="https://img.shields.io/github/issues/shubham17290/prepforge?style=for-the-badge&color=ec4899&logo=github" alt="Issues" />
  <img src="https://img.shields.io/github/last-commit/shubham17290/prepforge?style=for-the-badge&color=6366f1&logo=git" alt="Last Commit" />
</p>

<!-- ───────────────────── 🌐 QUICK NAVIGATION DOCK ────────────────────── -->

<a href="#overview"><kbd>📖 Overview</kbd></a> ·
<a href="#features"><kbd>✨ Features</kbd></a> ·
<a href="#architecture"><kbd>🏗️ Architecture</kbd></a> ·
<a href="#tech-stack"><kbd>🧰 Stack</kbd></a> ·
<a href="#getting-started"><kbd>🚀 Setup</kbd></a> ·
<a href="#api-reference"><kbd>🔌 API</kbd></a> ·
<a href="#testing"><kbd>🧪 Tests</kbd></a> ·
<a href="#grading"><kbd>🎯 Grading</kbd></a> ·
<a href="#roadmap"><kbd>🗺️ Roadmap</kbd></a>

<br/>

<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="100%" height="4px" alt="divider" />

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              📖 OVERVIEW                                -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="overview"></a>

<h2 align="center">📖 Overview</h2>

<div align="center">

**PrepForge** is a full-stack practice platform engineered specifically for **GATE Computer Science** aspirants. It is not another quiz wrapper — it is a complete learning system where every attempt is graded against **immutable question snapshots**, every session is **server-authoritative**, and every Previous Year Question is traceable back to its original paper.

The system rests on three pillars:

</div>

- **A strictly layered backend** — routes validate and shape, services own the business rules, and repositories are the only layer that touches Prisma.
- **A resilient content pipeline** — raw GATE PDFs are extracted, OCR-repaired, validated, and canonicalized before they ever reach the database.
- **A modern Next.js frontend** — feature-based modules, a typed service layer, and a motion-driven design system.

<br/>

<div align="center">

> ### 💡 Why PrepForge?
>
> Most practice platforms are thin CRUD wrappers.
> **PrepForge enforces real exam semantics** — negative marking, MSQ set-equality, NAT tolerance windows, timed verdict gating, and a review workflow where **nobody can approve their own content**.

</div>

<br/>

<div align="center">

| 🎯 **~1560** | 🧩 **22** | 🗄️ **4** | 🧪 **221+** | 🔌 **60+** | 🎓 **24** |
|:---:|:---:|:---:|:---:|:---:|:---:|
| PYQs Targeted | Prisma Models | Migrations | Backend Tests | API Routes | GATE Papers |
| <sub>2007–2026</sub> | <sub>fully mapped</sub> | <sub>versioned</sub> | <sub>unit + integration</sub> | <sub>9 routers</sub> | <sub>ingested</sub> |

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              ✨ FEATURES                                -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="features"></a>

<h2 align="center">✨ Features</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>
</div>

<table>
<tr>
<td width="50%" valign="top">

<h3 align="center">🎓 Practice Engine</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122041-518ac897-8d92-4c6b-9b3f-ca01dcaf38ee.png" width="60" />
</div>

- 🧮 **Server-authoritative grading** — MCQ exact-match, MSQ set-equality, NAT tolerance windows
- 📉 **Negative marking** with `Decimal(6,2)` precision
- ⏱️ **Timed mode** that withholds verdicts until session completion
- 🧊 **Frozen question snapshots** — every attempt pins an immutable `QuestionVersion`
- 🔄 **Full session lifecycle** — create → start → attempt → complete → review
- 🎨 **Question palette**, drafts, and per-question navigation

</td>
<td width="50%" valign="top">

<h3 align="center">📊 Analytics & Insights</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122065-2f028bae-25d6-4a3c-bc9f-175394ed5011.png" width="60" />
</div>

- 📈 **11 performance endpoints** — overview, subjects, topics, difficulty, types, trend
- 🎯 **Weakness detection** that surfaces low-accuracy areas
- 🔥 **Streak tracking** (`streak_days`) for habit formation
- 📜 **Practice history** with full session replay
- ❌ **Mistake log** designed for targeted revision
- 🧩 **Dashboard summary** cards with per-subject deltas

</td>
</tr>
<tr>
<td width="50%" valign="top">

<h3 align="center">📝 Study Tools</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122069-5b8169d7-1d8e-4a13-b245-a8e4176c99f8.png" width="60" />
</div>

- 📓 **Notes** — rich CRUD with per-question attachments
- 🔖 **Bookmarks** — save questions for focused revision
- 🔍 **Question detail** with explanations, hidden during live sessions
- 🗺️ **Taxonomy navigation** with accuracy heatmaps
- 🎯 **Personal accuracy deltas** when authenticated

</td>
<td width="50%" valign="top">

<h3 align="center">🛠️ Admin & Content</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122003-1c7c6cd4-93b5-4b9f-a4a1-a66e45e8e5f7.png" width="60" />
</div>

- 🗂️ **Full taxonomy CRUD** — subject → chapter → topic → subtopic
- ✍️ **Question editor** with publish and reject workflow
- 🚫 **Author ≠ Publisher** enforcement (OD-07)
- 📦 **Bulk JSON import** endpoint for content onboarding
- 📋 **Audit log** capturing every privileged action
- 👥 **User management** with role-based controls

</td>
</tr>
<tr>
<td width="50%" valign="top">

<h3 align="center">🎮 Gamification</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122041-518ac897-8d92-4c6b-9b3f-ca01dcaf38ee.png" width="60" />
</div>

- 🏆 **XP ledger** with idempotency keys — no double-awards, ever
- 📊 **Level progression** calculated from the ledger
- ⚛️ **Atomic XP grants** committed inside the attempt transaction
- 🔮 **Extensible design** ready for streaks, missions, and achievements

</td>
<td width="50%" valign="top">

<h3 align="center">🔐 Security</h3>

<div align="center">
  <img src="https://user-images.githubusercontent.com/74038190/216122065-2f028bae-25d6-4a3c-bc9f-175394ed5011.png" width="60" />
</div>

- 🔑 **PBKDF2-SHA512** with 310,000 iterations and per-user salt
- 🎫 **SHA-256 hashed session tokens** — plaintext never persists
- 🍪 **HttpOnly, SameSite=Lax cookies** with secure flag in production
- 🚦 **Login rate limiting** at 5/min per IP + email
- 🔒 **Account lockout** after 5 failed attempts within 15 minutes
- 🛡️ **Strict-key validation** — unknown fields are rejected, not ignored
- 🙈 **Answer-leak guards** on all public question endpoints

</td>
</tr>
</table>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            🏗️ ARCHITECTURE                              -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="architecture"></a>

<h2 align="center">🏗️ Architecture</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>
</div>

<h3 align="center">🌐 System Overview</h3>

```mermaid
graph TB
    subgraph Client["🖥️ Frontend — Next.js 16 App Router"]
        UI[Feature Modules<br/>practice · analytics · admin]
        Hook[useApi Hook<br/>loading / error / retry]
        Svc[Typed Service Layer]
        API[API Client<br/>envelope unwrap · timeout · ApiError]
    end

    subgraph Server["⚙️ Backend — Express 4 + TypeScript"]
        MW[Middleware<br/>auth · rate-limit · validation · errors]
        Routes[9 Routers<br/>/api/v1/*]
        Services[Business Logic<br/>grading · content · practice · analytics]
        Repos[Repositories<br/>Prisma access only]
    end

    subgraph Data["🗄️ Persistence"]
        Prisma[Prisma Client]
        PG[(PostgreSQL / Neon)]
    end

    subgraph Ingest["📄 Ingestion Pipeline — Offline"]
        PDF[GATE PDFs] --> Extract[Extract + OCR]
        Extract --> Parse[Parse Questions]
        Parse --> Validate[Validate + Classify]
        Validate --> Canonical[Canonical JSON]
        Canonical --> Staging[Staging Artifacts]
        Staging --> Importer[Idempotent Importer]
    end

    UI --> Hook --> Svc --> API
    API -->|HTTPS · HttpOnly cookie| MW --> Routes --> Services --> Repos --> Prisma --> PG
    Importer -.->|offline writes| Prisma

    style Client fill:#dbeafe,stroke:#3b82f6,color:#1e3a8a
    style Server fill:#fef3c7,stroke:#f59e0b,color:#78350f
    style Data fill:#dcfce7,stroke:#22c55e,color:#14532d
    style Ingest fill:#fae8ff,stroke:#a855f7,color:#581c87
```

<h3 align="center">🔄 Request Lifecycle</h3>

```mermaid
sequenceDiagram
    autonumber
    participant U as 👤 User
    participant F as 🖥️ Frontend
    participant R as 🛣️ Express Route
    participant V as ✅ Validator
    participant S as ⚙️ Service
    participant P as 📦 Repository
    participant DB as 🗄️ PostgreSQL

    U->>F: Submit answer
    F->>R: POST /practice-sessions/:id/attempts
    R->>V: strictKeys + typed getters
    V-->>R: 422 on invalid input
    R->>S: recordAttempt()
    S->>P: fetch frozen QuestionVersion
    P->>DB: SELECT question_version
    DB-->>P: Immutable snapshot
    S->>S: gradePracticeAnswer()
    S->>P: upsertAnswer + grant XP (tx)
    P->>DB: COMMIT
    S-->>R: { is_correct?, marks? } (gated if timed)
    R-->>F: 200 envelope
    F-->>U: Render feedback
```

<h3 align="center">🧬 Layered Backend</h3>

```mermaid
flowchart LR
    A[🌐 HTTP Request] --> B[🛡️ Middleware Chain]
    B --> C[🛣️ Routes<br/><sub>validate + shape</sub>]
    C --> D[⚙️ Services<br/><sub>business rules</sub>]
    D --> E[📦 Repositories<br/><sub>only Prisma touches</sub>]
    E --> F[(🗄️ PostgreSQL)]

    style A fill:#6366f1,color:#fff,stroke:#4338ca
    style B fill:#8b5cf6,color:#fff,stroke:#6d28d9
    style C fill:#a855f7,color:#fff,stroke:#7e22ce
    style D fill:#ec4899,color:#fff,stroke:#be185d
    style E fill:#f43f5e,color:#fff,stroke:#be123c
    style F fill:#22c55e,color:#fff,stroke:#15803d
```

<h3 align="center">📂 Directory Blueprint</h3>

```text
apps/backend/src/
├── 🎬 index.ts                    # Composition root
├── 🛣️ api/<domain>/*.routes.ts    # Thin HTTP layer (9 routers)
├── ⚙️ core/
│   ├── services/                  # Business logic (grading, content, practice)
│   ├── repositories/              # ONLY place Prisma is called
│   ├── middleware/                # auth, rate-limit, error handling
│   ├── grading/                   # Server-authoritative grading engine
│   ├── validation/                # Hand-rolled strict-key Validator
│   ├── errors/                    # 33 error codes + factories
│   └── config/                    # Typed env consumption
├── 📄 ingestion/                  # Offline PDF → DB pipeline (never routed)
└── 🧪 __tests__/                  # 15 test files, 221 cases
```

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            🧰 TECH STACK                                -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="tech-stack"></a>

<h2 align="center">🧰 Tech Stack</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>
</div>

<table align="center">
<tr>
<td align="center" width="25%">

<h3>🖥️ Frontend</h3>

<img src="https://skillicons.dev/icons?i=nextjs,react,ts,tailwind&theme=dark" />

<img src="https://img.shields.io/badge/Framer_Motion-animations-e91e63?style=flat-square&logo=framer&logoColor=white" />

<sub>App Router · client-side fetching · motion design system</sub>

</td>
<td align="center" width="25%">

<h3>⚙️ Backend</h3>

<img src="https://skillicons.dev/icons?i=nodejs,express,ts&theme=dark" />

<img src="https://img.shields.io/badge/Validator-strict--keys-3b82f6?style=flat-square" />

<sub>Layered REST · envelope contract · RBAC</sub>

</td>
<td align="center" width="25%">

<h3>🗄️ Database</h3>

<img src="https://skillicons.dev/icons?i=postgres,prisma&theme=dark" />

<img src="https://img.shields.io/badge/Neon-serverless-00e599?style=flat-square&logo=neon&logoColor=black" />

<sub>22 models · 4 migrations · snake_case mapping</sub>

</td>
<td align="center" width="25%">

<h3>📄 Ingestion</h3>

<img src="https://skillicons.dev/icons?i=python&theme=dark" />

<img src="https://img.shields.io/badge/tesseract.js-OCR-4285f4?style=flat-square&logo=google&logoColor=white" />

<sub>PDF → canonical JSON → staging → DB</sub>

</td>
</tr>
<tr>
<td align="center" width="25%">

<h3>🧪 Testing</h3>

<img src="https://skillicons.dev/icons?i=vitest,playwright&theme=dark" />

<sub>Isolated test DB · 7 E2E specs</sub>

</td>
<td align="center" width="25%">

<h3>🚀 Infra</h3>

<img src="https://skillicons.dev/icons?i=githubactions,docker,render&theme=dark" />

<sub>Postgres 16 service · CI quality gates</sub>

</td>
<td align="center" width="25%">

<h3>📊 Observability</h3>

<img src="https://skillicons.dev/icons?i=grafana,prometheus&theme=dark" />

<sub>Structured logs (roadmap)</sub>

</td>
<td align="center" width="25%">

<h3>🎨 Design</h3>

<img src="https://skillicons.dev/icons?i=figma,vercel&theme=dark" />

<sub>Design system · motion primitives</sub>

</td>
</tr>
</table>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                           🚀 GETTING STARTED                            -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="getting-started"></a>

<h2 align="center">🚀 Getting Started</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

Get PrepForge running locally in under five minutes.

</div>

<h3 align="center">📋 Prerequisites</h3>

<div align="center">

| 🛠️ Tool | 📌 Version | 📝 Notes |
|:---:|:---:|:---|
| **Node.js** | `>= 20` | LTS recommended |
| **PostgreSQL** | `>= 16` | Local instance or Neon branch |
| **npm** | `>= 10` | Workspace support required |

</div>

<h3 align="center">⚡ Installation</h3>

```bash
# 1️⃣ Clone the repository
git clone https://github.com/shubham17290/prepforge.git
cd prepforge

# 2️⃣ Install workspace dependencies
npm ci

# 3️⃣ Configure environment
cp .env.example apps/backend/.env
cp .env.example apps/frontend/.env.local
# ✏️ Fill in DATABASE_URL, FRONTEND_ORIGIN, and other required variables
```

<h3 align="center">🗄️ Database Setup</h3>

```bash
cd apps/backend

# 🔄 Apply migrations
npx prisma migrate deploy

# 🌱 Seed roles, question types, and demo data
npx prisma db seed

# ⚙️ Generate the Prisma client
npx prisma generate
```

<h3 align="center">🎬 Running Locally</h3>

```bash
# 🅰️ Terminal 1 — backend → http://localhost:4000
npm run dev --workspace backend

# 🅱️ Terminal 2 — frontend → http://localhost:3000
npm run dev --workspace frontend
```

<h3 align="center">🔑 Environment Variables</h3>

<details>
<summary><b>👉 Click to expand the full variable list</b></summary>

<br/>

| 🔑 Variable | 📝 Description | ⚠️ Required |
|---|---|:---:|
| `DATABASE_URL` | Pooled PostgreSQL connection string | ✅ |
| `DATABASE_URL_UNPOOLED` | Direct connection, used for migrations | ⚠️ Neon only |
| `FRONTEND_ORIGIN` | Allowed CORS origin | ✅ |
| `PORT` | Backend port (default `4000`) | — |
| `NODE_ENV` | `development` or `production` | ✅ |
| `SESSION_TTL_DAYS` | Session lifetime (default `30`) | — |
| `RATE_LIMIT_GLOBAL_PER_MINUTE` | Global limiter ceiling (default `120`) | — |
| `TEST_DATABASE_URL` | Isolated DB used by integration tests | ⚠️ Testing |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend-to-backend base URL | ✅ |
| `NEON_BRANCH` | Neon branch identifier | — |

</details>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            🔌 API REFERENCE                             -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="api-reference"></a>

<h2 align="center">🔌 API Reference</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

**Every endpoint mounts under `/api/v1` and speaks a consistent envelope.**

</div>

<h3 align="center">📬 Response Envelope</h3>

```jsonc
// ✅ Success
{
  "data": { /* payload */ },
  "meta": { "request_id": "..." }
}

// ❌ Error
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid input",
    "details": [{ "field": "email", "message": "must be valid" }]
  },
  "meta": { "request_id": "..." }
}
```

<h3 align="center">🗺️ Endpoint Map</h3>

<details>
<summary><b>🔐 Auth &nbsp;·&nbsp; 5 endpoints</b></summary>

<br/>

| Method | Route | Auth | Description |
|:---:|---|:---:|---|
| `POST` | `/auth/register` | — | Create a student account |
| `POST` | `/auth/login` | — | Authenticate and set an HttpOnly cookie |
| `POST` | `/auth/logout` | 🔒 | Revoke the active session |
| `GET` | `/auth/me` | 🔒 | Return the current user |
| `POST` | `/auth/reset-password` | — | Persist a password reset token |

</details>

<details>
<summary><b>📚 Subjects & Questions &nbsp;·&nbsp; 6 endpoints</b></summary>

<br/>

| Method | Route | Auth | Description |
|:---:|---|:---:|---|
| `GET` | `/subjects` | opt | List subjects with personal accuracy when authed |
| `GET` | `/subjects/:id` | opt | Subject detail |
| `GET` | `/subjects/:id/topics` | opt | Topics belonging to a subject |
| `GET` | `/subjects/:id/topics/:topicId/questions` | opt | Paged question list |
| `GET` | `/questions` | opt | Filtered list; `include_answer` is admin-only |
| `GET` | `/questions/:id` | opt | Detail view; answers and explanations are mod/admin only |

</details>

<details>
<summary><b>🎯 Practice Sessions &nbsp;·&nbsp; 9 endpoints</b></summary>

<br/>

| Method | Route | Auth | Description |
|:---:|---|:---:|---|
| `POST` | `/practice-sessions` | 🔒 | Create a session (mode, filters, count, timed flag) |
| `GET` | `/practice-sessions` | 🔒 | Retrieve practice history |
| `POST` | `/practice-sessions/:id/start` | 🔒 | Activate the session and freeze the question pool |
| `POST` | `/practice-sessions/:id/attempts` | 🔒 | Submit an answer for grading |
| `POST` | `/practice-sessions/:id/complete` | 🔒 | Finalize the session and reveal verdicts |
| `GET` | `/practice-sessions/:id` | 🔒 | Current session state |
| `GET` | `/practice-sessions/:id/questions` | 🔒 | Frozen question pool |
| `GET` | `/practice-sessions/:id/attempts` | 🔒 | All attempts recorded in the session |
| `GET` | `/practice-sessions/:id/result` | 🔒 | Final result with per-question breakdown |

</details>

<details>
<summary><b>📊 Analytics & Study Tools &nbsp;·&nbsp; 15 endpoints</b></summary>

<br/>

| Method | Route | Auth | Description |
|:---:|---|:---:|---|
| `GET` | `/mistakes` | 🔒 | Mistake log for targeted revision |
| `GET` | `/performance/overview` | 🔒 | High-level performance statistics |
| `GET` | `/performance/subjects` | 🔒 | Per-subject accuracy breakdown |
| `GET` | `/performance/topics` | 🔒 | Per-topic accuracy breakdown |
| `GET` | `/performance/difficulty` | 🔒 | Accuracy by difficulty band |
| `GET` | `/performance/types` | 🔒 | MCQ / MSQ / NAT split |
| `GET` | `/performance/trend` | 🔒 | Time-series performance trend |
| `GET` | `/dashboard/summary` | 🔒 | Dashboard summary cards |
| `GET` | `/dashboard/subjects` | 🔒 | Dashboard subject panel |
| `GET` | `/dashboard/topics` | 🔒 | Dashboard topic panel |
| `GET` | `/dashboard/weak` | 🔒 | Weakest topics surfaced for review |
| `GET/POST/DELETE` | `/bookmarks` | 🔒 | Bookmark CRUD |
| `GET/POST/PATCH/DELETE` | `/notes` | 🔒 | Note CRUD |
| `GET` | `/gamification/summary` | 🔒 | XP total and current level |

</details>

<details>
<summary><b>🛡️ Admin — Moderator / Admin &nbsp;·&nbsp; 12 endpoints</b></summary>

<br/>

| Method | Route | Role | Description |
|:---:|---|:---:|---|
| `GET/POST/PUT/DELETE` | `/admin/subjects` | admin | Subject CRUD |
| `GET/POST/PUT/DELETE` | `/admin/topics` | admin | Topic CRUD |
| `GET/POST/PUT` | `/admin/questions` | mod/admin | Question CRUD |
| `POST` | `/admin/questions/:id/publish` | mod/admin | Publish — author must differ from publisher |
| `POST` | `/admin/questions/:id/reject` | mod/admin | Reject a draft question |
| `POST` | `/admin/questions/import` | admin | Bulk JSON import |
| `GET/PATCH` | `/admin/users` | admin | User management |
| `GET` | `/admin/audit` | admin | Audit log |

</details>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              🧪 TESTING                                 -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="testing"></a>

<h2 align="center">🧪 Testing</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

PrepForge maintains strict testing discipline. Integration tests run against an **isolated test database** guarded by a fail-fast check that refuses to execute if the test URL matches production.

</div>

```bash
# 🔬 Backend — lint + unit + integration
npm run lint  --workspace backend
npm run test  --workspace backend

# 🎨 Frontend — lint + typecheck + build
npm run lint       --workspace frontend
npm run typecheck  --workspace frontend
npm run build      --workspace frontend

# 🎭 E2E — requires backend on :4000 and a test DB
npm run test:e2e --workspace frontend
```

<h3 align="center">📊 Coverage Snapshot</h3>

<div align="center">

| 🧩 Layer | 📁 Files | 🎯 Scope |
|:---:|:---:|---|
| **Backend Unit** | 10 files | Services with stubbed repos · grading · XP · levels |
| **Backend Integration** | 5 files | Real Express → Prisma → isolated DB |
| **Ingestion** | 1 file | Keyless policy · idempotency · verification · retry |
| **Frontend E2E** | 7 specs | Practice · timed gating · analytics · history · notes |
| **🎯 Total** | **~221 backend cases + 7 E2E specs** | — |

</div>

<div align="center">

> ⚠️ **Test DB Guard** — `helpers/test-db.ts` compares `TEST_DATABASE_URL` against `DATABASE_URL` and **refuses to run if they match**.

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                          🎯 GRADING SEMANTICS                           -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="grading"></a>

<h2 align="center">🎯 Grading Semantics</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

**PrepForge implements real GATE marking rules, enforced server-side from immutable snapshots.**

<br/>

| 🧾 Type | 📏 Rule | 📉 Negative Marking |
|:---:|---|:---:|
| **MCQ** | Exact match against the frozen answer | ✅ Applied |
| **MSQ** | All-or-nothing set equality (OD-03 decided: no partial credit) | ❌ None |
| **NAT** | Absolute **or** relative tolerance window | ❌ None |
| **Unanswered** | Scored `0` — **never negative** | — |

</div>

<h3 align="center">🔒 Timed Mode Verdict Gating</h3>

```mermaid
flowchart LR
    A[👤 User Submits] --> B{timed && in_progress?}
    B -->|✅ Yes| C[🔒 Verdict Hidden<br/>is_correct + marks omitted]
    B -->|❌ No| D[🔓 Verdict Revealed<br/>full grading response]
    C --> E[⏳ Wait for session complete]
    E --> D

    style C fill:#fef3c7,color:#78350f,stroke:#f59e0b,stroke-width:2px
    style D fill:#dcfce7,color:#14532d,stroke:#22c55e,stroke-width:2px
    style B fill:#dbeafe,color:#1e3a8a,stroke:#3b82f6,stroke-width:2px
```

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              🗺️ ROADMAP                                 -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="roadmap"></a>

<h2 align="center">🗺️ Roadmap</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>
</div>

```mermaid
gantt
    title 🎯 PrepForge Development Roadmap
    dateFormat YYYY-MM-DD
    axisFormat %b %d

    section ✅ Completed
    Backend API + layered architecture       :done, 2026-08-17, 2026-09-20
    Prisma schema + 4 migrations             :done, 2026-08-23, 2026-09-24
    Practice lifecycle + grading engine      :done, 2026-09-10, 2026-09-22
    Analytics + gamification                 :done, 2026-09-15, 2026-09-24
    OCR ingestion Gen-2 (canonical dataset)  :done, 2026-09-26, 2026-09-27

    section 🚧 In Progress
    Restore frontend AuthProvider wiring     :active, 2026-09-28, 5d
    Answer-key parsing                       :2026-10-01, 10d
    Canonical → staging → DB bridge          :2026-10-05, 7d

    section 📅 Planned
    Publish real GATE PYQ corpus             :2026-10-15, 14d
    QuestionReport routes + UI               :2026-10-20, 5d
    Bulk CSV export (FR-ADM-06)              :2026-10-25, 5d
    Email transport (reset + verification)   :2026-11-01, 10d
    Structured logging + Redis rate limit    :2026-11-10, 7d
```

<h3 align="center">🎯 Immediate Focus</h3>

- [x] ✅ Layered backend with envelope contract
- [x] ✅ 22-model Prisma schema with migrations
- [x] ✅ Server-authoritative grading engine
- [ ] 🔴 **Restore `AuthProvider`** to re-enable guarded pages
- [x] ✅ **MSQ OD-03 decided** — all-or-nothing, no partial credit, no negative marking for MSQ/NAT
- [ ] 🔴 **Parse answer keys** from `data/raw/CS/answer_keys/*.pdf`
- [ ] 🔴 **Bridge canonical JSON → importer** and publish real PYQs
- [ ] 🟡 **Fix `tsc` build** — ESM/CJS split in ingestion

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            🔒 SECURITY MODEL                            -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<h2 align="center">🔒 Security Model</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

| 🛡️ Control | ⚙️ Implementation |
|---|---|
| 🔑 Password hashing | PBKDF2-SHA512 · 310,000 iterations · per-user salt · `timingSafeEqual` |
| 🎫 Session tokens | 32-byte opaque token · **SHA-256 hashed at rest** · HttpOnly · SameSite=Lax |
| 🚦 Rate limiting | Login 5/min (IP + email) · Reset 3/min · Lockout after 5 fails within 15 min |
| ✅ Input validation | Strict-key Validator rejects unknown fields with 422 and field-level detail |
| 🙈 Answer leakage | `include_answer` admin-only · verdict gated in timed mode |
| 🧊 Content integrity | Author ≠ Publisher · immutable `QuestionVersion` snapshots · audit log |
| 🧼 Error hygiene | Generic 500s with request-id · no stack leakage · no user enumeration |
| 🌐 CORS | Single allowed origin with `Allow-Credentials` and `Vary: Origin` |
| 🧪 Test safety | Fails fast if `TEST_DATABASE_URL === DATABASE_URL` |

<br/>

> 🔐 **No secrets committed** — `.gitignore` covers `.env` and `.env.*`. Only `.env.example` is tracked.

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            🤝 CONTRIBUTING                              -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<h2 align="center">🤝 Contributing</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

**We follow a task-ID-prefixed commit convention to keep history traceable.**

</div>

```bash
# ✨ Feature
git commit -m "T24.4: add question palette keyboard navigation"

# 🐛 Fix
git commit -m "12G-T21: fix timed gating on complete transition"

# 📚 Docs
git commit -m "docs: refresh architecture overview for Gen-2 pipeline"
```

<h3 align="center">🌿 Branch Strategy</h3>

<div align="center">

| 🌱 Branch | 🎯 Purpose |
|:---:|---|
| `main` | Stable, deployable |
| `feature/*` | New features |
| `fix/*` | Bug fixes |
| `ingestion/*` | Pipeline work |

</div>

<h3 align="center">✅ Before Opening a PR</h3>

- [ ] `npm run lint --workspace backend && npm run lint --workspace frontend`
- [ ] `npm run test --workspace backend`
- [ ] `npm run typecheck --workspace frontend`
- [ ] Update `docs/ARCHITECTURE-OVERVIEW.md` if layer contracts change
- [ ] Reference the task ID in the PR title

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                            📚 DOCUMENTATION                             -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<h2 align="center">📚 Documentation</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

| 📄 Document | 📝 Description |
|---|---|
| [`docs/PRD-Phase1.md`](docs/PRD-Phase1.md) | 📋 Product requirements |
| [`docs/UX-IA-Phase2.md`](docs/UX-IA-Phase2.md) | 🎨 UX and information architecture |
| [`docs/DB-Model-Phase3.md`](docs/DB-Model-Phase3.md) | 🗄️ Data model design |
| [`docs/API-Backend-Phase4.md`](docs/API-Backend-Phase4.md) | 🔌 API contract specification |
| [`docs/Frontend-UX-Phase5.md`](docs/Frontend-UX-Phase5.md) | 🖥️ Frontend design system |
| [`docs/ARCHITECTURE-OVERVIEW.md`](docs/ARCHITECTURE-OVERVIEW.md) | 🏗️ Reverse-engineered architecture |
| [`AGENTS.md`](AGENTS.md) | 🤖 AI agent governance rules |

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                           📊 PROJECT STATUS                             -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="project-status"></a>

<h2 align="center">📊 Project Status</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

> **Last audited:** 2026-09-27 · **HEAD:** `da26a28` (main, clean tree)

<br/>

| 🧩 Component | 🚦 Status |
|---|:---:|
| Backend API — 9 routers, 22 models | 🟢 **Production-grade** |
| Grading engine with frozen snapshots | 🟢 **Complete** |
| Analytics and gamification | 🟢 **Complete** |
| Admin review workflow | 🟢 **Complete** |
| **Frontend auth provider** | 🔴 **Regressed** — needs restore |
| PYQ ingestion — Gen-2 canonical | 🟡 **845 / ~1560 questions**, no answers yet |
| Answer-key parsing | 🔴 **Not implemented** |
| Canonical → DB bridge | 🔴 **Not implemented** |
| Frontend unit tests | 🔴 **Not implemented** |

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              📈 LIVE STATS                              -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<h2 align="center">📈 Live Repository Stats</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

<br/>

<img src="https://github-readme-stats.vercel.app/api?username=shubham17290&show_icons=true&theme=tokyonight&hide_border=true&include_all_commits=true&count_private=true&bg_color=0d1117&title_color=8b5cf6&icon_color=ec4899&text_color=c9d1d9" height="180" alt="GitHub Stats"/>
<img src="https://github-readme-stats.vercel.app/api/top-langs/?username=shubham17290&layout=compact&theme=tokyonight&hide_border=true&bg_color=0d1117&title_color=8b5cf6&text_color=c9d1d9&langs_count=8" height="180" alt="Top Languages"/>

<br/><br/>

<img src="https://github-readme-streak-stats.herokuapp.com/?user=shubham17290&theme=tokyonight&hide_border=true&background=0d1117&stroke=8b5cf6&ring=ec4899&fire=fbbf24&currStreakLabel=8b5cf6" alt="GitHub Streak" />

<br/><br/>

<img src="https://github-readme-activity-graph.vercel.app/graph?username=shubham17290&bg_color=0d1117&color=8b5cf6&line=ec4899&point=fbbf24&area=true&hide_border=true&custom_title=PrepForge%20Contribution%20Graph" width="100%" alt="Activity Graph"/>

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              📄 LICENSE                                 -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<a id="license"></a>

<h2 align="center">📄 License</h2>

<div align="center">
<img src="https://user-images.githubusercontent.com/74038190/212284100-561aa473-3905-4a80-b561-0d28506553ee.gif" width="800" height="3px" alt="divider"/>

Distributed under the **MIT License** — see [`LICENSE`](LICENSE) for details.

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                        🐍 CONTRIBUTION SNAKE                            -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<h2 align="center">🐍 Watch the Snake Eat My Contributions</h2>

<div align="center">

<img src="https://raw.githubusercontent.com/platane/snk/output/github-contribution-grid-snake-dark.svg" width="100%" alt="Snake animation"/>

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                              🌊 FOOTER                                  -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:ec4899,50:8b5cf6,100:6366f1&height=180&section=footer&text=PrepForge&fontSize=70&fontColor=ffffff&fontAlignY=75&animation=fadeIn&desc=Built%20with%20%E2%9D%A4%EF%B8%8F%20for%20GATE%20CS%20aspirants&descAlignY=90&descSize=18" width="100%" alt="Footer Wave"/>

<br/>

### ⭐ If PrepForge helped your prep, drop a star — it helps others find it.

<a href="#prepforge">
  <img src="https://img.shields.io/badge/⬆️_Back_to_Top-8b5cf6?style=for-the-badge&logo=github&logoColor=white" alt="Back to Top"/>
</a>

<br/><br/>

<a href="https://github.com/shubham17290/prepforge">
  <img src="https://readme-typing-svg.herokuapp.com?font=Fira+Code&size=16&duration=3000&pause=1000&color=8B5CF6&center=true&vCenter=true&width=600&lines=Made+with+%F0%9F%92%9C+by+the+PrepForge+team;%E2%AD%90+Star+us+if+you+like+the+project!;%F0%9F%9A%80+PRs+welcome+%E2%80%94+let's+build+together!" alt="Footer Typing"/>
</a>

<br/>

<img src="https://user-images.githubusercontent.com/74038190/212284115-f47cd8ff-2ffb-4b04-b5bf-4d1c14c0247f.gif" width="100%" height="4px" alt="footer-divider"/>

<sub>© 2026 PrepForge · Crafted with TypeScript, caffeine, and a lot of GATE PYQs ☕</sub>

<br/><br/>

<img src="https://forthebadge.com/images/badges/built-with-love.svg" height="28" alt="Built with love"/>
<img src="https://forthebadge.com/images/badges/powered-by-coffee.svg" height="28" alt="Powered by coffee"/>
<img src="https://forthebadge.com/images/badges/made-with-typescript.svg" height="28" alt="Made with TypeScript"/>

</div>

---

<!-- ════════════════════════════════════════════════════════════════════════ -->
<!--                       📝 NOTES FOR MAINTAINERS                          -->
<!-- ════════════════════════════════════════════════════════════════════════ -->

<details>
<summary><b>📝 Notes for maintainers — click to expand</b></summary>

<br/>

This README reflects the project's intended production state. The audit report dated 2026-09-27 identifies several open items that must be closed before the README's claims are fully backed by runtime behavior:

1. **Auth provider regression** — `features/auth/auth-provider.tsx` contains no-op stubs; restore the `authService.login/register/logout/me` wiring.
2. **MSQ grading contract** — ✅ CLOSED 2026-11-25 (Backlog Item 1): decided all-or-nothing, no partial credit, no negative marking for MSQ/NAT; enforced in the grading service and in publish/import validation, with UI copy and tests aligned.
3. **Backend build** — the ESM/CJS module split in `src/ingestion/` currently fails `tsc`; split `tsconfig` or isolate ingestion.
4. **Stale docs** — refresh `docs/ARCHITECTURE-OVERVIEW.md` for the Gen-2 OCR pipeline and React 19.
5. **Repo hygiene** — remove tracked scratch files, duplicate trees (`apps/apps/`, `apps/frontend/apps/`), and reconcile the `valley-session` worktree.

**🎨 Optional enhancements once the repository is live:**

- Enable the **snake animation** by adding the [Platane/snk](https://github.com/Platane/snk) GitHub Action to `.github/workflows/`
- Add a **demo GIF** of the practice flow and replace the hero divider with it
- Add **screenshots** under `docs/assets/` and embed a carousel section
- Add **DeepSource / Codecov / SonarCloud** badges to the primary row

Remove this `<details>` block once all items are closed and CI gates pass green.

</details>

<!-- ═══════════════════════════════════════════════════════════════════════ -->
<!--                          END OF README                                  -->
<!-- ═══════════════════════════════════════════════════════════════════════ -->
