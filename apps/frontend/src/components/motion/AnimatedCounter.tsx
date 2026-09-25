"use client";

// ANM-1 3.6 — AnimatedCounter: one-shot count-up from `from` → `value` on mount.
// GPU-friendly: writes directly to textContent (no React re-renders during animation).

import { useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

export interface AnimatedCounterProps {
  /** Target value to count up to. */
  readonly value: number;
  /** Optional starting value. Defaults to 0. */
  readonly from?: number;
  /** Animation length in ms. Defaults to 800. */
  readonly duration?: number;
  readonly className?: string;
  /** Value → display string. Defaults to `String(n)`. */
  readonly format?: (n: number) => string;
}

// ----------------------------------------------------------------------
// Easing & defaults
// ----------------------------------------------------------------------

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

const defaultFormat = (n: number): string => String(n);

// ----------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------

export function AnimatedCounter({
  value,
  from = 0,
  duration = 800,
  className,
  format,
}: AnimatedCounterProps) {
  const reduced = useReducedMotion();
  const nodeRef = useRef<HTMLSpanElement>(null);

  // Keep the latest formatter in a ref so changing it doesn't restart the animation.
  const formatRef = useRef(format);
  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  // Memoized final display string — used for SSR, first paint, and reduced-motion.
  const finalText = useMemo(() => (format ?? defaultFormat)(value), [format, value]);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;

    const fmt = formatRef.current ?? defaultFormat;

    // Fast paths: reduced motion, no duration, or non-finite values → snap.
    if (reduced || duration <= 0 || !Number.isFinite(value) || !Number.isFinite(from)) {
      node.textContent = fmt(value);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    const delta = value - from;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = easeOutCubic(t);
      const current = from + delta * eased;
      node.textContent = fmt(current);

      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        // Snap to the exact target to avoid floating-point drift.
        node.textContent = fmt(value);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, from, duration, reduced]);

  // Markup carries the final value → correct first paint (SSR-safe) and
  // reduced-motion users never leave that state. The effect then animates up.
  return (
    <span ref={nodeRef} className={className} title={finalText}>
      {finalText}
    </span>
  );
}
