"use client";
// PREPForge landing — premium split hero, live syllabus counts, bento features.
import Link from "next/link";
import { useMemo } from "react";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { subjectsService } from "@/services";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { BRAND } from "@/lib/brand";
import { RevealOnScroll } from "@/components/motion";
import { cn } from "@/lib/utils";

const FEATURES: Array<{
  icon: IconName;
  title: string;
  desc: string;
  accent: string;
  wide?: boolean;
}> = [
  {
    icon: "shield",
    title: "Authentic GATE marking",
    desc: "MCQ 1/3rd and 2/3rd negative marking, all-or-nothing MSQ, and tolerance-aware NAT — identical to the real exam.",
    accent: "border-primary/20 bg-primary-soft text-primary",
    wide: true,
  },
  {
    icon: "target",
    title: "Weak-topic radar",
    desc: "Pinpoint accuracy dips per subject and topic, then launch a targeted drill in one click.",
    accent: "border-iris/25 bg-iris-soft text-iris",
  },
  {
    icon: "mistakes",
    title: "Mistake recovery loop",
    desc: "Missed questions flow into your mistake notebook automatically — cleared once you master them.",
    accent: "border-danger/25 bg-danger-soft text-danger",
  },
  {
    icon: "clock",
    title: "Exam-realistic timed mode",
    desc: "Countdown auto-submit, answer palette, and mark-for-review flags. Verdicts stay sealed until you finish.",
    accent: "border-forge/25 bg-forge-soft text-forge",
    wide: true,
  },
];

const STEPS = [
  {
    step: "01",
    title: "Pick your battlefield",
    desc: "Choose a topic drill, full-subject mix, or mistake recovery set — timed or self-paced.",
  },
  {
    step: "02",
    title: "Solve under real rules",
    desc: "Navigate with the question palette, flag tricky items, and save personal notes as you go.",
  },
  {
    step: "03",
    title: "Close the loop",
    desc: "Review per-question explanations, net score breakdowns, and 12-week accuracy trends.",
  },
];

export function LandingPage() {
  const { data, initialLoading, error, retry } = useApi(() => subjectsService.list(), []);
  const { status } = useAuth();
  const authenticated = status === "authenticated";
  const primaryHref = authenticated ? "/practice" : "/register?next=/practice";

  const totals = useMemo(() => {
    const items = data?.items ?? [];
    return {
      subjects: items.length,
      topics: items.reduce((sum, s) => sum + (s.topics_count ?? 0), 0),
      questions: items.reduce((sum, s) => sum + (s.questions_count ?? 0), 0),
    };
  }, [data]);

  return (
    <div className="relative overflow-x-clip">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative isolate">
        <div className="bg-hero-ambient pointer-events-none absolute inset-0 -z-10" />
        <div className="bg-grid-fine pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />

        <div className="mx-auto grid max-w-content items-center gap-12 px-4 pb-16 pt-12 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:pb-24 lg:pt-20">
          <RevealOnScroll y={16}>
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary-soft px-3.5 py-1.5 text-xs font-semibold text-accent-ink">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                </span>
                Precision prep for GATE CS &amp; IT
              </span>

              <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
                Forge your{" "}
                <span className="text-gradient-brand">GATE CS &amp; IT</span>{" "}
                rank with deliberate practice.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Topic-wise previous-year questions, official negative marking,
                sealed timed mocks, and weak-topic analytics that tell you exactly
                what to study next.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href={primaryHref}
                  className={cn(buttonVariants({ size: "lg", variant: "primary" }), "group w-full sm:w-auto")}
                >
                  {authenticated ? "Start practicing" : "Start practicing free"}
                  <Icon
                    name="arrow-right"
                    size={17}
                    className="transition-transform duration-200 group-hover:translate-x-1"
                  />
                </Link>
                <Link
                  href={authenticated ? "/subjects" : "#subjects"}
                  className={cn(buttonVariants({ size: "lg", variant: "secondary" }), "w-full sm:w-auto")}
                >
                  <Icon name="subjects" size={17} />
                  Explore syllabus
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted">
                {["MCQ · MSQ · NAT", "Official −1/3 & −2/3 marking", "Instant explanations"].map(
                  (item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Icon name="check-circle" size={14} className="text-primary" />
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </div>
          </RevealOnScroll>

          <RevealOnScroll y={24} delay={0.12}>
            <ExamPreviewCard />
          </RevealOnScroll>
        </div>

        {/* Catalog metrics strip */}
        <div className="mx-auto max-w-content px-4 sm:px-8">
          <div className="grid grid-cols-2 divide-line overflow-hidden rounded-lg2 border border-line bg-surface/70 shadow-low backdrop-blur-sm sm:grid-cols-4 sm:divide-x">
            <MetricCell label="Published questions" value={totals.questions > 0 ? `${totals.questions}+` : "Growing"} />
            <MetricCell label="Syllabus topics" value={totals.topics > 0 ? String(totals.topics) : "—"} />
            <MetricCell label="Core subjects" value={totals.subjects > 0 ? String(totals.subjects) : "—"} />
            <MetricCell label="Question formats" value="MCQ · MSQ · NAT" small />
          </div>
        </div>
      </section>

      {/* ── Features (bento) ─────────────────────────────────────────────── */}
      <section id="features" aria-labelledby="features-heading" className="mx-auto max-w-content scroll-mt-24 px-4 py-20 sm:px-8">
        <RevealOnScroll y={16}>
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Built for rank improvement</p>
            <h2 id="features-heading" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Everything between &ldquo;studied&rdquo; and &ldquo;scored&rdquo;
            </h2>
            <p className="mt-3 text-sm text-muted sm:text-base">
              Most platforms stop at question banks. PREPForge connects solving,
              grading, diagnosis, and targeted revision into one loop.
            </p>
          </div>
        </RevealOnScroll>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <RevealOnScroll
              key={feature.title}
              delay={Math.min(index * 0.07, 0.24)}
              className={cn(feature.wide && "md:col-span-2")}
            >
              <Card interactive className="h-full">
                <span className={cn("flex h-11 w-11 items-center justify-center rounded-md2 border", feature.accent)}>
                  <Icon name={feature.icon} size={20} />
                </span>
                <h3 className="mt-4 text-base font-semibold text-ink">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{feature.desc}</p>
              </Card>
            </RevealOnScroll>
          ))}
          <RevealOnScroll delay={0.2}>
            <Card glow="forge" className="flex h-full flex-col justify-between border-forge/25">
              <div>
                <span className="flex h-11 w-11 items-center justify-center rounded-md2 border border-forge/25 bg-forge-soft text-forge">
                  <Icon name="notes" size={20} />
                </span>
                <h3 className="mt-4 text-base font-semibold">Bookmarks &amp; personal notes</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Pin tricky PYQs and attach concise revision notes right inside the session.
                </p>
              </div>
              <p className="mt-4 font-mono text-xs text-forge">Saved across every device</p>
            </Card>
          </RevealOnScroll>
        </div>
      </section>

      {/* ── Subjects ─────────────────────────────────────────────────────── */}
      <section id="subjects" aria-labelledby="subjects-heading" className="border-y border-line bg-surface/30">
        <div className="mx-auto max-w-content scroll-mt-24 px-4 py-20 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <RevealOnScroll y={16}>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Complete syllabus map</p>
                <h2 id="subjects-heading" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                  GATE CS &amp; IT subjects
                </h2>
                <p className="mt-2 text-sm text-muted">
                  Structured from core theory to high-yield application topics.
                </p>
              </div>
            </RevealOnScroll>
            <Link
              href={authenticated ? "/subjects" : "/register"}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-colors hover:text-accent-ink"
            >
              {authenticated ? "Browse all subjects" : "Create an account to unlock"}
              <Icon name="arrow-right" size={15} />
            </Link>
          </div>

          {initialLoading ? (
            <div className="mt-8"><SkeletonList rows={3} /></div>
          ) : error ? (
            <div className="mt-8"><ErrorState error={error} retry={retry} /></div>
          ) : (data?.items ?? []).length === 0 ? (
            <div className="mt-8 rounded-lg2 border border-dashed border-line-strong bg-surface/50 p-10 text-center">
              <p className="text-sm font-medium text-ink">The question bank is being forged.</p>
              <p className="mt-1 text-sm text-muted">Create your account now — new subjects appear here as they are published.</p>
            </div>
          ) : (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(data?.items ?? []).map((subject, index) => (
                <RevealOnScroll key={subject.id} delay={Math.min(index, 5) * 0.05} className="h-full">
                  <Link
                    href={authenticated ? `/subjects/${subject.id}/topics` : `/register?next=${encodeURIComponent(`/subjects/${subject.id}/topics`)}`}
                    className="group block h-full rounded-lg2 focus-visible:outline-primary"
                  >
                    <Card interactive className="flex h-full flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <span className="flex h-10 w-10 items-center justify-center rounded-md2 border border-iris/20 bg-iris-soft font-mono text-xs font-bold text-iris">
                            {subject.name.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="font-mono text-[11px] text-muted">{subject.questions_count} Qs</span>
                        </div>
                        <h3 className="mt-4 text-base font-semibold text-ink group-hover:text-accent-ink">
                          {subject.name}
                        </h3>
                        <p className="mt-1 text-xs text-muted">{subject.topics_count} topics in syllabus</p>
                      </div>
                      <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs font-semibold">
                        <span className="text-muted">
                          {subject.accuracy != null ? `Your accuracy · ${Math.round(subject.accuracy * 100)}%` : authenticated ? "Ready to drill" : "Sign in to practice"}
                        </span>
                        <Icon name="arrow-right" size={15} className="text-primary transition-transform group-hover:translate-x-1" />
                      </div>
                    </Card>
                  </Link>
                </RevealOnScroll>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Workflow ─────────────────────────────────────────────────────── */}
      <section id="workflow" aria-labelledby="workflow-heading" className="mx-auto max-w-content scroll-mt-24 px-4 py-20 sm:px-8">
        <RevealOnScroll y={16}>
          <h2 id="workflow-heading" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
            Your three-step feedback loop
          </h2>
        </RevealOnScroll>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((item, index) => (
            <RevealOnScroll key={item.step} delay={index * 0.08}>
              <div className="relative rounded-lg2 border border-line bg-surface/60 p-6">
                <span className="font-mono text-3xl font-bold text-primary/30">{item.step}</span>
                <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.desc}</p>
              </div>
            </RevealOnScroll>
          ))}
        </div>
      </section>

      {/* ── CTA band ─────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-content px-4 pb-20 sm:px-8">
        <RevealOnScroll y={16}>
          <div className="bg-hero-ambient relative overflow-hidden rounded-lg2 border border-primary/25 bg-surface p-8 text-center shadow-glow sm:p-12">
            <div className="bg-grid-fine pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Your next GATE rank starts with the next question.
              </h2>
              <p className="mt-3 text-sm text-muted sm:text-base">
                Free account. Instant grading. Zero guesswork about what to revise tonight.
              </p>
              <Link
                href={primaryHref}
                className={cn(buttonVariants({ size: "lg", variant: "forge" }), "mt-7")}
              >
                <Icon name="sparkles" size={17} />
                {authenticated ? "Launch a session" : "Create free account"}
              </Link>
            </div>
          </div>
        </RevealOnScroll>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-content flex-col items-center justify-between gap-3 px-4 py-8 text-xs text-muted sm:flex-row sm:px-8">
          <p>© {new Date().getFullYear()} {BRAND.name} · GATE CS &amp; IT PYQ Practice Platform</p>
          <p>Built for aspirants, by aspirants.</p>
        </div>
      </footer>
    </div>
  );
}

function MetricCell({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="border-line px-5 py-5 text-center max-sm:odd:border-r max-sm:[&:nth-child(-n+2)]:border-b">
      <p className={cn("font-bold tabular-nums tracking-tight text-ink", small ? "pt-1 text-base sm:text-lg" : "text-2xl sm:text-3xl")}>
        {value}
      </p>
      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
    </div>
  );
}

/** Purely illustrative UI preview — showcases the actual exam console design. */
function ExamPreviewCard() {
  return (
    <div className="relative mx-auto max-w-md lg:max-w-none">
      <div className="pointer-events-none absolute -inset-4 -z-10 rounded-[28px] bg-gradient-to-tr from-primary/15 via-transparent to-iris/15 blur-2xl" />
      <div className="overflow-hidden rounded-lg2 border border-line-strong bg-[color:var(--surface-glass-strong)] shadow-high surface-sheen backdrop-blur-xl">
        {/* Window / HUD bar */}
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-primary" />
            <span className="text-xs font-semibold text-ink">Topic drill · Operating Systems</span>
          </div>
          <span className="flex items-center gap-1.5 rounded-full border border-danger/25 bg-danger-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-danger">
            <Icon name="clock" size={12} />
            14:32
          </span>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto]">
          <div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
              <span className="rounded-full border border-info/25 bg-info-soft px-2 py-0.5 text-info">MCQ</span>
              <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-muted">CPU Scheduling</span>
              <span className="rounded-full border border-forge/25 bg-forge-soft px-2 py-0.5 text-forge">2 marks · −0.67</span>
            </div>
            <p className="mt-3 text-[13px] font-medium leading-relaxed text-ink">
              Three processes arrive at t = 0 with burst times 6, 2, and 4 ms. Under
              non-preemptive shortest-job-first scheduling, what is the average waiting time?
            </p>
            <div className="mt-3 space-y-2">
              {[
                { key: "A", text: "3.33 ms", selected: false },
                { key: "B", text: "4.00 ms", selected: true },
                { key: "C", text: "4.67 ms", selected: false },
              ].map((opt) => (
                <div
                  key={opt.key}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md2 border px-3 py-2 text-xs",
                    opt.selected
                      ? "border-success/50 bg-success-soft text-ink"
                      : "border-line bg-bg/40 text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 place-items-center rounded-full border font-mono text-[10px] font-bold",
                      opt.selected ? "border-success bg-success text-fill-ink" : "border-line-strong",
                    )}
                  >
                    {opt.selected ? <Icon name="check" size={11} /> : opt.key}
                  </span>
                  {opt.text}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-row items-end gap-3 border-t border-line pt-3 sm:w-24 sm:flex-col sm:items-stretch sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Palette</p>
            <div className="grid flex-1 grid-cols-5 gap-1.5 sm:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <span
                  key={n}
                  className={cn(
                    "grid h-7 place-items-center rounded-sm2 border font-mono text-[10px] font-semibold",
                    n === 4
                      ? "border-primary bg-primary text-fill-ink ring-2 ring-primary/30"
                      : n < 4
                        ? "border-primary/30 bg-primary-soft text-primary"
                        : n === 5
                          ? "border-forge/40 bg-forge-soft text-forge"
                          : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {n}
                </span>
              ))}
            </div>
            <div className="hidden rounded-md2 border border-line bg-bg/50 p-2.5 sm:block">
              <p className="text-[10px] text-muted">Accuracy</p>
              <p className="text-lg font-bold text-primary">78%</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line bg-bg/30 px-5 py-3">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-success">
            <Icon name="check-circle" size={13} />
            Answer saved
          </span>
          <span className="rounded-sm2 border border-white/10 px-3 py-1 text-[11px] font-semibold text-fill-ink [background:var(--gradient-primary)]">
            Next question →
          </span>
        </div>
      </div>
    </div>
  );
}
