"use client";
// ANM-1 3.3 (optional wrapper) — AnimatedSection: RevealOnScroll semantics on a <section>.
import { useRevealOnScroll } from "./RevealOnScroll";

export interface AnimatedSectionProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  once?: boolean;
}

export function AnimatedSection({ children, delay, y, once, className, style, ...rest }: AnimatedSectionProps) {
  const { ref, style: revealStyle } = useRevealOnScroll<HTMLElement>({ delay, y, once });
  return (
    <section {...rest} ref={ref} className={className} style={{ ...style, ...revealStyle }}>
      {children}
    </section>
  );
}
