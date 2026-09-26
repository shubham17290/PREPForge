// SSR-safe localStorage wrapper with JSON serialization and namespacing.
//
// Design notes:
// - All operations guard against SSR (`typeof window === "undefined"`).
// - All keys are namespaced with `pf:` (PREPForge) to avoid collisions.
// - Values are JSON-serialized, so objects/arrays/booleans work naturally.
// - Never throws on quota errors / disabled storage — fails silently and
//   returns the fallback instead.

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface StorageOptions {
  /** Namespace prefix. Default: `"pf:"`. */
  readonly prefix?: string;
}

// -----------------------------------------------------------------------------
// Internal helpers
// -----------------------------------------------------------------------------

const DEFAULT_PREFIX = "pf:";

function isStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const test = "__pf_test__";
    window.localStorage.setItem(test, test);
    window.localStorage.removeItem(test);
    return true;
  } catch {
    // Safari private mode, disabled storage, quota errors.
    return false;
  }
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------

/**
 * Reads a JSON-serialized value from localStorage.
 *
 * @param key Storage key (prefix is added automatically).
 * @param fallback Value returned when key is missing or JSON is invalid.
 *
 * @example
 * const theme = readStorage<"light" | "dark">("theme", "light");
 */
export function readStorage<T>(
  key: string,
  fallback: T,
  options: StorageOptions = {},
): T {
  if (!isStorageAvailable()) return fallback;

  const prefix = options.prefix ?? DEFAULT_PREFIX;
  try {
    const raw = window.localStorage.getItem(`${prefix}${key}`);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Writes a JSON-serialized value to localStorage.
 *
 * @returns `true` on success, `false` if storage is unavailable or full.
 *
 * @example
 * writeStorage("theme", "dark");
 */
export function writeStorage<T>(
  key: string,
  value: T,
  options: StorageOptions = {},
): boolean {
  if (!isStorageAvailable()) return false;

  const prefix = options.prefix ?? DEFAULT_PREFIX;
  try {
    window.localStorage.setItem(`${prefix}${key}`, JSON.stringify(value));
    return true;
  } catch {
    // Quota exceeded or serialization failure (circular refs).
    return false;
  }
}

/**
 * Removes a single key from localStorage.
 */
export function removeStorage(key: string, options: StorageOptions = {}): void {
  if (!isStorageAvailable()) return;
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  try {
    window.localStorage.removeItem(`${prefix}${key}`);
  } catch {
    /* no-op */
  }
}

/**
 * Clears all keys owned by this app (matches the configured prefix).
 * Use with caution — other apps' storage is not affected.
 */
export function clearStorage(options: StorageOptions = {}): void {
  if (!isStorageAvailable()) return;
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(prefix)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) window.localStorage.removeItem(key);
  } catch {
    /* no-op */
  }
}

/**
 * Typed helper for a single key. Memoize the returned object outside
 * components (module scope) to avoid recreation on every render.
 *
 * @example
 * const themeStore = createStorageSlot<"light" | "dark">("theme", "light");
 * themeStore.get();          // "light"
 * themeStore.set("dark");    // true
 * themeStore.remove();
 */
export function createStorageSlot<T>(
  key: string,
  fallback: T,
  options: StorageOptions = {},
) {
  return {
    get: (): T => readStorage<T>(key, fallback, options),
    set: (value: T): boolean => writeStorage<T>(key, value, options),
    remove: (): void => removeStorage(key, options),
  } as const;
}

// -----------------------------------------------------------------------------
// Well-known slots
// -----------------------------------------------------------------------------

/** Theme preference (light / dark / system). */
export const themeSlot = createStorageSlot<"light" | "dark" | "system">(
  "theme",
  "system",
);

/** Sidebar collapsed state (desktop rail). */
export const railCollapsedSlot = createStorageSlot<boolean>(
  "rail-collapsed",
  false,
);
