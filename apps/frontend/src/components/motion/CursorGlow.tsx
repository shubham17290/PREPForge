"use client";
// ANM-1 3.3 — CursorGlow: amber radial glow trailing the pointer (hover-capable md+ only).
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

export interface CursorGlowProps {
  /** Glow circle diameter in px. Default 280. */
  radius?: number;
  /** Peak opacity of the glow. Default 0.06. */
  opacity?: number;
  /** CSS color for the radial gradient center. Default amber token. */
  color?: string;
}

export function CursorGlow({ radius = 280, opacity = 0.06, color = "var(--primary)" }: CursorGlowProps) {
  const reduced = useReducedMotion();
  const desktopHover = useDesktopHoverCapable();
  // D2 gate: disabled entirely on reduced-motion / non-hover / <md devices.
  const enabled = desktopHover && !reduced;
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = glowRef.current;
    if (!el) return;
    // Hidden until the first pointer move. Applied post-mount (not in SSR markup)
    // so no stylesheet/rule ships an opacity:0 that only JS can flip.
    el.style.opacity = "0";

    let frame = 0;
    let running = false;
    let moved = false;
    let targetX = -9999;
    let targetY = -9999;
    let curX = -9999;
    let curY = -9999;
    const lerp = 0.18;

    const tick = () => {
      curX += (targetX - curX) * lerp;
      curY += (targetY - curY) * lerp;
      el.style.transform = `translate3d(${curX - radius}px, ${curY - radius}px, 0)`;
      if (Math.abs(targetX - curX) > 0.5 || Math.abs(targetY - curY) > 0.5) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        running = false;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      if (!moved) {
        // Snap on first move so the glow never streaks in from the origin.
        moved = true;
        curX = targetX;
        curY = targetY;
        el.style.opacity = String(opacity);
      }
      if (!running) {
        running = true;
        frame = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled, radius, opacity]);

  if (!enabled) return null;

  return (
    <div
      ref={glowRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 -z-10"
      style={{
        width: radius * 2,
        height: radius * 2,
        borderRadius: "50%",
        transform: "translate3d(-9999px, -9999px, 0)",
        transition: "opacity 300ms linear",
        backgroundImage: `radial-gradient(circle, ${color}, transparent 70%)`,
      }}
    />
  );
}
