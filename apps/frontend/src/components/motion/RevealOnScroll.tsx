"use client";

// ANM-1 3.4 — RevealOnScroll: opacity + translate reveal on IntersectionObserver
// entry (once=true by default). SSR-first: content is visible in the markup.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const DEFAULT_DELAY = 0;
const DEFAULT_Y = 20;
const DURATION_MS = 500;
const ROOT_MARGIN = "0px 0px -10% 0px";
/** ease-out-expo — snappier, premium feel vs. plain `ease-out`. */
const EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface RevealOnScrollProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  readonly children: ReactNode;
  /** Stagger delay before the reveal transition starts, in ms. Default 0. */
  readonly delay?: number;
  /** Initial translateY offset in px. Default 20. */
  readonly y?: number;
  /** Reveal only the first time the element enters the viewport. Default true. */
  readonly once?: boolean;
}

interface RevealOptions {
  readonly delay?: number;
  readonly y?: number;
  readonly once?: boolean;
}

interface RevealResult<T extends HTMLElement> {
  readonly ref: RefObject<T | null>;
  readonly style: CSSProperties;
}

// -----------------------------------------------------------------------------
// Hook — shared reveal engine (also consumed by AnimatedSection)
// -----------------------------------------------------------------------------

/**
 * Shared reveal engine (used by RevealOnScroll + AnimatedSection).
 *
 * Contract:
 * - SSR / first paint: content VISIBLE (never opacity:0 in HTML) → no flash,
 *   reduced-motion first paint shows full content by construction.
 * - Motion enabled + element below the fold at mount → hide (offscreen, so the
 *   hide is invisible), observe, reveal with a 500ms ease-out transition.
 * - Reduced motion at render time forces visible — cannot get stuck hidden.
 */
export function useRevealOnScroll<T extends HTMLElement>({
  delay = DEFAULT_DELAY,
  y = DEFAULT_Y,
  once = true,
}: RevealOptions = {}): RevealResult<T> {
  const reduced = useReducedMotion();
  const ref = useRef<T>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (reduced) return;

    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    // Already in view at mount → never hide (avoids a flash of animated state).
    const rect = el.getBoundingClientRect();
    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < viewportHeight && rect.bottom > 0) return;

    setHidden(true);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHidden(false);
            if (once) observer.disconnect();
          } else if (!once) {
            setHidden(true);
          }
        }
      },
      { rootMargin: ROOT_MARGIN },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced, once]);

  const visible = reduced || !hidden;

  const style: CSSProperties = {
    opacity: visible ? 1 : 0,
    transform: visible ? "none" : `translateY(${y}px)`,
    transition: reduced
      ? undefined
      : `opacity ${DURATION_MS}ms ${EASING} ${delay}ms, transform ${DURATION_MS}ms ${EASING} ${delay}ms`,
    willChange: visible ? undefined : "opacity, transform",
  };

  return { ref, style };
}

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export function RevealOnScroll({
  children,
  delay,
  y,
  once,
  className,
  style,
  ...rest
}: RevealOnScrollProps) {
  const { ref, style: revealStyle } = useRevealOnScroll<HTMLDivElement>({
    delay,
    y,
    once,
  });

  // Reveal styles win on conflicts — they own opacity/transform/transition.
  return (
    <div
      {...rest}
      ref={ref}
      className={className}
      style={{ ...style, ...revealStyle }}
    >
      {children}
    </div>
  );
}

RevealOnScroll.displayName = "RevealOnScroll";
