"use client";

// ANM-1 3.5 — TiltCard: pointer-following 3D tilt (max 2.5deg),
// hover-capable md+ viewports only. Respects prefers-reduced-motion.

import {
  forwardRef,
  useCallback,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { motion, useSpring, type MotionProps } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface TiltCardProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  keyof MotionProps | "style" | "children"
> {
  readonly children: ReactNode;
  /** Max rotation in degrees. Default 2.5. */
  readonly maxTilt?: number;
  /**
   * Merged with the internal rotateX/rotateY spring transform.
   * Internal springs win on conflict (they drive the animation).
   */
  readonly style?: CSSProperties;
}

// -----------------------------------------------------------------------------
// Constants & helpers
// -----------------------------------------------------------------------------

const DEFAULT_MAX_TILT = 2.5;
const PERSPECTIVE_PX = 800;

const SPRING_CONFIG = { stiffness: 180, damping: 22, mass: 0.6 } as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export const TiltCard = forwardRef<HTMLDivElement, TiltCardProps>(function TiltCard(
  { children, maxTilt = DEFAULT_MAX_TILT, className, style, ...rest },
  ref
) {
  const reduced = useReducedMotion();
  const desktopHover = useDesktopHoverCapable();

  // Gate: tilt only on hover-capable desktop, motion allowed.
  const enabled = desktopHover && !reduced;

  const rotateX = useSpring(0, SPRING_CONFIG);
  const rotateY = useSpring(0, SPRING_CONFIG);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const halfW = rect.width / 2 || 1;
      const halfH = rect.height / 2 || 1;

      // Normalized -1..1 coordinates relative to the card center.
      const nx = (event.clientX - (rect.left + halfW)) / halfW;
      const ny = (event.clientY - (rect.top + halfH)) / halfH;

      rotateX.set(clamp(-ny, -1, 1) * maxTilt);
      rotateY.set(clamp(nx, -1, 1) * maxTilt);
    },
    [maxTilt, rotateX, rotateY]
  );

  const handlePointerLeave = useCallback(() => {
    rotateX.set(0);
    rotateY.set(0);
  }, [rotateX, rotateY]);

  // -------------------------------------------------------------------------
  // Static fallback (reduced motion / non-hover / <md)
  // -------------------------------------------------------------------------
  if (!enabled) {
    return (
      <div {...rest} ref={ref} className={className} style={style}>
        {children}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Animated tilt card
  // -------------------------------------------------------------------------
  return (
    <motion.div
      {...rest}
      ref={ref}
      className={className}
      style={{
        ...style,
        rotateX,
        rotateY,
        transformPerspective: PERSPECTIVE_PX,
        willChange: "transform",
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {children}
    </motion.div>
  );
});

TiltCard.displayName = "TiltCard";
