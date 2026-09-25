// -----------------------------------------------------------------------------
// ANM-1 3.8 — Motion primitives barrel.
// Single public API surface for animation components + supporting hooks.
//
// Import from `@/components/motion` rather than deep file paths.
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Components — visual animation primitives
// -----------------------------------------------------------------------------

/** Pointer-following button with magnetic pull effect (md+ / hover devices). */
export { MagneticButton } from "./MagneticButton";
export type { MagneticButtonProps } from "./MagneticButton";

/** Amber radial glow that trails the cursor (md+ / hover devices). */
export { CursorGlow } from "./CursorGlow";
export type { CursorGlowProps } from "./CursorGlow";

/** Reveals children when scrolled into the viewport. */
export { RevealOnScroll } from "./RevealOnScroll";
export type { RevealOnScrollProps } from "./RevealOnScroll";

/** RevealOnScroll semantics applied to any HTML element via `as`. */
export { AnimatedSection } from "./AnimatedSection";
export type { AnimatedSectionProps } from "./AnimatedSection";

/** 3D tilt effect on pointer hover. */
export { TiltCard } from "./TiltCard";
export type { TiltCardProps } from "./TiltCard";

/** One-shot numeric count-up animation. */
export { AnimatedCounter } from "./AnimatedCounter";
export type { AnimatedCounterProps } from "./AnimatedCounter";

// -----------------------------------------------------------------------------
// Hooks — supporting utilities
// -----------------------------------------------------------------------------

/** True when the user prefers reduced motion (WCAG 2.3.3). */
export { useReducedMotion } from "@/hooks/use-reduced-motion";

/** True on hover-capable viewports at md+ breakpoint. */
export { useDesktopHoverCapable } from "./use-desktop-hover";

/** Returns a value that only updates after the component has mounted. */
export { useMountValue } from "./useMountValue";
