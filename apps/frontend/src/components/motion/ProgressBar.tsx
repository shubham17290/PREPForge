// src/components/motion/ProgressBar.tsx
"use client";
import { motion } from "framer-motion";
import { useMotionCtx } from "./MotionProvider";
import { DURATION, EASE_OUT_EXPO } from "@/lib/motion/presets";

export type ProgressBarProps = {
  value: number;
  max?: number;
  className?: string;
  barClassName?: string;
};

export function ProgressBar({
  value,
  max = 100,
  className,
  barClassName,
}: ProgressBarProps) {
  const { reducedMotion } = useMotionCtx();
  const pct = Math.max(0, Math.min(1, value / max));

  return (
    <div className={className}>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        <motion.div
          className={
            barClassName ??
            "h-full w-full origin-left rounded-full bg-gradient-to-r from-amber-500 to-amber-300"
          }
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: pct }}
          viewport={{ once: true, amount: 0.4 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { duration: DURATION.slow, ease: EASE_OUT_EXPO }
          }
          style={{ originX: 0 }}
        />
      </div>
    </div>
  );
}
