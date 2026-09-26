// src/components/landing/FeatureGrid.tsx  (illustrative)
"use client";
import { AmbientBackground } from "@/components/motion/AmbientBackground";
import { Reveal } from "@/components/motion/Reveal";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";
import { TiltCard } from "@/components/motion/TiltCard";

const features = [
  {
    title: "10+ years of PYQs",
    body: "Every GATE CS paper, tagged and searchable.",
  },
  { title: "Weak-topic radar", body: "See exactly where your accuracy drops." },
  {
    title: "Subject analytics",
    body: "Progress, streaks, and completion at a glance.",
  },
];

export function FeatureGrid() {
  return (
    <section aria-labelledby="features-heading" className="relative isolate mt-14">
      <AmbientBackground />
      <Reveal>
        <h2 id="features-heading" className="text-center text-xl font-semibold">Why PREPForge</h2>
      </Reveal>
      <Stagger className="mt-6 grid gap-6 md:grid-cols-3">
        {features.map((f) => (
        <StaggerItem key={f.title}>
          <TiltCard className="group h-full rounded-xl border border-white/[0.08] bg-white/[0.02] p-6 transition duration-200 hover:-translate-y-1 hover:border-amber-500/25 hover:bg-white/[0.035]">
            <h3 className="text-base font-semibold text-white">{f.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-white/60">
              {f.body}
            </p>
          </TiltCard>
        </StaggerItem>
      ))}
      </Stagger>
    </section>
  );
}
