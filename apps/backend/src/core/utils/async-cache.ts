// Bounded single-flight + optional TTL cache for expensive read-only lookups.
//
// Why: dashboard/analytics fan out 4–7 concurrent HTTP requests that all need
// the same per-user attempt facts. Even with a 0ms TTL (test environments),
// concurrent callers share one in-flight query; outside tests a short TTL
// absorbs back-to-back reads while explicit invalidation keeps writes fresh.

interface CacheEntry<V> {
  value?: V;
  expiresAt: number;
  inFlight?: Promise<V>;
}

export interface SingleFlightCache<K, V> {
  get(key: K, loader: (key: K) => Promise<V>): Promise<V>;
  invalidate(key: K): void;
  clear(): void;
  /** Current tracked key count (for diagnostics/tests). */
  readonly size: number;
}

export function createSingleFlightCache<K, V>(options: {
  ttlMs: number;
  maxEntries?: number;
  now?: () => number;
}): SingleFlightCache<K, V> {
  const { ttlMs, maxEntries = 500, now = () => Date.now() } = options;
  const entries = new Map<K, CacheEntry<V>>();

  function evictIfNeeded(): void {
    if (entries.size <= maxEntries) return;
    const current = now();
    for (const [key, entry] of entries) {
      if (!entry.inFlight && entry.expiresAt <= current) entries.delete(key);
    }
    while (entries.size > maxEntries) {
      const oldest = entries.keys().next();
      if (oldest.done) break;
      if (entries.get(oldest.value)?.inFlight) {
        // Never evict an in-flight promise; rotate past it.
        const entry = entries.get(oldest.value)!;
        entries.delete(oldest.value);
        entries.set(oldest.value, entry);
        if ([...entries.values()].every((e) => e.inFlight)) break;
        continue;
      }
      entries.delete(oldest.value);
    }
  }

  return {
    get size() {
      return entries.size;
    },
    invalidate(key: K) {
      entries.delete(key);
    },
    clear() {
      entries.clear();
    },
    async get(key: K, loader: (key: K) => Promise<V>): Promise<V> {
      const current = now();
      const cached = entries.get(key);
      if (cached?.inFlight) return cached.inFlight;
      if (cached && "value" in cached && cached.expiresAt > current) {
        return cached.value as V;
      }

      const entry: CacheEntry<V> = { expiresAt: 0 };
      const inFlight = loader(key);
      entry.inFlight = inFlight;
      entries.set(key, entry);
      evictIfNeeded();

      try {
        const value = await inFlight;
        // Only store if this exact entry wasn't invalidated while loading.
        if (entries.get(key) === entry) {
          if (ttlMs > 0) {
            entry.value = value;
            entry.expiresAt = now() + ttlMs;
          } else {
            entries.delete(key);
          }
        }
        return value;
      } catch (error) {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      } finally {
        if (entry.inFlight === inFlight) entry.inFlight = undefined;
      }
    },
  };
}
