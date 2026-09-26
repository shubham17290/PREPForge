"use client";
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { useMotionCtx } from "./MotionProvider";

export type TiltCardProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  maxTilt?: number;
};

export function TiltCard({
  children,
  className,
  maxTilt = 2.5,
  ...rest
}: TiltCardProps) {
  const { enableRich } = useMotionCtx();
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef({
    rx: 0,
    ry: 0,
    trx: 0,
    tryY: 0,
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
      s.rx += (s.trx - s.rx) * 0.15;
      s.ry += (s.tryY - s.ry) * 0.15;
      el.style.transform = `perspective(900px) rotateX(${s.rx.toFixed(3)}deg) rotateY(${s.ry.toFixed(3)}deg)`;
      const settled =
        Math.abs(s.trx - s.rx) < 0.01 &&
        Math.abs(s.tryY - s.ry) < 0.01 &&
        !s.hovering;
      if (!settled) s.raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!s.raf) s.raf = requestAnimationFrame(tick);
    };

    // Phase 6/7: desktop-only tilt; rect cached per gesture and invalidated
    // on scroll/resize so no per-mousemove layout reads.
    let rect: DOMRect | null = null;
    const invalidate = (): void => {
      rect = null;
    };

    const onEnter = () => {
      s.hovering = true;
    };
    const onLeave = () => {
      s.hovering = false;
      s.trx = 0;
      s.tryY = 0;
      kick();
    };
    const onMove = (e: PointerEvent) => {
      rect ??= el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      s.tryY = px * maxTilt * 2;
      s.trx = -py * maxTilt * 2;
      kick();
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", invalidate, { passive: true, capture: true });
    window.addEventListener("resize", invalidate);
    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", invalidate, { capture: true } as EventListenerOptions);
      window.removeEventListener("resize", invalidate);
      if (s.raf) cancelAnimationFrame(s.raf);
      el.style.transform = "";
    };
  }, [enableRich, maxTilt]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ transformStyle: "preserve-3d", willChange: "transform" }}
      {...rest}
    >
      {children}
    </div>
  );
}
