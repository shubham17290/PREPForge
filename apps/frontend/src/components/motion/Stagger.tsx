// src/components/motion/Stagger.tsx
"use client";
import { motion, type Variants } from "framer-motion";
import type { AriaRole, CSSProperties, ReactNode } from "react";
import { useMotionCtx } from "./MotionProvider";
import { DURATION, EASE_OUT_EXPO, STAGGER } from "@/lib/motion/presets";

export type StaggerProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  role?: AriaRole;
  /** seconds */
  delayChildren?: number;
  /** seconds */
  staggerChildren?: number;
  once?: boolean;
  amount?: number;
};

const containerVariants: Variants = {
  hidden: {},
  visible: (custom: { delayChildren: number; staggerChildren: number }) => ({
    transition: {
      delayChildren: custom.delayChildren,
      staggerChildren: custom.staggerChildren,
    },
  }),
};

export function Stagger({
  children,
  className,
  style,
  role,
  delayChildren = 0.04,
  staggerChildren = STAGGER.base,
  once = true,
  amount = 0.18,
}: StaggerProps) {
  const { reducedMotion } = useMotionCtx();

  if (reducedMotion) {
    return (
      <div className={className} style={style} role={role}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      role={role}
      variants={containerVariants}
      custom={{ delayChildren, staggerChildren }}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount }}
    >
      {children}
    </motion.div>
  );
}

export type StaggerItemProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  role?: AriaRole;
  /** px offset, keep small (8–20) */
  y?: number;
  /** seconds */
  duration?: number;
};

const itemVariants: Variants = {
  hidden: (custom: { y: number; duration: number }) => ({
    opacity: 0,
    y: custom.y,
  }),
  visible: (custom: { y: number; duration: number }) => ({
    opacity: 1,
    y: 0,
    transition: { duration: custom.duration, ease: EASE_OUT_EXPO },
  }),
};

export function StaggerItem({
  children,
  className,
  style,
  role,
  y = 14,
  duration = DURATION.reveal,
}: StaggerItemProps) {
  const { reducedMotion } = useMotionCtx();

  if (reducedMotion) {
    return (
      <div className={className} style={style} role={role}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      role={role}
      variants={itemVariants}
      custom={{ y, duration }}
    >
      {children}
    </motion.div>
  );
}
