"use client";

// ANM-1 D2 — interaction-tier gate: hover-capable desktop (md+) only.
// SSR-safe: returns `false` on the server and first client paint.

import { useSyncExternalStore } from "react";

// -----------------------------------------------------------------------------
// Media queries
// -----------------------------------------------------------------------------

const HOVER_QUERY = "(hover: hover) and (pointer: fine)";
const DESKTOP_QUERY = "(min-width: 768px)";

// -----------------------------------------------------------------------------
// Lazy MediaQueryList factories
// One MediaQueryList instance per query, shared by all consumers.
// -----------------------------------------------------------------------------

function createLazyMatchMedia(query: string): () => MediaQueryList {
  let cached: MediaQueryList | null = null;
  return () => {
    if (!cached) cached = window.matchMedia(query);
    return cached;
  };
}

const getHoverQuery = createLazyMatchMedia(HOVER_QUERY);
const getDesktopQuery = createLazyMatchMedia(DESKTOP_QUERY);

// -----------------------------------------------------------------------------
// Store contract for useSyncExternalStore
// -----------------------------------------------------------------------------

function subscribe(callback: () => void): () => void {
  const hover = getHoverQuery();
  const desktop = getDesktopQuery();

  // Normalize MQL event → plain callback (React expects `() => void`).
  const handler = () => callback();

  hover.addEventListener("change", handler);
  desktop.addEventListener("change", handler);

  return () => {
    hover.removeEventListener("change", handler);
    desktop.removeEventListener("change", handler);
  };
}

function getSnapshot(): boolean {
  return getHoverQuery().matches && getDesktopQuery().matches;
}

// Conservative default for SSR + hydration first paint:
// assume "no hover capability" so animated pointer-tracking effects never
// attach before we know the real environment. Re-renders after hydration.
function getServerSnapshot(): boolean {
  return false;
}

// -----------------------------------------------------------------------------
// Hook
// -----------------------------------------------------------------------------

/**
 * Returns `true` only on hover-capable desktop viewports (≥768px with a fine
 * pointer). Returns `false` on the server and during the first client render,
 * then re-renders with the real value after hydration.
 *
 * Use to gate expensive pointer-tracking effects (CursorGlow, TiltCard,
 * MagneticButton) so they never attach on touch devices or small screens.
 */
export function useDesktopHoverCapable(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
