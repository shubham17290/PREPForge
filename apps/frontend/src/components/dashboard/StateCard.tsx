// src/components/dashboard/StatCard.tsx  (illustrative)
"use client";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { StaggerItem } from "@/components/motion/Stagger";
import { ProgressBar } from "@/components/motion/progressBar";

type Props = {
  label: string;
  value: number;
  suffix?: string;
  progress?: number;
};

/** 40% intensity: short count-up + gentle fill; SSR renders final layout, animates post-mount. */
export function StatCard({ label, value, suffix, progress }: Props) {
  return (
    <StaggerItem>
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 transition-colors duration-200 hover:border-white/[0.14]">
        <p className="text-xs uppercase tracking-wide text-white/45">{label}</p>
        <p className="mt-2 text-3xl font-semibold text-white">
          <AnimatedCounter to={value} suffix={suffix} duration={0.7} />
        </p>
        {typeof progress === "number" && (
          <ProgressBar className="mt-4" value={progress} />
        )}
      </div>
    </StaggerItem>
  );
}
