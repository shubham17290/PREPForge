"use client";
// ANM-1 3.2 — MagneticButton: pointer-attracted translate (max 6px), motion.div + springs.
import { forwardRef } from "react";
import { motion, useSpring } from "framer-motion";
import type { MotionProps } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

// Mirror FM's HTMLMotionProps construction: drop DOM props whose keys FM
// redefines (onDrag/onDragStart/onDragEnd/...) so the spread type-checks.
export interface MagneticButtonProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, keyof MotionProps | "style"> {
  children: React.ReactNode;
  /** Max translate offset in px (clamped both axes). Default 6. */
  maxOffset?: number;
  disabled?: boolean;
  /** Merged with the internal x/y spring transform (springs win on conflict). */
  style?: React.CSSProperties;
}

export const MagneticButton = forwardRef<HTMLDivElement, MagneticButtonProps>(
  function MagneticButton(
    { children, maxOffset = 6, disabled, className, style, ...rest },
    ref
  ) {
    const reduced = useReducedMotion();
    const desktopHover = useDesktopHoverCapable();
    // D2 gate: full interaction only on hover-capable desktop, motion allowed.
    const enabled = desktopHover && !reduced && !disabled;

    const spring = { stiffness: 220, damping: 24, mass: 0.5 };
    const x = useSpring(0, spring);
    const y = useSpring(0, spring);

    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const halfW = rect.width / 2 || 1;
      const halfH = rect.height / 2 || 1;
      const nx = ((event.clientX - (rect.left + halfW)) / halfW) * maxOffset;
      const ny = ((event.clientY - (rect.top + halfH)) / halfH) * maxOffset;
      x.set(Math.min(maxOffset, Math.max(-maxOffset, nx)));
      y.set(Math.min(maxOffset, Math.max(-maxOffset, ny)));
    };

    const onPointerLeave = () => {
      x.set(0);
      y.set(0);
    };

    return (
      <motion.div
        {...rest}
        ref={ref}
        className={className}
        style={{ ...style, x, y }}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        {children}
      </motion.div>
    );
  }
);
