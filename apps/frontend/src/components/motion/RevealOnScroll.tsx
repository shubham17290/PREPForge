// src/components/motion/RevealOnScroll.tsx
"use client";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Reveal } from "./Reveal";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { EASE_OUT_EXPO } from "@/lib/motion/presets";

/**
 * Backward-compatible alias for `<Reveal>`.
 * Prefer importing `<Reveal>` in new code.
 */
export type RevealOnScrollProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** seconds */
  delay?: number;
  /** px offset, keep small (8–20) */
  y?: number;
  /** seconds */
  duration?: number;
  once?: boolean;
  amount?: number;
};

export function RevealOnScroll(props: RevealOnScrollProps) {
  return <Reveal {...props} />;
}

export interface UseRevealOnScrollOptions {
  /** Delay before the reveal starts, in milliseconds. */
  delay?: number;
  /** Vertical offset in pixels used during the reveal. */
  y?: number;
  /** Reveal only the first time the element enters the viewport. */
  once?: boolean;
  /** IntersectionObserver threshold (0 to 1). Defaults to 0.15. */
  threshold?: number;
}

export interface UseRevealOnScrollReturn<T extends HTMLElement> {
  ref: RefObject<T | null>;
  style: CSSProperties;
  isVisible: boolean;
}

/**
 * Hook providing CSS-transition reveal semantics on any ref'd HTML element.
 * Respects `prefers-reduced-motion` (instantly visible, no transition).
 * SSR-safe: visible defaults to false on server, elements reveal on mount/scroll.
 */
export function useRevealOnScroll<T extends HTMLElement = HTMLElement>(
  options: UseRevealOnScrollOptions = {}
): UseRevealOnScrollReturn<T> {
  const { delay = 0, y = 16, once = true, threshold = 0.15 } = options;
  const ref = useRef<T | null>(null);
  const reducedMotion = useReducedMotion();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          if (once) observer.disconnect();
        } else if (!once) {
          setIsVisible(false);
        }
      },
      { threshold }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [once, threshold, reducedMotion]);

  const effectiveVisible = reducedMotion || isVisible;

  const style: CSSProperties = reducedMotion
    ? {}
    : {
        opacity: effectiveVisible ? 1 : 0,
        transform: effectiveVisible ? "translateY(0)" : `translateY(${y}px)`,
        transitionProperty: "opacity, transform",
        transitionDuration: "500ms",
        transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        transitionDelay: `${delay}ms`,
        willChange: effectiveVisible ? "auto" : "opacity, transform",
      };

  return { ref, style, isVisible: effectiveVisible };
}
