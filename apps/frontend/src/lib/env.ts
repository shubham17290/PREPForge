// Environment variable validation + typed access.
//
// Design notes:
// - Validated ONCE at module load. If a required var is missing or invalid,
//   the app throws immediately with a clear message — not a silent `undefined`
//   deep inside a fetch call.
// - `NEXT_PUBLIC_API_BASE_URL` defaults to the same-origin `/api/v1` path,
//   served by Next.js `rewrites()` → `BACKEND_INTERNAL_URL`. Accepts either a
//   root-relative same-origin path (`/`, `/api/v1`) or an absolute http(s) URL
//   for split-origin deployments. Build-time prerender never requires env vars.
// - Only `NEXT_PUBLIC_*` vars are inlined into the client bundle by Next.js.
//   Server-only vars are guarded with an explicit `typeof window` check.
// - No external deps (zod, envalid) — keeps the bundle lean.

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function required(key: string, value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw new Error(
      `[env] Missing required environment variable: "${key}". ` +
        `Add it to .env.local (or your deployment environment).`,
    );
  }
  return value;
}

function optional(key: string, value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  return value;
}

function url(key: string, value: string | undefined): string {
  const raw = required(key, value);
  try {
    // Validate shape without forcing a trailing slash.
    new URL(raw);
    return raw;
  } catch {
    throw new Error(
      `[env] Environment variable "${key}" must be a valid URL. Got: "${raw}"`,
    );
  }
}

function optionalUrl(
  key: string,
  value: string | undefined,
): string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  return url(key, value);
}

const DEFAULT_API_BASE = "/api/v1";

/** Accepts absolute http(s) URLs or root-relative same-origin paths (`/`, `/api/v1`). */
function resolveApiBase(rawValue: string | undefined): { base: string; sameOrigin: boolean } {
  const raw = optional("NEXT_PUBLIC_API_BASE_URL", rawValue);
  if (raw === undefined) return { base: DEFAULT_API_BASE, sameOrigin: true };
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    const normalized = trimmed.replace(/\/+$/, "");
    return {
      base: normalized === "" ? DEFAULT_API_BASE : normalized,
      sameOrigin: true,
    };
  }
  const parsed = new URL(url("NEXT_PUBLIC_API_BASE_URL", trimmed));
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `[env] Environment variable "NEXT_PUBLIC_API_BASE_URL" must use http(s) or a root-relative path. Got: "${trimmed}"`,
    );
  }
  return { base: trimmed.replace(/\/+$/, ""), sameOrigin: false };
}

const resolvedApiBase = resolveApiBase(process.env.NEXT_PUBLIC_API_BASE_URL);

// -----------------------------------------------------------------------------
// Public env — safe to read on client and server
// -----------------------------------------------------------------------------

/**
 * Public (client-safe) environment variables. Only `NEXT_PUBLIC_*` values
 * are guaranteed to be inlined by Next.js — everything else would be
 * `undefined` on the client.
 */
export const env = {
  /** Node environment. Injected by Next.js. */
  nodeEnv: (process.env.NODE_ENV ?? "development") as
    "development" | "production" | "test",

  /** True in production builds. */
  isProduction: process.env.NODE_ENV === "production",

  /** True in local dev. */
  isDevelopment: process.env.NODE_ENV === "development",

  /**
   * Base URL or root-relative path of the backend API (no trailing slash).
   * Defaults to `/api/v1` (same-origin Next.js rewrite proxy).
   */
  apiBaseUrl: resolvedApiBase.base,

  /** True when requests use the same-origin Next.js `/api` rewrite proxy. */
  useSameOriginProxy: resolvedApiBase.sameOrigin,

  /** Public base URL of the app itself (used for share links, OG tags). */
  appBaseUrl: optionalUrl(
    "NEXT_PUBLIC_APP_URL",
    process.env.NEXT_PUBLIC_APP_URL,
  ),

  /**
   * Show the shared seed-account credentials on the login page. Off unless
   * NEXT_PUBLIC_SHOW_DEMO_LOGIN=true — a public demo account can be locked
   * out (or abused) by anyone, so production builds must opt in explicitly.
   */
  showDemoLogin: process.env.NEXT_PUBLIC_SHOW_DEMO_LOGIN === "true",

  /** PostHog / analytics key (optional — analytics disabled if unset). */
  analyticsKey: optional(
    "NEXT_PUBLIC_ANALYTICS_KEY",
    process.env.NEXT_PUBLIC_ANALYTICS_KEY,
  ),
} as const;

export type Env = typeof env;
