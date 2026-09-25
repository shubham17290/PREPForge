"use client";
// ANM-4b 1.1 — useMountValue: SSR-safe 0 → final mount value (ANM-4a D3b).
import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * Returns 0 during SSR / first render, then `final` after mount so callers can
 * animate 0 → final with a CSS transition. The next frame is scheduled with
 * requestAnimationFrame so the starting width is painted before the change,
 * and `motion-reduce:transition-none` keeps the reduced-motion jump instant.
 * The final value is never stranded at 0.
 */
export function useMountValue(final: number): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setValue(final));
    return () => cancelAnimationFrame(frame);
  }, [final]);

  if (reduced) return final;
  return value;
}
