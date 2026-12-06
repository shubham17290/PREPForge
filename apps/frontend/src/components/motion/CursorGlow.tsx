"use client";
import { useEffect, useRef } from "react";
import { useMotionCtx } from "./MotionProvider";

export type CursorGlowProps = {
  size?: number;
  color?: string;
  className?: string;
};

export function CursorGlow({
  size = 520,
  color = "rgba(255,255,255,0.05)",
  className,
}: CursorGlowProps = {}) {
  const { enableRich } = useMotionCtx();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Phase 6: pointer-tracking glow is desktop-only (enableRich gates
    // hover:hover + pointer:fine + min-width:768px + no reduced-motion).
    // No listeners attach on mobile/touch; no React state on mousemove.
    if (!enableRich) return;
    if (typeof window === "undefined") return;
    const el = ref.current;
    if (!el) return;

    const target = { x: window.innerWidth / 2, y: window.innerHeight * 0.3 };
    const current = { x: target.x, y: target.y };
    let raf = 0;
    let running = false;

    const tick = (): void => {
      current.x += (target.x - current.x) * 0.12;
      current.y += (target.y - current.y) * 0.12;
      // transform-only write (compositor thread, no layout thrash).
      el.style.transform = `translate3d(${current.x}px, ${current.y}px, 0) translate(-50%, -50%)`;
      const dx = Math.abs(target.x - current.x);
      const dy = Math.abs(target.y - current.y);
      if (dx > 0.3 || dy > 0.3) raf = requestAnimationFrame(tick);
      else {
        raf = 0;
        running = false;
      }
    };

    const onMove = (e: PointerEvent): void => {
      target.x = e.clientX;
      target.y = e.clientY;
      if (!running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enableRich]);

  if (!enableRich) return null;

  return (
    <div
      ref={ref}
      aria-hidden
      className={`pointer-events-none fixed left-0 top-0 z-0 rounded-full transition-opacity duration-700 will-change-transform ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle, ${color} 0%, rgba(255,255,255,0.02) 38%, transparent 72%)`,
        filter: "blur(18px)",
      }}
    />
  );
}
