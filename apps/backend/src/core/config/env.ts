import "dotenv/config";
// PHASE 8 — Typed configuration (Phase 4 §13 core/config)
// Values are defaults; secrets never live here (read from process.env only).

function positiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export const config = {
  env: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  port: positiveInt(process.env.PORT, 4000),
  apiPrefix: "/api/v1",

  trustProxy: (() => {
    const raw = process.env.TRUST_PROXY;
    if (raw === undefined || raw.trim() === "") return process.env.NODE_ENV === "production" ? 1 : false;
    if (raw === "true") return 1;
    if (raw === "false") return false;
    const asNum = Number(raw);
    return Number.isInteger(asNum) && asNum >= 0 ? asNum : raw;
  })() as boolean | number | string,

  extraOrigins: (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),

  corsOrigin: (() => {
    const origin = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
    try {
      return new URL(origin).origin;
    } catch {
      return "http://localhost:3000";
    }
  })(),

  session: {
    cookieName: "gate_pyq_session",
    // Same-origin deployments (Next `/api` rewrite) use "lax"; split-origin
    // production frontends set COOKIE_SAME_SITE=none (requires HTTPS/secure).
    sameSite: (() => {
      const raw = (process.env.COOKIE_SAME_SITE ?? "").toLowerCase();
      if (raw === "none" || raw === "strict" || raw === "lax") return raw;
      return "lax";
    })() as "lax" | "strict" | "none",
    ttlMs: positiveInt(process.env.SESSION_TTL_HOURS, 24 * 30) * 60 * 60 * 1000,
  },

  // Password reset (Backlog Item 3, C1). The reset link is built from
  // corsOrigin (FRONTEND_ORIGIN) — no separate APP_URL variable.
  passwordReset: {
    ttlMs: positiveInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES, 60) * 60 * 1000,
  },

  // Outbound mail (Backlog Item 3, C1). Provider-agnostic SMTP: any host
  // works (Gmail app password, Resend SMTP, SendGrid, local relay, …).
  // Unconfigured (no SMTP_HOST) means no mail is sent — see mailer.ts.
  // Secrets never live here (read from process.env only).
  smtp: {
    host: process.env.SMTP_HOST,
    port: positiveInt(process.env.SMTP_PORT, 587),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
  },

  rateLimit: {
    loginPerMinute: positiveInt(process.env.RATE_LIMIT_LOGIN_PER_MIN, 5),
    registerPerMinute: positiveInt(process.env.RATE_LIMIT_REGISTER_PER_MIN, 5),
    globalPerMinute: positiveInt(process.env.RATE_LIMIT_GLOBAL_PER_MIN, 120),
    windowMs: 60 * 1000,
  },

  lockout: {
    maxFails: positiveInt(process.env.AUTH_LOCKOUT_MAX_FAILS, 5),
    windowMs: positiveInt(process.env.AUTH_LOCKOUT_WINDOW_MIN, 15) * 60 * 1000,
  },

  pagination: {
    defaultPage: 1,
    defaultPageSize: positiveInt(process.env.PAGE_SIZE_DEFAULT, 20),
    maxPageSize: positiveInt(process.env.PAGE_SIZE_MAX, 100),
  },

  practice: {
    minQuestions: 1,
    maxQuestions: 50,
    defaultQuestions: positiveInt(process.env.PRACTICE_DEFAULT_COUNT, 20),
    abandonWindowMs: positiveInt(process.env.PRACTICE_ABANDON_HOURS, 24) * 60 * 60 * 1000,
    timedSecondsPerQuestion: positiveInt(process.env.PRACTICE_TIMED_SECONDS_PER_QUESTION, 120),
  },

  analytics: {
    weakAccuracyBelow: 0.45, // OD-05 default
    weakMinAttempts: 5, // OD-05 default
    weakDefaultLimit: 5,
    weakMaxLimit: 20,
  },

  password: {
    iterations: positiveInt(process.env.PBKDF2_ITERATIONS, 310_000),
    keyLength: 64,
    digest: "sha512" as const,
  },

  audit: {
    enabled: process.env.AUDIT_DISABLED !== "true",
  },
} as const;

export const ROLE_CODES = ["student", "moderator", "admin"] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const QUESTION_TYPE_CODES = ["mcq", "msq", "nat"] as const;
export type QuestionTypeCode = (typeof QUESTION_TYPE_CODES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const QUESTION_STATUSES = [
  "draft",
  "in_review",
  "published",
  "rejected",
  "archived",
] as const;

export const PRACTICE_MODE_CODES = [
  "subject",
  "topic",
  "year",
  "difficulty",
  "mistake",
  "custom",
] as const;

export const SESSION_STATUSES = [
  "in_progress",
  "submitted",
  "completed",
  "abandoned",
] as const;
