"use client";

// ANM-1 3.2 — MagneticButton: pointer-attracted translate (max 6px),
// hover-capable md+ viewports only. Respects prefers-reduced-motion.

import {
  forwardRef,
  useCallback,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { motion, useSpring, type HTMLMotionProps } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

type MagneticTag = "button" | "a";

// Base off the motion button props — its event signatures are the widest.
// Anchor-only props are re-declared below.
export interface MagneticButtonProps extends Omit<
  HTMLMotionProps<"button">,
  "style" | "children" | "ref"
> {
  readonly children: ReactNode;
  /** Max translate offset in px (clamped on both axes). Default 6. */
  readonly maxOffset?: number;
  /** Element rendered. Default "button". */
  readonly as?: MagneticTag;
  /** Only used when as="a". */
  readonly href?: string;
  /** Only used when as="a". */
  readonly target?: string;
  /** Only used when as="a". */
  readonly rel?: string;
  /** Merged with the internal x/y spring transform (springs win on conflict). */
  readonly style?: CSSProperties;
}

// -----------------------------------------------------------------------------
// Constants & helpers
// -----------------------------------------------------------------------------

const EDGE_MARGIN = 12;
const SPRING_CONFIG = { stiffness: 220, damping: 24, mass: 0.5 } as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export const MagneticButton = forwardRef<HTMLElement, MagneticButtonProps>(
  function MagneticButton(
    {
      children,
      maxOffset = 6,
      as = "button",
      disabled,
      type,
      className,
      style,
      href,
      target,
      rel,
      ...rest
    },
    ref,
  ) {
    const reduced = useReducedMotion();
    const desktopHover = useDesktopHoverCapable();
    const enabled = desktopHover && !reduced && !disabled;

    const x = useSpring(0, SPRING_CONFIG);
    const y = useSpring(0, SPRING_CONFIG);

    const handlePointerMove = useCallback(
      (event: ReactPointerEvent<HTMLElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const halfW = (rect.width + EDGE_MARGIN * 2) / 2 || 1;
        const halfH = (rect.height + EDGE_MARGIN * 2) / 2 || 1;
        const originX = rect.left - EDGE_MARGIN + halfW;
        const originY = rect.top - EDGE_MARGIN + halfH;

        const nx = ((event.clientX - originX) / halfW) * maxOffset;
        const ny = ((event.clientY - originY) / halfH) * maxOffset;

        x.set(clamp(nx, -maxOffset, maxOffset));
        y.set(clamp(ny, -maxOffset, maxOffset));
      },
      [maxOffset, x, y],
    );

    const handlePointerLeave = useCallback(() => {
      x.set(0);
      y.set(0);
    }, [x, y]);

    // -------------------------------------------------------------------------
    // Anchor variant
    // -------------------------------------------------------------------------
    if (as === "a") {
      // Cast through `unknown` to bypass motion's element-specific event
      // signatures when spreading onto native <a> or motion.a.
      const anchorRest = rest as unknown as Record<string, unknown>;

      if (!enabled) {
        return (
          <a
            {...anchorRest}
            href={href}
            target={target}
            rel={rel}
            ref={ref as React.Ref<HTMLAnchorElement>}
            className={className}
            style={style}
          >
            {children}
          </a>
        );
      }

      return (
        <motion.a
          {...anchorRest}
          href={href}
          target={target}
          rel={rel}
          ref={ref as React.Ref<HTMLAnchorElement>}
          className={className}
          style={{ ...style, x, y, willChange: "transform" }}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          {children}
        </motion.a>
      );
    }

    // -------------------------------------------------------------------------
    // Button variant (default)
    // -------------------------------------------------------------------------
    const buttonType = type ?? "button";
    const buttonRef = ref as React.Ref<HTMLButtonElement>;
    const ariaDisabled = disabled ? true : undefined;

    if (!enabled) {
      const buttonRest = rest as unknown as Record<string, unknown>;
      return (
        <button
          {...buttonRest}
          type={buttonType}
          disabled={disabled}
          aria-disabled={ariaDisabled}
          ref={buttonRef}
          className={className}
          style={style}
        >
          {children}
        </button>
      );
    }

    return (
      <motion.button
        {...rest}
        type={buttonType}
        disabled={disabled}
        aria-disabled={ariaDisabled}
        ref={buttonRef}
        className={className}
        style={{ ...style, x, y, willChange: "transform" }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {children}
      </motion.button>
    );
  },
);

MagneticButton.displayName = "MagneticButton";
