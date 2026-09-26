// src/components/pyq/BookmarkButton.tsx
"use client";
import { motion } from "framer-motion";

export function BookmarkButton({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <motion.button
      onClick={onToggle}
      aria-pressed={active}
      animate={{ scale: active ? [1, 1.15, 1] : 1 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="rounded-md p-2 text-white/60 transition-colors duration-200 hover:bg-white/[0.05] hover:text-amber-400"
    >
      {/* your existing bookmark icon, conditionally styled by `active` */}
    </motion.button>
  );
}
