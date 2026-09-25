"use client";
// ANM-1 3.4 — RevealOnScroll: opacity+translate reveal on IntersectionObserver entry (once default).
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

export interface RevealOnScrollProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  /** Stagger delay before the reveal transition starts, in ms. */
  delay?: number;
  /** Initial translateY offset in px. Default 20. */
  y?: number;
  /** Reveal only the first time the element enters the viewport. Default true. */
  once?: boolean;
}

interface RevealOptions {
  delay?: number;
  y?: number;
  once?: boolean;
}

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
  delay = 0,
  y = 20,
  once = true,
}: RevealOptions = {}) {
  const reduced = useReducedMotion();
  const ref = useRef<T>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (reduced) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Already in view at mount → never hide (D6: no flash of animated state).
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;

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
      { rootMargin: "0px 0px -10% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced, once]);

  const visible = reduced || !hidden;
  const style: React.CSSProperties = {
    opacity: visible ? 1 : 0,
    transform: visible ? "none" : `translateY(${y}px)`,
    transition: reduced
      ? undefined
      : `opacity 500ms ease-out ${delay}ms, transform 500ms ease-out ${delay}ms`,
  };

  return { ref, style };
}

export function RevealOnScroll({ children, delay, y, once, className, style, ...rest }: RevealOnScrollProps) {
  const { ref, style: revealStyle } = useRevealOnScroll<HTMLDivElement>({ delay, y, once });
  return (
    <div {...rest} ref={ref} className={className} style={{ ...style, ...revealStyle }}>
      {children}
    </div>
  );
}
