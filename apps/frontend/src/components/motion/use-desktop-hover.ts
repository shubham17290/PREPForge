"use client";
// ANM-1 D2 — interaction-tier gate: hover-capable desktop (md+) only.
import { useSyncExternalStore } from "react";

const HOVER = "(hover: hover) and (pointer: fine)";
const DESKTOP = "(min-width: 768px)";

let hoverQuery: MediaQueryList | null = null;
let desktopQuery: MediaQueryList | null = null;

function getHoverQuery() {
  if (!hoverQuery) hoverQuery = window.matchMedia(HOVER);
  return hoverQuery;
}

function getDesktopQuery() {
  if (!desktopQuery) desktopQuery = window.matchMedia(DESKTOP);
  return desktopQuery;
}

function subscribe(callback: () => void) {
  const hover = getHoverQuery();
  const desktop = getDesktopQuery();
  hover.addEventListener("change", callback);
  desktop.addEventListener("change", callback);
  return () => {
    hover.removeEventListener("change", callback);
    desktop.removeEventListener("change", callback);
  };
}

function getSnapshot(): boolean {
  return getHoverQuery().matches && getDesktopQuery().matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/** True only on hover-capable viewports ≥768px; false on server & first paint. */
export function useDesktopHoverCapable(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
