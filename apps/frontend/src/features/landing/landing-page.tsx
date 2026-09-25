"use client";
// PG-STD-02 — PREPForge landing: forge-accent hero + subject preview grid (guest sees counts only).
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { subjectsService } from "@/services";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { BRAND } from "@/lib/brand";
import { CursorGlow, MagneticButton, RevealOnScroll, TiltCard } from "@/components/motion";

const FEATURES = [
  { title: "Real previous-year papers", desc: "GATE CS &amp; IT PYQs, organised by subject, topic, year and difficulty." },
  { title: "Instant grading", desc: "MCQ, MSQ and NAT answers graded against the canonical answer key the moment you submit." },
  { title: "Weak-topic radar", desc: "Accuracy per subject and topic, so your next study session is always targeted." },
  { title: "Bookmarks &amp; mistakes", desc: "Star questions for later review and replay your mistakes in a dedicated session." },
];

const HERO_ENTRANCE_CSS = `
@keyframes prepforge-hero-enter {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: no-preference) {
  .hero-enter { animation: prepforge-hero-enter 600ms ease-out both; }
  .hero-enter-0 { animation-delay: 0ms; }
  .hero-enter-1 { animation-delay: 120ms; }
  .hero-enter-2 { animation-delay: 240ms; }
  .hero-enter-3 { animation-delay: 360ms; }
  .hero-enter-4 { animation-delay: 480ms; }
}
`;

export function LandingPage() {
  const { data, loading, error, retry } = useApi(() => subjectsService.list(), []);
  const { status } = useAuth();

  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-8">
      <style dangerouslySetInnerHTML={{ __html: HERO_ENTRANCE_CSS }} />
      <section className="relative isolate overflow-hidden rounded-lg2 border border-line bg-gradient-to-br from-[color:var(--accent-soft)] via-surface to-[color:var(--primary-soft)] p-8 text-center sm:p-14">
        <CursorGlow />
        <div aria-hidden="true" className="bg-hero-ambient pointer-events-none absolute inset-0 -z-10" />
        <div aria-hidden="true" className="bg-hex-grid-landing pointer-events-none absolute inset-0 -z-10" />
        <div className="mx-auto max-w-3xl">
          <p className="hero-enter hero-enter-0 text-xs font-semibold uppercase tracking-widest text-[color:var(--accent-ink)]">
            PREPForge · GATE CS &amp; IT
          </p>
          <h1 className="hero-enter hero-enter-1 mt-2 text-3xl font-bold leading-tight text-ink sm:text-4xl">
            Forge your GATE CS &amp; IT prep with real previous-year questions
          </h1>
          <p className="hero-enter hero-enter-2 mx-auto mt-3 max-w-xl text-muted">
            Practice subject-wise and year-wise PYQs with instant grading, detailed explanations,
            and weak-topic insights that tell you exactly what to study next.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <div className="hero-enter hero-enter-3">
              <MagneticButton
                as="a"
                href="/practice"
                tabIndex={status === "authenticated" ? 0 : -1}
                maxOffset={6}
                className="group touch-target inline-flex w-full items-center justify-center gap-2 rounded-md2 font-medium transition-colors disabled:cursor-not-allowed bg-primary text-fill-ink hover:bg-[color:var(--primary-strong)] disabled:bg-primary-soft disabled:text-muted focus-visible:shadow-glow hover:shadow-glow h-12 px-6 text-base sm:w-auto"
              >
                <span className="inline-flex items-center gap-2 transition-transform duration-200 group-hover:scale-[1.02]">
                  <span>Start practicing</span>
                  <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-[3px]">
                    →
                  </span>
                </span>
              </MagneticButton>
            </div>
            <div className="hero-enter hero-enter-4">
              <Link href="/register" tabIndex={status === "authenticated" ? 0 : -1}>
                <Button
                  size="lg"
                  variant="secondary"
                  className="hover:-translate-y-0.5 hover:bg-[color:var(--accent-soft)]"
                  style={{ transition: "transform 250ms ease, border-color 250ms ease, background-color 250ms ease" }}
                >
                  Create free account
                </Button>
              </Link>
            </div>
          </div>
          {status === "guest" && (
            <p className="mt-3 text-xs text-muted">
              Trial runs in the browser — create an account to save progress.
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="features-heading" className="mt-14">
        <RevealOnScroll y={20}>
          <h2 id="features-heading" className="text-center text-xl font-semibold">Why PREPForge</h2>
        </RevealOnScroll>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature, index) => (
            <RevealOnScroll key={feature.title} delay={index * 100} className="h-full">
              <TiltCard maxTilt={2.5} className="group h-full">
                <Card className="h-full transition-[transform,border-color,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:border-muted group-hover:shadow-glow">
                  <h3 className="font-semibold text-[color:var(--accent)]">{feature.title}</h3>
                  <p className="mt-1 text-sm text-muted">{feature.desc}</p>
                </Card>
              </TiltCard>
            </RevealOnScroll>
          ))}
        </div>
      </section>

      <section aria-labelledby="subjects-heading" className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <RevealOnScroll y={20}>
            <h2 id="subjects-heading" className="text-xl font-semibold">GATE CS &amp; IT subjects</h2>
          </RevealOnScroll>
          {status === "authenticated" && (
            <Link href="/subjects" className="text-sm font-medium text-[color:var(--accent)] hover:underline">
              Browse all subjects →
            </Link>
          )}
        </div>
        {loading ? (
          <div className="mt-4"><SkeletonList rows={3} /></div>
        ) : error ? (
          <div className="mt-4"><ErrorState error={error} retry={retry} /></div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.items ?? []).map((subject, index) => (
              <RevealOnScroll key={subject.id} delay={Math.min(index, 3) * 100} className="h-full">
                <Card className="flex h-full flex-col justify-between">
                  <div>
                    <h3 className="font-semibold">{subject.name}</h3>
                    <p className="mt-1 text-sm text-muted">
                      {subject.questions_count} questions · {subject.topics_count} topics
                    </p>
                  </div>
                  {status === "authenticated" ? (
                    <Link
                      href={`/subjects/${subject.id}/topics`}
                      className="mt-4 inline-flex touch-target items-center font-medium text-[color:var(--accent)]"
                    >
                      Browse topics →
                    </Link>
                  ) : (
                    <p className="mt-4 text-xs text-muted">Log in to practice this subject</p>
                  )}
                </Card>
              </RevealOnScroll>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="col-span-full rounded-md2 border border-dashed border-line p-8 text-center text-muted">
                No subjects published yet — check back soon.
              </p>
            )}
          </div>
        )}
      </section>

      <footer className="mt-16 border-t border-line pt-6 text-center text-xs text-muted">
        {BRAND.name} · GATE CS &amp; IT PYQ Practice Platform · Built for aspirants, by aspirants.
      </footer>
    </div>
  );
}