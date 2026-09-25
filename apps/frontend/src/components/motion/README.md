# `components/motion`

A **presentation-only** animation layer: children + presentational props, nothing else.

It owns motion, capability gating, and `aria-*` / `data-*` forwarding. It does **not** own business logic, data fetching, auth, or state management.

> **Rule of thumb:** if Framer Motion disappears tomorrow, pages must still render correctly — degraded, but never broken.

---

## Contract

Every primitive in this folder guarantees the following:

| Guarantee                      | Meaning                                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SSR-safe markup**            | Content is present and visible in the server-rendered HTML. No `opacity: 0` in markup that only JS can flip.                                                                            |
| **Reduced-motion first paint** | With `prefers-reduced-motion: reduce`, content renders at its **final** state on the very first paint — never hidden, never animated.                                                   |
| **Capability gating**          | Pointer-tracking effects (tilt, magnetic pull, cursor glow) activate only on `hover: hover` + `pointer: fine` + `min-width: 768px`. Touch users and small screens get static fallbacks. |
| **Forwarded props**            | Standard HTML attributes (`aria-*`, `data-*`, `id`, `className`, `style`) pass through to the root element.                                                                             |
| **Ref forwarding**             | All animated components forward refs to the underlying DOM node (or the wrapper, in the case of polymorphic ones).                                                                      |
| **No layout thrash**           | Only GPU-friendly properties are animated: `transform` and `opacity`. `width`, `height`, `top`, `left` are never transitioned.                                                          |

---

## Contents

### Components

| Export            | Purpose                                                                  | Gate                       |
| ----------------- | ------------------------------------------------------------------------ | -------------------------- |
| `MagneticButton`  | Pointer-attracted translate (max 6px), polymorphic `as="button" \| "a"`. | Desktop + hover + !reduced |
| `CursorGlow`      | Amber radial glow trailing the pointer.                                  | Desktop + hover + !reduced |
| `RevealOnScroll`  | Opacity + translate reveal on IntersectionObserver entry.                | !reduced                   |
| `AnimatedSection` | `RevealOnScroll` semantics on any HTML element via `as`.                 | !reduced                   |
| `TiltCard`        | Pointer-following 3D tilt (max 2.5°).                                    | Desktop + hover + !reduced |
| `AnimatedCounter` | One-shot numeric count-up on mount.                                      | !reduced                   |

### Hooks

| Export                   | Purpose                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `useReducedMotion`       | WCAG 2.3.3 — true when the user prefers reduced motion.                                            |
| `useDesktopHoverCapable` | True only on hover-capable desktop viewports (≥768px). SSR-safe (returns `false` until hydration). |
| `useMountValue`          | SSR-safe 0 → final value after mount, for CSS-transition-driven animations.                        |

---

## Usage

Import from the barrel — **do not** import deep file paths.

```tsx
import {
  AnimatedCounter,
  AnimatedSection,
  CursorGlow,
  MagneticButton,
  RevealOnScroll,
  TiltCard,
} from "@/components/motion";
```
