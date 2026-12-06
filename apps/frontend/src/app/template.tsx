import type { ReactNode } from "react";

// Pure-CSS route enter transition. Keeps framer-motion out of the root client
// bundle entirely (no active route needs it) and respects reduced motion in CSS.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="route-enter">{children}</div>;
}
