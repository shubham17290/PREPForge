// src/components/motion/AmbientBackground.tsx
import type { CSSProperties } from "react";

export type AmbientBackgroundProps = {
  className?: string;
  style?: CSSProperties;
};

/**
 * Page-level ambient layer: token-driven radial glow + subtle grid.
 * Server-safe (static markup, CSS-only). Opacity kept low by design.
 * Must sit behind content (`-z-10`); parent section should be `relative isolate`.
 */
export function AmbientBackground({ className, style }: AmbientBackgroundProps = {}) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className ?? ""}`}
      style={style}
    >
      <div aria-hidden className="bg-hero-ambient absolute inset-0 opacity-60" />
      <div aria-hidden className="bg-hex-grid-landing absolute inset-0 opacity-40" />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[color:var(--bg)]"
      />
    </div>
  );
}
