// src/components/pyq/BookmarkButton.tsx
"use client";
import { motion, useReducedMotion } from "framer-motion";

export function BookmarkButton({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.button
      onClick={onToggle}
      aria-pressed={active}
      animate={{ scale: !reduced && active ? [1, 1.15, 1] : 1 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      whileTap={reduced ? undefined : { scale: 0.94 }}
      className="rounded-md2 p-2 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink aria-pressed:text-ink"
    >
      {/* your existing bookmark icon, conditionally styled by `active` */}
    </motion.button>
  );
}
