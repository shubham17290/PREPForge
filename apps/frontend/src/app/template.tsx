import type { ReactNode } from "react";

// Route-change fade. Pure CSS (no JS dependency): content is visible as soon
// as the stylesheet applies, never hidden behind hydration, and the
// prefers-reduced-motion rule in globals.css disables it.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="animate-route-in">{children}</div>;
}
