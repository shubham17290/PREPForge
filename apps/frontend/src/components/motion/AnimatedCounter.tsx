"use client";
import { useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { useMotionCtx } from "./MotionProvider";

export type AnimatedCounterProps = {
  value?: number;
  to?: number;
  from?: number;
  /** seconds */
  duration?: number;
  decimals?: number;
  format?: (n: number) => string;
  prefix?: string;
  suffix?: string;
  className?: string;
  once?: boolean;
};

export function AnimatedCounter({
  value,
  to,
  from = 0,
  duration = 1.1,
  decimals = 0,
  format,
  prefix = "",
  suffix = "",
  className,
  once = true,
}: AnimatedCounterProps) {
  const target = value ?? to ?? 0;

  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once, amount: 0.4 });
  const { reducedMotion } = useMotionCtx();
  // SSR + first paint render `from` so server/client markup always match.
  const [current, setCurrent] = useState<number>(from);

  useEffect(() => {
    if (!inView || reducedMotion) return;
    if (typeof window === "undefined") return;

    let raf = 0;
    const start = performance.now();
    const durMs = Math.max(1, duration * 1000);
    const delta = target - from;

    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / durMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setCurrent(from + delta * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reducedMotion, from, target, duration]);

  const valueToDisplay = reducedMotion ? target : current;

  const display = format
    ? format(valueToDisplay)
    : `${prefix}${valueToDisplay.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}${suffix}`;

  return (
    <span ref={ref} className={className}>
      {display}
    </span>
  );
}
