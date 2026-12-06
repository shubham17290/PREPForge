"use client";

// PREPForge landing — centered hero, live syllabus counts, clean features & workflow.
import { useMemo } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { subjectsService } from "@/services";
import { buttonVariants } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { BrandLockup, BrandMark } from "@/components/layout/brand-logo";
import { formatNumber } from "@/utils/format";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

const FEATURES: ReadonlyArray<{
  icon: IconName;
  title: string;
  desc: string;
}> = [
  {
    icon: "subjects",
    title: "Authentic PYQ bank",
    desc: "Official GATE CS & IT previous-year questions indexed by subject, topic, year, and difficulty.",
  },
  {
    icon: "target",
    title: "Structured practice",
    desc: "Topic drills, full-subject mixes, and targeted recovery sets — timed or self-paced.",
  },
  {
    icon: "shield",
    title: "Authentic GATE marking",
    desc: "MCQ 1/3rd and 2/3rd negative marking, all-or-nothing MSQ, and tolerance-aware NAT.",
  },
  {
    icon: "clock",
    title: "Exam-realistic timed mode",
    desc: "Countdown auto-submit, question palette, and mark-for-review flags. Verdicts stay sealed until you finish.",
  },
  {
    icon: "analytics",
    title: "Performance analytics",
    desc: "Per-question explanations, net score breakdowns, and 12-week accuracy trends.",
  },
  {
    icon: "mistakes",
    title: "Mistake recovery loop",
    desc: "Missed questions flow into your mistake notebook automatically — cleared once you master them.",
  },
];

const STEPS: ReadonlyArray<{
  step: string;
  title: string;
  desc: string;
}> = [
  {
    step: "01",
    title: "Pick your scope",
    desc: "Choose a topic drill, full-subject mix, or mistake recovery set — timed or self-paced.",
  },
  {
    step: "02",
    title: "Solve under real rules",
    desc: "Navigate with the question palette, flag tricky items, and save personal notes as you go.",
  },
  {
    step: "03",
    title: "Review and close gaps",
    desc: "Review per-question explanations, net score breakdowns, and 12-week accuracy trends.",
  },
];

export function LandingPage() {
  const { data, initialLoading, error, retry } = useApi(() => subjectsService.list(), [], {
    cacheKey: "subjects:list",
  });
  const { status } = useAuth();
  const authenticated = status === "authenticated";
  const primaryHref = authenticated ? "/practice" : "/register?next=/practice";
  const subjectsHref = authenticated ? "/subjects" : "#subjects";

  const totals = useMemo(() => {
    const items = data?.items ?? [];
    return {
      subjects: items.length,
      topics: items.reduce((sum, s) => sum + (s.topics_count ?? 0), 0),
      questions: items.reduce((sum, s) => sum + (s.questions_count ?? 0), 0),
    };
  }, [data]);

  const subjects = data?.items ?? [];
  const maxQuestions = Math.max(1, ...subjects.map((s) => s.questions_count ?? 0));

  return (
    <div className="overflow-x-clip bg-bg text-ink">
      <main id="main-content">
        {/* ── Hero ─────────────────────────────────────────────────────────── */}
        <section className="border-b border-line-subtle px-4 pb-20 pt-20 text-center sm:px-8 sm:pb-24 sm:pt-28">
          <div className="mx-auto max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-md2 border border-line bg-surface px-3 py-1 text-xs text-secondary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              GATE CS &amp; IT · Previous year questions
            </div>

            <h1 className="text-balance text-[40px] font-semibold leading-[1.06] tracking-[-0.035em] text-ink sm:text-[60px] lg:text-[64px]">
              GATE CS &amp; IT preparation, built on real PYQs.
            </h1>

            <p className="mx-auto mt-6 max-w-xl text-pretty text-base leading-relaxed text-secondary sm:text-lg">
              Topic-wise previous-year questions, official negative marking, timed mocks, and
              performance analytics that show exactly what to study next.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={primaryHref}
                className={cn(
                  buttonVariants({ size: "lg", variant: "primary" }),
                  "w-full gap-2 sm:w-auto",
                )}
              >
                {authenticated ? "Start practicing" : "Start practicing free"}
                <Icon name="arrow-right" size={16} />
              </Link>
              <Link
                href={subjectsHref}
                className={cn(
                  buttonVariants({ size: "lg", variant: "ghost" }),
                  "w-full gap-2 text-secondary hover:text-ink sm:w-auto",
                )}
              >
                <Icon name="subjects" size={16} />
                Explore syllabus
              </Link>
            </div>

            <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted">
              {["MCQ · MSQ · NAT", "Official −1/3 & −2/3 marking", "Instant explanations"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Icon name="check" size={13} className="text-secondary" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>

          {/* Catalog metrics strip */}
          <div className="mx-auto mt-16 max-w-4xl sm:mt-20">
            <div className="grid grid-cols-2 divide-x divide-y divide-line-subtle overflow-hidden rounded-lg2 border border-line bg-surface text-left sm:grid-cols-4 sm:divide-y-0">
              <MetricCell
                label="Published questions"
                value={
                  initialLoading ? "—" : totals.questions > 0 ? formatNumber(totals.questions) : "—"
                }
              />
              <MetricCell
                label="Syllabus topics"
                value={initialLoading ? "—" : totals.topics > 0 ? formatNumber(totals.topics) : "—"}
              />
              <MetricCell
                label="Core subjects"
                value={
                  initialLoading ? "—" : totals.subjects > 0 ? formatNumber(totals.subjects) : "—"
                }
              />
              <MetricCell label="Question formats" value="MCQ · MSQ · NAT" small />
            </div>
          </div>
        </section>

        {/* ── Question bank & subjects preview ─────────────────────────────── */}
        <section
          id="subjects"
          className="scroll-mt-20 border-b border-line-subtle px-4 py-20 sm:px-8 sm:py-24"
        >
          <div className="mx-auto max-w-content">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
                  Question bank
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                  Every core subject, topic by topic.
                </h2>
                <p className="mt-3 text-base leading-relaxed text-secondary">
                  Structured along the official GATE CS &amp; IT syllabus so you can move from
                  fundamentals to full-paper readiness.
                </p>
              </div>
              <Link
                href={authenticated ? "/subjects" : "/register?next=/subjects"}
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "shrink-0 gap-1.5 self-start sm:self-auto",
                )}
              >
                {authenticated ? "Browse all subjects" : "Sign in to explore"}
                <Icon name="arrow-right" size={14} />
              </Link>
            </div>

            <div className="mt-10">
              {initialLoading ? (
                <SkeletonList rows={3} />
              ) : error ? (
                <ErrorState error={error} retry={retry} />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {subjects.map((subject) => {
                    const href = authenticated
                      ? `/subjects/${subject.id}/topics`
                      : `/register?next=${encodeURIComponent(`/subjects/${subject.id}/topics`)}`;
                    const pct = Math.round(((subject.questions_count ?? 0) / maxQuestions) * 100);
                    return (
                      <Link
                        key={subject.id}
                        href={href}
                        className="group rounded-lg2 border border-line bg-surface p-6 transition-colors duration-150 hover:border-line-strong hover:bg-surface-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                              {subject.code}
                            </p>
                            <h3 className="mt-1.5 truncate text-base font-medium text-ink">
                              {subject.name}
                            </h3>
                          </div>
                          <Icon
                            name="arrow-right"
                            size={16}
                            className="mt-1 shrink-0 text-muted transition-colors group-hover:text-ink"
                          />
                        </div>
                        <div className="mt-3 flex items-center gap-3 text-sm text-secondary">
                          <span className="tabular-nums">
                            {formatNumber(subject.questions_count)} Qs
                          </span>
                          <span aria-hidden="true" className="text-line-strong">
                            ·
                          </span>
                          <span className="tabular-nums">
                            {formatNumber(subject.topics_count)} topics
                          </span>
                        </div>
                        <div
                          className="mt-5 h-1 overflow-hidden rounded-full bg-surface-3"
                          aria-hidden="true"
                        >
                          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────────────────────── */}
        <section
          id="features"
          className="scroll-mt-20 border-b border-line-subtle px-4 py-20 sm:px-8 sm:py-24"
        >
          <div className="mx-auto max-w-content">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Features</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                Everything you need to prepare deliberately.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-secondary">
                No distractions, no guesswork — just structured question practice, honest grading,
                and clear revision signals.
              </p>
            </div>

            <div className="mt-12 grid gap-px overflow-hidden rounded-lg2 border border-line bg-line-subtle sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="bg-surface p-6 sm:p-7">
                  <div className="flex h-9 w-9 items-center justify-center rounded-md2 border border-line bg-surface-2 text-ink">
                    <Icon name={feature.icon} size={17} />
                  </div>
                  <h3 className="mt-5 text-base font-medium text-ink">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-secondary">{feature.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Workflow ─────────────────────────────────────────────────────── */}
        <section
          id="workflow"
          className="scroll-mt-20 border-b border-line-subtle px-4 py-20 sm:px-8 sm:py-24"
        >
          <div className="mx-auto grid max-w-content gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
                How it works
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                From syllabus to exam readiness.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-secondary">
                A repeatable loop for every study session, whether you have 20 minutes for a topic
                drill or three hours for a full paper.
              </p>
              <Link
                href={primaryHref}
                className={cn(buttonVariants({ variant: "primary", size: "md" }), "mt-8 gap-2")}
              >
                {authenticated ? "Create a session" : "Create your workspace"}
                <Icon name="arrow-right" size={15} />
              </Link>
            </div>

            <ol className="divide-y divide-line-subtle border-y border-line-subtle">
              {STEPS.map((step) => (
                <li key={step.step} className="grid gap-3 py-7 sm:grid-cols-[3rem_1fr] sm:gap-6">
                  <span className="font-mono text-sm text-muted">{step.step}</span>
                  <div>
                    <h3 className="text-lg font-medium tracking-tight text-ink">{step.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-secondary">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Closing CTA ──────────────────────────────────────────────────── */}
        <section className="px-4 py-20 text-center sm:px-8 sm:py-28">
          <div className="mx-auto max-w-2xl">
            <BrandMark size={40} className="mx-auto" />
            <h2 className="mt-6 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Ready to start your next session?
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-secondary">
              Pick a subject, set your timer, and turn today&apos;s mistakes into tomorrow&apos;s
              marks.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={primaryHref}
                className={cn(
                  buttonVariants({ variant: "primary", size: "lg" }),
                  "w-full gap-2 sm:w-auto",
                )}
              >
                {authenticated ? "Start a practice session" : "Get started free"}
                <Icon name="arrow-right" size={16} />
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted">Free account · No credit card required</p>
          </div>
        </section>
      </main>

      {/* ── Minimal footer ─────────────────────────────────────────────────── */}
      <footer className="border-t border-line-subtle bg-navbar px-4 py-10 sm:px-8">
        <div className="mx-auto flex max-w-content flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex flex-col items-center gap-3 sm:items-start">
            <Link href="/" aria-label="PREPForge home" className="rounded-md2">
              <BrandLockup markSize={28} />
            </Link>
            <p className="text-xs text-muted">
              © {new Date().getFullYear()} {BRAND.name} · GATE CS &amp; IT PYQ Practice Platform
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-secondary"
          >
            <a href="#subjects" className="transition-colors hover:text-ink">
              Subjects
            </a>
            <a href="#features" className="transition-colors hover:text-ink">
              Features
            </a>
            <a href="#workflow" className="transition-colors hover:text-ink">
              How it works
            </a>
            <Link
              href={authenticated ? "/dashboard" : "/login"}
              className="transition-colors hover:text-ink"
            >
              {authenticated ? "Dashboard" : "Log in"}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function MetricCell({
  label,
  value,
  small = false,
}: {
  label: string;
  value: string;
  small?: boolean;
}) {
  return (
    <div className="px-5 py-5 sm:px-6">
      <p className="text-xs text-muted">{label}</p>
      <p
        className={cn(
          "mt-1.5 font-semibold tabular-nums tracking-tight text-ink",
          small ? "text-base sm:text-lg" : "text-xl sm:text-2xl",
        )}
      >
        {value}
      </p>
    </div>
  );
}
