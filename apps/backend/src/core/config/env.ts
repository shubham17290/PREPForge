// PHASE 8 — Typed configuration (Phase 4 §13 core/config)
// Values are defaults; secrets never live here (read from process.env only).
import "./load-env";

function positiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

/**
 * Express "trust proxy" setting. Behind a platform load balancer (Render,
 * Railway, Fly, a reverse proxy…) req.ip is the proxy's address unless the
 * hop is trusted, which collapses every per-IP rate-limit bucket into one.
 * TRUST_PROXY accepts a hop count ("1"), "true"/"false", or a comma list of
 * addresses/subnets. Default: 1 hop in production, none otherwise.
 */
function trustProxySetting(raw: string | undefined, isProd: boolean): boolean | number | string {
  const value = raw?.trim();
  if (value === undefined || value === "") return isProd ? 1 : false;
  if (value === "true") return true;
  if (value === "false") return false;
  const hops = Number(value);
  if (Number.isInteger(hops) && hops >= 0) return hops;
  return value;
}

type SameSite = "lax" | "strict" | "none";

function sameSiteSetting(raw: string | undefined): SameSite {
  const value = raw?.trim().toLowerCase();
  return value === "strict" || value === "none" ? value : "lax";
}

const isProd = process.env.NODE_ENV === "production";
const cookieSameSite = sameSiteSetting(process.env.COOKIE_SAMESITE ?? process.env.COOKIE_SAME_SITE);

export const config = {
  env: process.env.NODE_ENV ?? "development",
  isProd,
  port: positiveInt(process.env.PORT, 4000),
  apiPrefix: "/api/v1",
  trustProxy: trustProxySetting(process.env.TRUST_PROXY, isProd),

  corsOrigin: (() => {
    const origin = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
    try {
      return new URL(origin).origin;
    } catch {
      return "http://localhost:3000";
    }
  })(),

  /**
   * Extra browser origins allowed for credentialed CORS and state-changing
   * requests (e.g. Vercel preview URLs). Comma-separated EXTRA_ALLOWED_ORIGINS.
   * FRONTEND_ORIGIN stays the single origin used to build emailed links.
   */
  extraAllowedOrigins: [
    ...(process.env.EXTRA_ALLOWED_ORIGINS ?? "").split(","),
    ...(process.env.ALLOWED_ORIGINS ?? "").split(","),
  ]
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .flatMap((entry) => {
      try {
        return [new URL(entry).origin];
      } catch {
        return [];
      }
    }),

  session: {
    cookieName: "gate_pyq_session",
    ttlMs: positiveInt(process.env.SESSION_TTL_HOURS, 24 * 30) * 60 * 60 * 1000,
    // "lax" (default) works when the browser reaches the API same-site — e.g.
    // through the Next.js /api proxy (API_PROXY_TARGET). Set COOKIE_SAMESITE=none
    // only for a cross-site API origin; that forces Secure cookies.
    sameSite: cookieSameSite,
    secure: isProd || cookieSameSite === "none",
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
    registerPerMinute: positiveInt(process.env.RATE_LIMIT_REGISTER_PER_MIN, 10),
    globalPerMinute: positiveInt(process.env.RATE_LIMIT_GLOBAL_PER_MIN, 300),
    resetConfirmPerMinute: positiveInt(process.env.RATE_LIMIT_RESET_CONFIRM_PER_MIN, 3),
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

export const SESSION_STATUSES = ["in_progress", "submitted", "completed", "abandoned"] as const;
