"use client";
import {
  useEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type ElementType,
  type ReactNode,
} from "react";
import { useMotionCtx } from "./MotionProvider";
import { clamp } from "@/lib/motion/presets";

type OwnProps<E extends ElementType> = {
  as?: E;
  children: ReactNode;
  className?: string;
  strength?: number;
  maxOffset?: number;
};

export type MagneticButtonProps<E extends ElementType = "button"> = OwnProps<E> &
  Omit<ComponentPropsWithoutRef<E>, keyof OwnProps<E>>;

export function MagneticButton<E extends ElementType = "button">({
  as,
  children,
  className,
  strength = 0.25,
  maxOffset = 8,
  ...rest
}: MagneticButtonProps<E>) {
  const { enableRich } = useMotionCtx();
  const ref = useRef<HTMLElement>(null);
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
    // Phase 7: cache the rect on enter; refresh on scroll/resize, reuse
    // during the gesture so no getBoundingClientRect() runs per mousemove.
    let rect: DOMRect | null = null;
    const measure = (): DOMRect => (rect ??= el.getBoundingClientRect());
    const onMove = (e: PointerEvent) => {
      const r = measure();
      const relX = e.clientX - (r.left + r.width / 2);
      const relY = e.clientY - (r.top + r.height / 2);
      s.tx = clamp(relX * strength, -maxOffset, maxOffset);
      s.ty = clamp(relY * strength, -maxOffset, maxOffset);
      kick();
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointermove", onMove);
    const invalidate = (): void => {
      rect = null;
    };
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
  }, [enableRich, strength, maxOffset]);

  const Component = (as ?? "button") as ElementType;

  return (
    <Component
      ref={ref as never}
      className={className}
      style={{ willChange: "transform" }}
      {...rest}
    >
      {children}
    </Component>
  );
}
