"use client";
import type { ReactNode } from "react";
import { Reveal } from "./Reveal";

/**
 * Backward-compatible alias for `<Reveal>`.
 * Prefer importing `<Reveal>` in new code.
 */
export type RevealOnScrollProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
  once?: boolean;
  amount?: number;
};

export function RevealOnScroll(props: RevealOnScrollProps) {
  return <Reveal {...props} />;
}
