// Environment variable validation + typed access.
//
// Design notes:
// - Validated ONCE at module load. If a required var is missing or invalid,
//   the app throws immediately with a clear message — not a silent `undefined`
//   deep inside a fetch call.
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

  /** Base URL of the backend API (without trailing slash). */
  apiBaseUrl: url(
    "NEXT_PUBLIC_API_BASE_URL",
    process.env.NEXT_PUBLIC_API_BASE_URL,
  ).replace(/\/+$/, ""),

  /** Public base URL of the app itself (used for share links, OG tags). */
  appBaseUrl: optionalUrl(
    "NEXT_PUBLIC_APP_URL",
    process.env.NEXT_PUBLIC_APP_URL,
  ),

  /** PostHog / analytics key (optional — analytics disabled if unset). */
  analyticsKey: optional(
    "NEXT_PUBLIC_ANALYTICS_KEY",
    process.env.NEXT_PUBLIC_ANALYTICS_KEY,
  ),
} as const;

export type Env = typeof env;
