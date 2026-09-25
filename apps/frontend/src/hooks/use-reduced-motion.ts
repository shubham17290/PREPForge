"use client";
// ANM-1 D1 — single source of truth for reduced-motion preference (SSR-safe).
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(callback: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getSnapshot(): boolean {
  return window.matchMedia(QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Returns true when the user prefers reduced motion.
 * SSR-safe via useSyncExternalStore: the server snapshot is `false`, so server
 * HTML and the hydration render agree (no mismatch); React re-renders right
 * after hydration if the live preference differs. Listener cleanup on unmount.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
