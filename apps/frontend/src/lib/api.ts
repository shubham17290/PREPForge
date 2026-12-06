// PHASE 5 §1.4 — single API client that unwraps the Phase 4 envelope.
//
// Design notes:
// - Every request has a 30s timeout (overridable, disable with `timeoutMs: 0`).
// - Caller-supplied `AbortSignal` is combined with the internal timeout signal.
// - Network, timeout, and abort failures each get a distinct `ApiError.code`
//   so the UI can respond appropriately.
// - Non-JSON responses surface as `INVALID_RESPONSE` (helpful for debugging
//   proxy / CDN error pages that don't return our envelope).

import type { ApiEnvelope } from "@/types/api";
import { env } from "@/lib/env";

// -----------------------------------------------------------------------------
// Config
// -----------------------------------------------------------------------------

// Single authoritative source for the API base URL (validated by env.ts).
// Defaults to same-origin `/api/v1` (proxied by Next.js rewrites to
// BACKEND_INTERNAL_URL), so browser code never hardcodes localhost and
// session cookies stay first-party. Split-origin deployments may set an
// absolute https:// API base via NEXT_PUBLIC_API_BASE_URL.
const BASE_URL = env.apiBaseUrl;

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_ACCEPT = "application/json";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiErrorDetail {
  readonly field: string;
  readonly code: string;
  readonly message?: string;
}

export interface RequestOptions {
  /** Caller's cancel signal. Combined with the internal timeout signal. */
  readonly signal?: AbortSignal;
  /** Override the default 30s timeout. `0` disables the timeout. */
  readonly timeoutMs?: number;
  /** Extra headers merged onto the defaults. */
  readonly headers?: HeadersInit;
}

// -----------------------------------------------------------------------------
// Error
// -----------------------------------------------------------------------------

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ReadonlyArray<ApiErrorDetail>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: ReadonlyArray<ApiErrorDetail> = [],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    // Frozen copy — prevents external mutation of the shared array.
    this.details = Object.freeze([...details]);

    // Defensive: keeps `instanceof ApiError` working on older compile targets.
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  /** Field errors keyed by field for inline form display. */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const detail of this.details) {
      if (!out[detail.field]) {
        out[detail.field] = detail.message ?? detail.code;
      }
    }
    return out;
  }
}

// -----------------------------------------------------------------------------
// Internal helpers
// -----------------------------------------------------------------------------

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name: unknown }).name === "AbortError";
}

/**
 * Combines the caller's signal (if any) with an internal timeout controller.
 * Returns the combined signal plus a cleanup function.
 */
function combineSignals(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();

  // Forward caller aborts into our controller.
  const onCallerAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  let timerId: ReturnType<typeof setTimeout> | null = null;
  if (timeoutMs > 0) {
    timerId = setTimeout(() => {
      controller.abort(new DOMException("Request timed out", "TimeoutError"));
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      if (timerId !== null) clearTimeout(timerId);
      if (signal) signal.removeEventListener("abort", onCallerAbort);
    },
  };
}

// -----------------------------------------------------------------------------
// Request
// -----------------------------------------------------------------------------

async function request<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  options: RequestOptions,
): Promise<T> {
  const { signal, timeoutMs = DEFAULT_TIMEOUT_MS, headers } = options;
  const { signal: combinedSignal, cleanup } = combineSignals(signal, timeoutMs);

  // When NEXT_PUBLIC_API_BASE_URL is unset, requests go to the same origin
  // and Next.js rewrites `/api/*` to BACKEND_INTERNAL_URL (default :4000).
  // This keeps session cookies first-party (SameSite=Lax) and works out of
  // the box in local dev, preview sandboxes, and E2E runs.

  const hasBody = body !== undefined;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: "include", // cookie-session auth (API-01)
      headers: {
        Accept: DEFAULT_ACCEPT,
        ...(hasBody ? { "Content-Type": "application/json" } : null),
        ...headers,
      },
      body: hasBody ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: combinedSignal,
    });
  } catch (error) {
    // AbortController.abort(reason) rejects fetch with that exact reason
    // (TimeoutError for our timer), so check the signal rather than only
    // DOMException.name === "AbortError".
    if (combinedSignal.aborted || isAbortError(error)) {
      const reason = combinedSignal.reason;
      const isTimeout =
        (reason instanceof DOMException && reason.name === "TimeoutError") ||
        (typeof reason === "object" && reason !== null && (reason as { name?: unknown }).name === "TimeoutError");
      throw new ApiError(
        0,
        isTimeout ? "TIMEOUT" : "ABORTED",
        isTimeout
          ? "The request took too long. Please try again."
          : "Request was cancelled.",
      );
    }
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Cannot reach the server. Check your connection and try again.",
    );
  } finally {
    cleanup();
  }

  // 204 No Content — nothing to unwrap. Caller should type as `void`.
  if (response.status === 204) {
    return undefined as T;
  }

  // Parse the envelope. Non-JSON responses (proxy 502s, HTML error pages)
  // are surfaced as `INVALID_RESPONSE` below.
  let payload: ApiEnvelope<T> | null = null;
  let parseFailed = false;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parseFailed = true;
  }

  if (!response.ok || !payload?.success) {
    // A 401 on an already-authenticated endpoint means the session cookie
    // expired or was revoked; let AuthProvider transition guards smoothly.
    if (
      response.status === 401 &&
      path !== "/auth/login" &&
      path !== "/auth/me" &&
      path !== "/auth/reset-password/confirm"
    ) {
      notifyUnauthorized();
    }
    const error = payload?.error;
    const fallbackCode = parseFailed
      ? "INVALID_RESPONSE"
      : `HTTP_${response.status}`;
    throw new ApiError(
      response.status,
      error?.code ?? fallbackCode,
      error?.message ?? "Something went wrong. Please try again.",
      error?.details ?? [],
    );
  }

  return payload.data as T;
}

// -----------------------------------------------------------------------------
// Session-expiry events
// -----------------------------------------------------------------------------

const unauthorizedListeners = new Set<() => void>();

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) listener();
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------

/**
 * Thin fetch wrapper that unwraps the `{ success, data, error }` envelope.
 *
 * All methods accept an optional `RequestOptions` argument for cancellation,
 * timeouts, and extra headers.
 *
 * @example
 * const me = await api.get<CurrentUser>("/auth/me");
 * const created = await api.post<Question>("/questions", body);
 * const ctrl = new AbortController();
 * await api.get("/long", { signal: ctrl.signal });
 */
export const api = {
  get: <T>(path: string, options: RequestOptions = {}) =>
    request<T>("GET", path, undefined, options),

  post: <T>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>("POST", path, body, options),

  put: <T>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>("PUT", path, body, options),

  patch: <T>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>("PATCH", path, body, options),

  del: <T>(path: string, options: RequestOptions = {}) =>
    request<T>("DELETE", path, undefined, options),
} as const;

// -----------------------------------------------------------------------------
// Query string builder
// -----------------------------------------------------------------------------

type QueryValue = string | number | boolean | undefined | null;
type QueryParams = Record<string, QueryValue | readonly QueryValue[]>;

/**
 * Builds a URL query string from a params object.
 * Skips `undefined`, `null`, and empty strings. Supports arrays (repeated keys).
 *
 * @example
 * qs({ page: 1, tags: ["a", "b"], q: "" })  // => "?page=1&tags=a&tags=b"
 */
export function qs(params: QueryParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;

    if (Array.isArray(value)) {
      for (const item of value as readonly QueryValue[]) {
        if (item === undefined || item === null || item === "") continue;
        search.append(key, String(item));
      }
    } else {
      search.set(key, String(value as QueryValue));
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}
