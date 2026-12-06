// src/components/pyq/AnswerOption.tsx  (illustrative)
"use client";
import { motion, useReducedMotion } from "framer-motion";
import { EASE_OUT_EXPO } from "@/lib/motion/presets";

type State = "idle" | "selected" | "correct" | "wrong";

type Props = {
  label: string;
  text: string;
  state: State;
  onClick: () => void;
};

const ring: Record<State, string> = {
  idle: "border-line bg-surface hover:border-line-strong hover:bg-surface-2",
  selected: "border-primary bg-surface-3",
  correct: "border-success/60 bg-success-soft",
  wrong: "border-danger/60 bg-danger-soft",
};

export function AnswerOption({ label, text, state, onClick }: Props) {
  const reduced = useReducedMotion();
  return (
    <motion.button
      onClick={onClick}
      animate={
        reduced
          ? { x: 0, scale: 1 }
          : state === "correct"
            ? { x: 0, scale: [1, 1.015, 1] } // subtle, in-place
            : state === "wrong"
              ? { x: [0, -3, 2, 0], scale: 1 } // tiny, in-place
              : { x: 0, scale: 1 }
      }
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
      className={`flex w-full items-start gap-3 rounded-lg border p-4 text-left text-sm transition-colors duration-200 ${ring[state]}`}
    >
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line text-xs font-medium text-secondary">
        {label}
      </span>
      <span className="text-ink">{text}</span>
    </motion.button>
  );
}
