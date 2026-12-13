"use client";

// Per-request hook state: loading / fetching / error / retry with optional SWR caching.
//
// - Discriminated-union state (impossible combinations can't be represented).
// - Optional `key`: instant render from the client query cache, deduped
//   in-flight requests across components, background revalidation when stale,
//   and immediate quiet refresh when `invalidateQueries(prefix)` fires.
// - Without `key`: uncached request cancelled via `AbortController` on unmount.

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { peekQuery, runQuery, subscribeQueryEvents } from "@/lib/query-cache";

export type ApiStatus = "loading" | "success" | "error";

type ApiState<T> =
  | { readonly status: "loading"; readonly data: T | null }
  | { readonly status: "success"; readonly data: T }
  | { readonly status: "error"; readonly data: T | null; readonly error: ApiError };

export interface UseApiResult<T> {
  readonly data: T | null;
  readonly loading: boolean;
  readonly initialLoading: boolean;
  readonly fetching: boolean;
  readonly error: ApiError | null;
  readonly status: ApiStatus;
  readonly retry: () => void;
}

export type ApiFetcher<T> = (signal: AbortSignal) => Promise<T>;

export interface UseApiOptions {
  /** When false, the request is paused until enabled becomes true. */
  readonly enabled?: boolean;
  /** Stable cache key (include all params). Enables SWR caching + dedupe. */
  readonly key?: string;
  /** Alias for `key` used by `cacheKey` call sites. */
  readonly cacheKey?: string;
  /** Freshness window in ms before a cached value revalidates. Default 20s. */
  readonly staleTime?: number;
  /** Alias for `staleTime` used by `staleMs` call sites. */
  readonly staleMs?: number;
}

const DEFAULT_STALE_TIME = 20_000;

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof Error) {
    return new ApiError(500, "UNKNOWN", err.message || "Unexpected error.");
  }
  return new ApiError(500, "UNKNOWN", "Unexpected error.");
}

/**
 * Transient failures worth one silent retry: timeouts, network loss, and 5xx.
 * Never retried: 4xx (deterministic), ABORTED (caller cancelled), and
 * INVALID_RESPONSE (the proxy/CDN served a non-envelope page — retrying won't
 * change the payload).
 */
export function isTransientRequest(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.code === "TIMEOUT" || err.code === "NETWORK_ERROR") return true;
  return err.status >= 500;
}

export function isCancelledRequest(err: unknown): boolean {
  if (err instanceof ApiError) return err.code === "ABORTED";
  if (err instanceof DOMException) return err.name === "AbortError";
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name: unknown }).name === "AbortError"
  );
}

function stateForKey<T>(
  key: string | undefined,
  staleTime: number,
  enabled: boolean,
): {
  state: ApiState<T>;
  hasLoaded: boolean;
} {
  const cached = enabled ? peekQuery<T>(key, staleTime) : null;
  if (cached) return { state: { status: "success", data: cached.data }, hasLoaded: true };
  return {
    state: { status: enabled ? "loading" : "success", data: null as T },
    hasLoaded: false,
  };
}

export function useApi<T>(
  fetcher: ApiFetcher<T>,
  deps: readonly unknown[] = [],
  options: UseApiOptions = {},
): UseApiResult<T> {
  const { enabled = true, staleMs } = options;
  const key = options.key ?? options.cacheKey;
  const staleTime = options.staleTime ?? staleMs ?? DEFAULT_STALE_TIME;
  const depsKey = key ?? `__uncached:${JSON.stringify(deps)}`;
  const identity = `${enabled ? "on" : "off"}:${depsKey}`;

  const [initial] = useState(() => stateForKey<T>(key, staleTime, enabled));
  const [state, setState] = useState<ApiState<T>>(initial.state);
  const [hasLoaded, setHasLoaded] = useState(initial.hasLoaded);
  const [tick, setTick] = useState(0);
  const [renderedIdentity, setRenderedIdentity] = useState(identity);
  const [refreshing, setRefreshing] = useState(false);
  const [forcedIdentity, setForcedIdentity] = useState<string | null>(null);

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // Adjust synchronously during render when key/params/enabled change so cached
  // pages and filters paint immediately without an intermediate skeleton frame.
  if (renderedIdentity !== identity) {
    setRenderedIdentity(identity);
    setForcedIdentity(null);
    setRefreshing(false);
    const next = stateForKey<T>(key, staleTime, enabled);
    setState(next.state);
    setHasLoaded(next.hasLoaded);
  }

  const forceRefresh = useCallback(() => {
    setForcedIdentity(identity);
    setTick((value) => value + 1);
  }, [identity]);

  // External invalidation / tab-refocus triggers a quiet background refresh.
  useEffect(() => {
    if (!key || !enabled) return;
    let lastFocusCheck = 0;
    return subscribeQueryEvents((event) => {
      if (event.type === "invalidate" && key.startsWith(event.prefix)) {
        forceRefresh();
      } else if (event.type === "visible") {
        const now = Date.now();
        if (now - lastFocusCheck < 2_000) return;
        lastFocusCheck = now;
        const cached = peekQuery<T>(key, staleTime);
        if (!cached || cached.stale) forceRefresh();
      }
    });
  }, [key, enabled, staleTime, forceRefresh]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const controller = key ? null : new AbortController();
    const forced = forcedIdentity === identity;
    const cached = peekQuery<T>(key, staleTime);

    if (cached && !cached.stale && !forced) {
      // Render-phase hydration already placed this fresh data in state.
      return () => {
        cancelled = true;
      };
    }

    // Microtask boundary keeps effect bodies free of synchronous setState.
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setRefreshing(true);
      setState((prev) => ({ status: "loading", data: prev.data }));
    });

    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const execute = (attempt: number): void => {
      runQuery(key ?? undefined, () =>
        fetcherRef.current(controller?.signal ?? new AbortController().signal),
      )
        .then((data) => {
          if (cancelled) return;
          setHasLoaded(true);
          setRefreshing(false);
          setState({ status: "success", data });
        })
        .catch((err: unknown) => {
          if (cancelled || isCancelledRequest(err)) return;
          const error = toApiError(err);
          // One silent retry on transient failures; the UI never sees an error card for it.
          if (attempt === 0 && isTransientRequest(error)) {
            retryTimer = setTimeout(() => {
              if (!cancelled) execute(1);
            }, 350);
            return;
          }
          setRefreshing(false);
          setState((prev) => ({ status: "error", error, data: prev.data }));
        });
    };
    execute(0);

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      controller?.abort();
    };
  }, [identity, key, tick, enabled, staleTime, forcedIdentity]);

  const loading = enabled && (state.status === "loading" || refreshing);
  const hasData = hasLoaded || state.status === "success";

  return {
    data: state.data,
    loading,
    initialLoading: enabled && !hasData && state.status !== "error",
    fetching: loading && hasData,
    error: state.status === "error" ? state.error : null,
    status: state.status,
    retry: forceRefresh,
  };
}
