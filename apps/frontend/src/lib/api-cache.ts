// Tiny client-side response cache for `useApi` (stale-while-revalidate).
//
// - Opt-in per call via `useApi(..., { cacheKey })`; uncached calls behave as before.
// - Concurrent requests for the same key share one in-flight promise.
// - Entries younger than `staleMs` are served without refetching.
// - Bounded (LRU by insertion order) and cleared on login/logout so one
//   account's data can never be shown to another.

interface Entry {
  data: unknown;
  at: number;
}

const MAX_ENTRIES = 100;
const entries = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let generation = 0;

export function readCache<T>(key: string): { data: T; at: number } | undefined {
  const hit = entries.get(key);
  return hit ? { data: hit.data as T, at: hit.at } : undefined;
}

/** Store a fresh response (e.g. after a forced refetch). */
export function primeCache(key: string, data: unknown): void {
  entries.delete(key);
  entries.set(key, { data, at: Date.now() });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

/** Run `fetcher` once per key at a time; store the result unless the cache was cleared meanwhile. */
export function dedupedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const startedIn = generation;
  const promise = fetcher()
    .then((data) => {
      if (startedIn === generation) primeCache(key, data);
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

/** Drop cached responses whose key starts with `prefix` (e.g. after a mutation). */
export function invalidateApiCache(prefix: string): void {
  for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
  for (const key of [...inflight.keys()]) if (key.startsWith(prefix)) inflight.delete(key);
}

/** Drop every cached response (call on login, logout and account switches). */
export function clearApiCache(): void {
  generation += 1;
  entries.clear();
  inflight.clear();
}
