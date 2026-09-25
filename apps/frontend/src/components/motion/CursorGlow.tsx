"use client";

// ANM-1 3.3 — CursorGlow: amber radial glow trailing the pointer
// (hover-capable, md+ viewports only).

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface CursorGlowProps {
  /** Glow circle diameter in px. Default 280. */
  readonly radius?: number;
  /** Peak opacity of the glow. Default 0.06. */
  readonly opacity?: number;
  /** CSS color for the radial gradient center. Defaults to the primary token. */
  readonly color?: string;
}

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const DEFAULT_RADIUS = 280;
const DEFAULT_OPACITY = 0.06;
const DEFAULT_COLOR = "var(--primary, #f59e0b)";

const LERP = 0.18; // Interpolation factor per animation frame.
const SNAP_THRESHOLD = 0.5; // px — stop the rAF loop when this close.
const OFFSCREEN = -9999; // Initial coordinate, keeps the glow off-screen.

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export function CursorGlow({
  radius = DEFAULT_RADIUS,
  opacity = DEFAULT_OPACITY,
  color = DEFAULT_COLOR,
}: CursorGlowProps) {
  const reduced = useReducedMotion();
  const desktopHover = useDesktopHoverCapable();

  // Gate: disable entirely on reduced-motion or non-hover / <md devices.
  const enabled = desktopHover && !reduced;

  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = glowRef.current;
    if (!el) return;

    // Hidden until the first pointer move. Applied post-mount (not in the
    // static markup) so no stylesheet ever ships an `opacity: 0` that only
    // JS can flip back.
    el.style.opacity = "0";

    let frameId = 0;
    let running = false;
    let moved = false;

    let targetX = OFFSCREEN;
    let targetY = OFFSCREEN;
    let curX = OFFSCREEN;
    let curY = OFFSCREEN;

    const tick = () => {
      curX += (targetX - curX) * LERP;
      curY += (targetY - curY) * LERP;
      el.style.transform = `translate3d(${curX - radius}px, ${curY - radius}px, 0)`;

      if (Math.abs(targetX - curX) > SNAP_THRESHOLD || Math.abs(targetY - curY) > SNAP_THRESHOLD) {
        frameId = requestAnimationFrame(tick);
      } else {
        frameId = 0;
        running = false;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;

      if (!moved) {
        // Snap on the first move so the glow never streaks in from the origin.
        moved = true;
        curX = targetX;
        curY = targetY;
        el.style.opacity = String(opacity);
      }

      if (!running) {
        running = true;
        frameId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [enabled, radius, opacity]);

  if (!enabled) return null;

  const diameter = radius * 2;

  return (
    <div
      ref={glowRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 -z-10"
      style={{
        width: diameter,
        height: diameter,
        borderRadius: "50%",
        transform: `translate3d(${OFFSCREEN}px, ${OFFSCREEN}px, 0)`,
        transition: "opacity 300ms linear",
        backgroundImage: `radial-gradient(circle, ${color}, transparent 70%)`,
        willChange: "transform",
      }}
    />
  );
}
