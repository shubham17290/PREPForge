"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type ElementType,
  type ReactNode,
  type Ref,
} from "react";
import { useRevealOnScroll } from "./RevealOnScroll";

// -----------------------------------------------------------------------------
// useMergeRefs
// Merges multiple refs (callback and/or RefObject) into one stable callback.
// -----------------------------------------------------------------------------

function useMergeRefs<T>(
  ...refs: ReadonlyArray<Ref<T> | null | undefined>
): (node: T | null) => void {
  const refsRef = useRef(refs);

  // Keep latest refs after every render — no mutation during render (React 19).
  useEffect(() => {
    refsRef.current = refs;
  });

  return useCallback((node: T | null) => {
    for (const ref of refsRef.current) {
      if (ref == null) continue;
      if (typeof ref === "function") {
        ref(node);
      } else {
        (ref as { current: T | null }).current = node;
      }
    }
  }, []);
}

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface AnimatedSectionProps extends Omit<
  ComponentPropsWithoutRef<"section">,
  "children"
> {
  readonly children: ReactNode;

  /** Delay before the reveal starts, in milliseconds. */
  readonly delay?: number;

  /** Vertical offset in pixels used during the reveal. */
  readonly y?: number;

  /** Reveal only the first time the element enters the viewport. */
  readonly once?: boolean;

  /** HTML element to render. Defaults to "section". */
  readonly as?: ElementType;
}

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export const AnimatedSection = forwardRef<HTMLElement, AnimatedSectionProps>(
  function AnimatedSection(
    { children, delay, y, once, as: Component = "section", className, style, ...rest },
    forwardedRef
  ) {
    const { ref: revealRef, style: revealStyle } = useRevealOnScroll<HTMLElement>({
      delay,
      y,
      once,
    });

    const mergedRef = useMergeRefs<HTMLElement>(revealRef, forwardedRef);

    return (
      <Component
        {...rest}
        ref={mergedRef}
        className={className}
        style={{ ...revealStyle, ...style }}
      >
        {children}
      </Component>
    );
  }
);

AnimatedSection.displayName = "AnimatedSection";
