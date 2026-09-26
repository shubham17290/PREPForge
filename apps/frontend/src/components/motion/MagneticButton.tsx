// src/components/motion/MagneticButton.tsx
"use client";
import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { useMotionCtx } from "./MotionProvider";
import { clamp } from "@/lib/motion/presets";

type MagneticButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  /** 0.1 – 0.35 recommended */
  strength?: number;
  /** hard clamp in px */
  maxOffset?: number;
};

export function MagneticButton({
  children,
  className,
  strength = 0.25,
  maxOffset = 8,
  ...rest
}: MagneticButtonProps) {
  const { enableRich } = useMotionCtx();
  const ref = useRef<HTMLButtonElement>(null);
  const st = useRef({
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    raf: 0,
    hovering: false,
  });

  useEffect(() => {
    if (!enableRich) return;
    const el = ref.current;
    if (!el) return;

    const s = st.current;

    const tick = () => {
      s.raf = 0;
      s.x += (s.tx - s.x) * 0.18;
      s.y += (s.ty - s.y) * 0.18;
      el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0)`;

      const settled =
        Math.abs(s.tx - s.x) < 0.08 &&
        Math.abs(s.ty - s.y) < 0.08 &&
        !s.hovering;

      if (!settled) s.raf = requestAnimationFrame(tick);
    };

    const kick = () => {
      if (!s.raf) s.raf = requestAnimationFrame(tick);
    };

    const onEnter = () => {
      s.hovering = true;
    };
    const onLeave = () => {
      s.hovering = false;
      s.tx = 0;
      s.ty = 0;
      kick();
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const relX = e.clientX - (r.left + r.width / 2);
      const relY = e.clientY - (r.top + r.height / 2);
      s.tx = clamp(relX * strength, -maxOffset, maxOffset);
      s.ty = clamp(relY * strength, -maxOffset, maxOffset);
      kick();
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointermove", onMove);

    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointermove", onMove);
      if (s.raf) cancelAnimationFrame(s.raf);
      el.style.transform = "";
    };
  }, [enableRich, strength, maxOffset]);

  return (
    <button
      ref={ref}
      className={className}
      style={{ willChange: "transform" }}
      {...rest}
    >
      {children}
    </button>
  );
}
