"use client";
// ANM-1 3.5 — TiltCard: pointer-following 3D tilt (max 2.5deg), hover-capable md+ only.
import { forwardRef } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import type { MotionProps } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

export interface TiltCardProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, keyof MotionProps | "style"> {
  children: React.ReactNode;
  /** Max rotation in degrees. Default 2.5. */
  maxTilt?: number;
  /** Merged with the internal rotateX/rotateY spring transform. */
  style?: React.CSSProperties;
}

const SPRING = { stiffness: 180, damping: 22, mass: 0.6 };

export const TiltCard = forwardRef<HTMLDivElement, TiltCardProps>(
  function TiltCard({ children, maxTilt = 2.5, className, style, ...rest }, ref) {
    const reduced = useReducedMotion();
    const desktopHover = useDesktopHoverCapable();
    // D2 gate: tilt only on hover-capable desktop, motion allowed.
    const enabled = desktopHover && !reduced;

    const rotateX = useSpring(0, SPRING);
    const rotateY = useSpring(0, SPRING);

    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const halfW = rect.width / 2 || 1;
      const halfH = rect.height / 2 || 1;
      const nx = (event.clientX - (rect.left + halfW)) / halfW;
      const ny = (event.clientY - (rect.top + halfH)) / halfH;
      rotateX.set(Math.min(1, Math.max(-1, -ny)) * maxTilt);
      rotateY.set(Math.min(1, Math.max(-1, nx)) * maxTilt);
    };

    const onPointerLeave = () => {
      rotateX.set(0);
      rotateY.set(0);
    };

    if (!enabled) {
      return (
        <div {...rest} ref={ref} className={className} style={style}>
          {children}
        </div>
      );
    }
    return (
      <motion.div
        {...rest}
        ref={ref}
        className={className}
        style={{ ...style, rotateX, rotateY, transformPerspective: 800 }}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        {children}
      </motion.div>
    );
  }
);
