"use client";

// ANM-1 D1 — single source of truth for the reduced-motion preference.
// SSR-safe: `false` on the server + first client paint, then re-renders
// with the real value after hydration.

import { useSyncExternalStore } from "react";

// -----------------------------------------------------------------------------
// Media query
// -----------------------------------------------------------------------------

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Lazy-cached MediaQueryList — one instance per page, shared by all consumers.
let cachedQuery: MediaQueryList | null = null;

function getQuery(): MediaQueryList {
  if (!cachedQuery) cachedQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  return cachedQuery;
}

// -----------------------------------------------------------------------------
// Store contract for useSyncExternalStore
// -----------------------------------------------------------------------------

function subscribe(callback: () => void): () => void {
  const query = getQuery();

  // Normalize MQL event → plain callback (React expects `() => void`).
  const handler = () => callback();

  query.addEventListener("change", handler);
  return () => query.removeEventListener("change", handler);
}

function getSnapshot(): boolean {
  return getQuery().matches;
}

// Conservative default for SSR + hydration first paint:
// assume motion is enabled so animations never render in a "reduced" state
// that would then flash when the real preference arrives. Re-renders after
// hydration if the live value differs.
function getServerSnapshot(): boolean {
  return false;
}

// -----------------------------------------------------------------------------
// Hook
// -----------------------------------------------------------------------------

/**
 * Returns `true` when the user has requested reduced motion via the OS-level
 * `prefers-reduced-motion: reduce` setting (WCAG 2.3.3).
 *
 * SSR-safe via `useSyncExternalStore`: the server snapshot is `false`, so
 * server HTML and the hydration render agree — no mismatch. React re-renders
 * immediately after hydration if the live preference differs. The change
 * listener is cleaned up on unmount.
 *
 * @example
 * const reduced = useReducedMotion();
 * const duration = reduced ? 0 : 500;
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
