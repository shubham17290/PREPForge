"use client";
// ANM-1 3.6 — AnimatedCounter: one-shot 0 → value count-up on mount (ships unused in ANM-1).
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

export interface AnimatedCounterProps {
  value: number;
  /** Animation length in ms. Default 800. */
  duration?: number;
  className?: string;
  /** Value → display string. Defaults to String(). */
  format?: (n: number) => string;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const defaultFormat = (n: number) => String(n);

export function AnimatedCounter({ value, duration = 800, className, format }: AnimatedCounterProps) {
  const reduced = useReducedMotion();
  const nodeRef = useRef<HTMLSpanElement>(null);
  const formatRef = useRef(format);

  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const fmt = formatRef.current ?? defaultFormat;
    // D7: reduced motion → final value, no animation, no intermediate frames.
    if (reduced) {
      node.textContent = fmt(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      node.textContent = fmt(value * easeOutCubic(t));
      if (t < 1) frame = requestAnimationFrame(tick);
      else node.textContent = fmt(value);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduced]);

  // D6/D7: markup already carries the final value — correct first paint without JS,
  // and reduced-motion users never leave that state. The effect then counts up once.
  return <span ref={nodeRef} className={className}>{(format ?? defaultFormat)(value)}</span>;
}
