// src/components/landing/Hero.tsx  (illustrative — keep your markup)
"use client";
import { motion } from "framer-motion";
import { AmbientBackground } from "@/components/motion/AmbientBackground";
import { CursorGlow } from "@/components/motion/CursorGlow";
import { MagneticButton } from "@/components/motion/MagneticButton";
import { useMotionCtx } from "@/components/motion/MotionProvider";
import { DURATION, EASE_OUT_EXPO } from "@/lib/motion/presets";

const container = {
  hidden: {},
  visible: { transition: { delayChildren: 0.05, staggerChildren: 0.09 } },
};
const item = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATION.reveal, ease: EASE_OUT_EXPO },
  },
};

export function Hero() {
  const { reducedMotion } = useMotionCtx();
  const animate = reducedMotion ? undefined : "visible";

  return (
    <section className="relative isolate mx-auto max-w-6xl overflow-hidden px-6 pb-24 pt-28">
      <AmbientBackground />
      <CursorGlow />
      <motion.div variants={container} initial="hidden" animate={animate}>
        <motion.span
          variants={item}
          className="inline-flex items-center rounded-full border border-amber-500/25 bg-amber-500/5 px-3 py-1 text-xs font-medium tracking-wide text-amber-300/90"
        >
          Built for GATE CS &amp; IT
        </motion.span>

        <motion.h1
          variants={item}
          className="mt-6 text-5xl font-semibold tracking-tight text-white md:text-6xl"
        >
          Practice smarter.
          <br />
          <span className="text-amber-400">Crack GATE.</span>
        </motion.h1>

        <motion.p
          variants={item}
          className="mt-6 max-w-xl text-lg text-white/65"
        >
          Structured PYQs, subject-wise analytics, and a study system that
          actually tells you what to fix next.
        </motion.p>

        <motion.div
          variants={item}
          className="mt-8 flex flex-wrap items-center gap-4"
        >
          <MagneticButton
            className="group inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-black transition-colors duration-200 hover:bg-amber-400"
            onClick={() => {
              /* existing handler */
            }}
          >
            Start practicing
            <span className="transition-transform duration-200 group-hover:translate-x-0.5">
              →
            </span>
          </MagneticButton>

          <button className="rounded-lg border border-white/10 px-5 py-3 text-sm font-medium text-white/80 transition duration-200 hover:-translate-y-[2px] hover:border-white/20 hover:bg-white/[0.04]">
            Create free account
          </button>
        </motion.div>
      </motion.div>
    </section>
  );
}
