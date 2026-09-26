// src/components/motion/Stagger.tsx
"use client";
import { motion, type Variants } from "framer-motion";
import type { ReactNode } from "react";
import { useMotionCtx } from "./MotionProvider";
import { DURATION, EASE_OUT_EXPO, STAGGER } from "@/lib/motion/presets";

type StaggerProps = {
  children: ReactNode;
  className?: string;
  delayChildren?: number;
  staggerChildren?: number;
  once?: boolean;
  amount?: number;
};

export function Stagger({
  children,
  className,
  delayChildren = 0.04,
  staggerChildren = STAGGER.base,
  once = true,
  amount = 0.18,
}: StaggerProps) {
  const { reducedMotion } = useMotionCtx();

  if (reducedMotion) return <div className={className}>{children}</div>;

  const container: Variants = {
    hidden: {},
    visible: { transition: { delayChildren, staggerChildren } },
  };

  return (
    <motion.div
      className={className}
      variants={container}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount }}
    >
      {children}
    </motion.div>
  );
}

type StaggerItemProps = {
  children: ReactNode;
  className?: string;
  y?: number;
  duration?: number;
};

export function StaggerItem({
  children,
  className,
  y = 14,
  duration = DURATION.reveal,
}: StaggerItemProps) {
  const { reducedMotion } = useMotionCtx();

  if (reducedMotion) return <div className={className}>{children}</div>;

  const item: Variants = {
    hidden: { opacity: 0, y },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration, ease: EASE_OUT_EXPO },
    },
  };

  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}
