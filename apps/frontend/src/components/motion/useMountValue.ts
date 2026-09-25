"use client";

// ANM-4b 1.1 — useMountValue: SSR-safe 0 → final value after mount.
//
// Contract:
// - SSR / first render: returns 0 — deterministic, hydration-safe.
// - After mount: schedules the update on the next animation frame so the
//   starting value is painted first, then transitions to `final`.
// - Reduced motion: returns `final` on the very first render — no
//   intermediate 0, no animation, no RAF scheduled.

import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * Returns 0 during SSR / first render, then `final` after mount so callers
 * can animate 0 → final with a CSS transition.
 *
 * The transition is triggered on the next animation frame, ensuring the
 * starting value is painted first. Under reduced motion the hook jumps
 * straight to `final` — no intermediate frame, no stranded-0 state.
 *
 * @param final Target value to transition to after mount.
 * @returns `0` on the server and first client paint; `final` after mount
 *          (or immediately when reduced motion is preferred).
 */
export function useMountValue(final: number): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    // Under reduced motion there's nothing to animate — skip the RAF entirely.
    if (reduced) return;

    const frame = requestAnimationFrame(() => setValue(final));
    return () => cancelAnimationFrame(frame);
  }, [final, reduced]);

  // Reduced motion: surface the final value on first paint.
  return reduced ? final : value;
}
