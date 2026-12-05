"use client";

// Per-request hook state: loading / fetching / error / retry (Phase 5 §15).
//
// Design notes:
// - State is a discriminated union — impossible combinations (loading + error)
//   can't be represented.
// - `AbortController` cancels in-flight requests on deps change / unmount.
// - Previous data is kept during refetch to avoid UI flicker (SWR pattern).
// - The fetcher receives an `AbortSignal` — pass it to `fetch`/axios for real
//   cancellation. Callers that ignore it still work (it's optional).

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type ApiStatus = "loading" | "success" | "error";

type ApiState<T> =
  | { readonly status: "loading"; readonly data: T | null }
  | { readonly status: "success"; readonly data: T }
  | { readonly status: "error"; readonly data: T | null; readonly error: ApiError };

export interface UseApiResult<T> {
  /** Latest data, or `null` before the first successful load. Stale data is
   *  preserved during refetch and on error. */
  readonly data: T | null;
  /** True while a request is in flight (initial load OR background refetch). */
  readonly loading: boolean;
  /** True only during the very first load — for skeleton UIs. */
  readonly initialLoading: boolean;
  /** True during background refetches — for subtle inline indicators. */
  readonly fetching: boolean;
  /** Current error, or `null`. */
  readonly error: ApiError | null;
  /** Discriminator for exhaustive UI branching. */
  readonly status: ApiStatus;
  /** Re-run the request. Stable identity. */
  readonly retry: () => void;
}

export type ApiFetcher<T> = (signal: AbortSignal) => Promise<T>;

// -----------------------------------------------------------------------------
// Error normalization
// -----------------------------------------------------------------------------

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof Error) {
    return new ApiError(500, "UNKNOWN", err.message || "Unexpected error.");
  }
  return new ApiError(500, "UNKNOWN", "Unexpected error.");
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === "AbortError"
    : typeof err === "object" &&
        err !== null &&
        "name" in err &&
        (err as { name: unknown }).name === "AbortError";
}

// -----------------------------------------------------------------------------
// Hook
// -----------------------------------------------------------------------------

/**
 * Minimal data-fetching hook with loading / error / retry and abort support.
 *
 * @param fetcher Async function `(signal) => Promise<T>`. Wrap in `useCallback`
 *                or rely on `deps` to trigger refetches. The signal can be
 *                ignored — it's an opt-in network cancellation channel.
 * @param deps    Dependency list; changing any entry re-runs the request.
 *
 * @returns `{ data, loading, initialLoading, fetching, error, status, retry }`.
 *
 * @example
 * const { data, loading, error, retry } = useApi(
 *   (signal) => fetch(`/api/questions/${id}`, { signal }).then(r => r.json()),
 *   [id],
 * );
 *
 * @example
 * // Fetcher that ignores the signal still works:
 * const { data } = useApi(() => api.getMe(), []);
 */
export interface UseApiOptions {
  /** When false, the request is paused until enabled becomes true. */
  readonly enabled?: boolean;
}

export function useApi<T>(
  fetcher: ApiFetcher<T>,
  deps: readonly unknown[] = [],
  options: UseApiOptions = {},
): UseApiResult<T> {
  const enabled = options.enabled ?? true;
  const [state, setState] = useState<ApiState<T>>({
    status: enabled ? "loading" : "success",
    data: null as T,
  });
  const [hasLoaded, setHasLoaded] = useState(false);
  const [tick, setTick] = useState(0);

  // Keep the latest fetcher without restarting the request on every render.
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const controller = new AbortController();

    // Defer out of the effect body so React 19's `set-state-in-effect` rule
    // isn't tripped — the timeout is an async boundary.
    const timer = window.setTimeout(() => {
      if (cancelled) return;

      // Preserve previous data during refetch (no flicker).
      setState((prev) => ({ status: "loading", data: prev.data }));

      fetcherRef
        .current(controller.signal)
        .then((data) => {
          if (cancelled) return;
          setHasLoaded(true);
          setState({ status: "success", data });
        })
        .catch((err: unknown) => {
          if (cancelled || isAbortError(err)) return;
          setState((prev) => ({
            status: "error",
            error: toApiError(err),
            data: prev.data,
          }));
        });
    }, 0);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
    // `deps` is caller-supplied; `tick` forces a re-run on retry().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled]);

  const retry = useCallback(() => setTick((value) => value + 1), []);

  const loading = enabled && state.status === "loading";

  return {
    data: state.data,
    loading,
    initialLoading: enabled && !hasLoaded && state.status !== "error",
    fetching: loading && hasLoaded,
    error: state.status === "error" ? state.error : null,
    status: state.status,
    retry,
  };
}
