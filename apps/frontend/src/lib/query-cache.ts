// Client-only stale-while-revalidate query store with in-flight request dedupe.
//
// Security invariant: this store NEVER reads or writes on the server. A
// module-level cache in a Node SSR process would be shared across users'
// requests; every server-side call is a no-op. Only the browser tab owns it.

export type QueryEvent =
  | { readonly type: "invalidate"; readonly prefix: string }
  | { readonly type: "clear" }
  | { readonly type: "visible" };

interface CacheEntry {
  data: unknown;
  updatedAt: number;
  inFlight?: Promise<unknown>;
}

const MAX_ENTRIES = 150;
/** Hard upper bound on cache lifetime; SWR staleTime governs freshness before this. */
const MAX_ENTRY_AGE_MS = 10 * 60 * 1000;
const entries = new Map<string, CacheEntry>();
const listeners = new Set<(event: QueryEvent) => void>();
let visibilityBound = false;
// Bumped on clearQueryCache() so in-flight requests from a previous session
// (logout / account switch) can never repopulate the cleared cache on resolve.
let cacheEpoch = 0;

function isClient(): boolean {
  return typeof window !== "undefined";
}

function bindVisibilityListener(): void {
  if (!isClient() || visibilityBound) return;
  visibilityBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") emit({ type: "visible" });
  });
}

function emit(event: QueryEvent): void {
  for (const listener of listeners) listener(event);
}

function touch(key: string, entry: CacheEntry): void {
  entries.delete(key);
  entries.set(key, entry);
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    if (oldest.value === key) break;
    entries.delete(oldest.value);
  }
}

export function subscribeQueryEvents(listener: (event: QueryEvent) => void): () => void {
  if (!isClient()) return () => {};
  bindVisibilityListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface CachedQuery<T> {
  readonly data: T;
  readonly updatedAt: number;
  readonly stale: boolean;
}

/** Lazily evict entries older than MAX_ENTRY_AGE_MS (called on cache touch paths). */
function sweepExpired(): void {
  const cutoff = Date.now() - MAX_ENTRY_AGE_MS;
  for (const [key, entry] of entries) {
    if (entry.updatedAt > 0 && entry.updatedAt < cutoff) entries.delete(key);
  }
}

export function peekQuery<T>(key: string | undefined, staleTime: number): CachedQuery<T> | null {
  if (!key || !isClient()) return null;
  const entry = entries.get(key);
  if (!entry) return null;
  if (entry.updatedAt > 0 && Date.now() - entry.updatedAt >= MAX_ENTRY_AGE_MS) {
    entries.delete(key);
    return null;
  }
  touch(key, entry);
  return {
    data: entry.data as T,
    updatedAt: entry.updatedAt,
    stale: entry.updatedAt <= 0 || Date.now() - entry.updatedAt >= staleTime,
  };
}

/**
 * Runs `fetcher`, sharing any in-flight promise for `key` across components.
 * Successful responses populate the cache; failures leave prior data intact.
 */
export function runQuery<T>(key: string | undefined, fetcher: () => Promise<T>): Promise<T> {
  if (!key || !isClient()) return fetcher();
  sweepExpired();
  const existing = entries.get(key);
  if (existing?.inFlight) return existing.inFlight as Promise<T>;

  const entry: CacheEntry = existing ?? { data: undefined, updatedAt: 0 };
  const epoch = cacheEpoch;
  const promise = fetcher()
    .then((data) => {
      if (epoch === cacheEpoch) {
        entry.data = data;
        entry.updatedAt = Date.now();
        touch(key, entry);
      }
      return data;
    })
    .finally(() => {
      if (entry.inFlight === promise) entry.inFlight = undefined;
    });

  entry.inFlight = promise;
  touch(key, entry);
  return promise;
}

/**
 * Marks cached keys starting with `prefix` stale without discarding their data,
 * so mounted screens revalidate quietly in the background instead of flashing
 * skeletons. Notifies active `useApi` subscribers immediately.
 */
export function invalidateQueries(...prefixes: string[]): void {
  if (!isClient()) return;
  for (const [key, entry] of entries) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) entry.updatedAt = 0;
  }
  for (const prefix of prefixes) emit({ type: "invalidate", prefix });
}

/** Optimistically replaces a cached value and bumps its freshness timestamp. */
export function setQueryData<T>(key: string, updater: (previous: T | null) => T): void {
  if (!isClient()) return;
  const existing = entries.get(key);
  const next = updater(existing ? (existing.data as T) : null);
  touch(key, { data: next, updatedAt: Date.now(), inFlight: existing?.inFlight });
}

/** Wipes all cached user data (call on login account switch and logout). */
export function clearQueryCache(): void {
  if (!isClient()) return;
  cacheEpoch += 1;
  entries.clear();
  emit({ type: "clear" });
}
