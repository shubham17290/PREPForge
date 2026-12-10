// Compatibility facade over `@/lib/query-cache` so both `@/lib/api-cache` and
// `@/lib/query-cache` importers share ONE client store and ONE cache epoch
// (cleared on login/logout/account switch; pre-clear in-flight writes dropped).
import {
  clearQueryCache,
  invalidateQueries,
  peekQuery,
  runQuery,
  setQueryData,
} from "@/lib/query-cache";

export function readCache<T>(key: string): { data: T; at: number } | undefined {
  const hit = peekQuery<T>(key, 0);
  return hit ? { data: hit.data, at: hit.updatedAt } : undefined;
}

export function primeCache(key: string, data: unknown): void {
  setQueryData(key, () => data);
}

export function dedupedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  return runQuery(key, fetcher);
}

/** Marks matching entries stale and quietly revalidates mounted `useApi` subscribers. */
export function invalidateApiCache(prefix: string): void {
  invalidateQueries(prefix);
}

export function clearApiCache(): void {
  clearQueryCache();
}
