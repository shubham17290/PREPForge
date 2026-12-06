// Server-side session bootstrap for the root layout.
//
// Resolves `/auth/me` before HTML is streamed when a session cookie exists so
// the client never waits on `hydrate → /auth/me → page queries`. When no
// session cookie is present we skip the guaranteed-401 round trip entirely.
// If the backend is briefly unreachable during SSR, we return "unknown" and
// let the client perform its normal `/auth/me` lookup rather than logging a
// valid user out.

import { cookies } from "next/headers";
import { env } from "@/lib/env";
import type { CurrentUser } from "@/types/api";

export type ServerAuthBootstrap =
  | { readonly kind: "authenticated"; readonly user: CurrentUser }
  | { readonly kind: "unauthenticated"; readonly user: null }
  | { readonly kind: "unknown"; readonly user: null };

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || "gate_pyq_session";
const SSR_AUTH_TIMEOUT_MS = 2_500;

function resolveServerApiBase(): string {
  if (!env.useSameOriginProxy) return env.apiBaseUrl;
  // Mirrors next.config.mjs (Next rewrites do not apply to server-side fetch).
  const target = (
    process.env.API_PROXY_TARGET ||
    process.env.BACKEND_INTERNAL_URL ||
    process.env.API_INTERNAL_URL ||
    "http://127.0.0.1:4000"
  )
    .trim()
    .replace(/\/+$/, "");
  const basePath = env.apiBaseUrl.startsWith("/") ? env.apiBaseUrl : `/${env.apiBaseUrl}`;
  return `${target}${basePath}`;
}

export async function resolveServerAuth(): Promise<ServerAuthBootstrap> {
  try {
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!sessionToken) return { kind: "unauthenticated", user: null };

    const response = await fetch(`${resolveServerApiBase()}/auth/me`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        // Forward only the session cookie — never unrelated cookies.
        Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(SSR_AUTH_TIMEOUT_MS),
    });

    if (response.status === 401 || response.status === 403) {
      return { kind: "unauthenticated", user: null };
    }
    if (!response.ok) return { kind: "unknown", user: null };

    const body = (await response.json()) as { success?: boolean; data?: CurrentUser };
    if (!body?.success || !body.data?.id) return { kind: "unknown", user: null };
    return { kind: "authenticated", user: body.data };
  } catch {
    return { kind: "unknown", user: null };
  }
}
