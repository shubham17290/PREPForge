// src/components/motion/Reveal.tsx
"use client";
import { motion } from "framer-motion";
import type { CSSProperties, ReactNode } from "react";
import { useMotionCtx } from "./MotionProvider";
import { DURATION, EASE_OUT_EXPO } from "@/lib/motion/presets";

export type RevealProps = {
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

export function Reveal({
  children,
  className,
  style,
  delay = 0,
  y = 16,
  duration = DURATION.reveal,
  once = true,
  amount = 0.2,
}: RevealProps) {
  const { reducedMotion } = useMotionCtx();

  if (reducedMotion) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, amount }}
      transition={{ duration, delay, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}
