"use client";
// ANM-1 3.2 — MagneticButton: pointer-attracted translate (max 6px), hover-capable md+ only.
import { forwardRef } from "react";
import { motion, useSpring } from "framer-motion";
import type { MotionProps } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useDesktopHoverCapable } from "./use-desktop-hover";

type MagneticTag = "button" | "a";

// Mirror FM's HTMLMotionProps construction: drop DOM props whose keys FM
// redefines (onDrag/onDragStart/onDragEnd/...) so the spread type-checks.
export interface MagneticButtonProps
  extends Omit<React.AnchorHTMLAttributes<HTMLElement>, keyof MotionProps | "style"> {
  children: React.ReactNode;
  /** Max translate offset in px (clamped on both axes). Default 6. */
  maxOffset?: number;
  /** Element rendered. Default "button". */
  as?: MagneticTag;
  /** Only meaningful for as="button"; never forwarded to the DOM for as="a". */
  disabled?: boolean;
  /** type attribute for as="button". Defaults to "button". */
  type?: React.ButtonHTMLAttributes<HTMLButtonElement>["type"];
  /** Merged with the internal x/y spring transform (springs win on conflict). */
  style?: React.CSSProperties;
}

/** Pointer slack (px) outside the bbox where tracking still engages. */
const EDGE_MARGIN = 12;
const SPRING = { stiffness: 220, damping: 24, mass: 0.5 };

export const MagneticButton = forwardRef<HTMLElement, MagneticButtonProps>(
  function MagneticButton(
    { children, maxOffset = 6, as = "button", disabled, type, className, style, href, ...rest },
    ref
  ) {
    const reduced = useReducedMotion();
    const desktopHover = useDesktopHoverCapable();
    // D2 gate: magnetic only on hover-capable desktop, motion allowed, not disabled.
    const enabled = desktopHover && !reduced && !disabled;

    const x = useSpring(0, SPRING);
    const y = useSpring(0, SPRING);

    const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const width = rect.width + EDGE_MARGIN * 2;
      const height = rect.height + EDGE_MARGIN * 2;
      const halfW = width / 2 || 1;
      const halfH = height / 2 || 1;
      const originX = rect.left - EDGE_MARGIN + halfW;
      const originY = rect.top - EDGE_MARGIN + halfH;
      const nx = ((event.clientX - originX) / halfW) * maxOffset;
      const ny = ((event.clientY - originY) / halfH) * maxOffset;
      x.set(Math.min(maxOffset, Math.max(-maxOffset, nx)));
      y.set(Math.min(maxOffset, Math.max(-maxOffset, ny)));
    };

    const onPointerLeave = () => {
      x.set(0);
      y.set(0);
    };

    if (as === "a") {
      if (!enabled) {
        return (
          <a {...rest} href={href} ref={ref as React.Ref<HTMLAnchorElement>} className={className} style={style}>
            {children}
          </a>
        );
      }
      return (
        <motion.a
          {...rest}
          href={href}
          ref={ref as React.Ref<HTMLAnchorElement>}
          className={className}
          style={{ ...style, x, y }}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          {children}
        </motion.a>
      );
    }

    const buttonType = type ?? "button";
    if (!enabled) {
      return (
        <button
          {...rest}
          type={buttonType}
          ref={ref as React.Ref<HTMLButtonElement>}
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
        ref={ref as React.Ref<HTMLButtonElement>}
        className={className}
        style={{ ...style, x, y }}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        {children}
      </motion.button>
    );
  }
);
