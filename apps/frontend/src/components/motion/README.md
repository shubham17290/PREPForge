This directory is a presentation-only layer: children + presentational props, nothing else.
It may not contain business logic, data fetching, auth, or state management.
It must be removable without breaking the app — if Framer Motion disappears, pages still render.
Reduced-motion contract: content is visible at its final state on first paint (no hidden-then-fade).
Callers pass children; primitives own motion, capability gating, and aria-*/data-* forwarding only.
Bundle: Framer Motion adds ~37 KB gzip, code-split to the landing route only.
Do not import this layer from feature pages — it is intentionally landing-scoped for now.
