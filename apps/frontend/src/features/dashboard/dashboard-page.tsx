"use client";
// PG-STD-DSH — PREPForge dashboard: greeting, stat cards, subject bars, weak topics, quick CTAs.
// PD-2c pilot — module-first density: hero CTA, big numerals, hex backdrop, section headers.
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { analyticsService, subjectsService } from "@/services";
import { Badge, Card, StatCard } from "@/components/ui/card";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy, formatSeconds } from "@/utils/format";
import { BRAND } from "@/lib/brand";
import {
  AnimatedCounter,
  RevealOnScroll,
  Stagger,
  StaggerItem,
} from "@/components/motion";
import { useMountValue } from "@/components/motion/useMountValue";

const formatCount = (n: number) => String(Math.round(n));
const formatStreak = (n: number) => `${Math.round(n)}d`;

/** PD-2c section header: emerald-teal eyebrow + h2 + optional right-aligned link. */
function SectionHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: { href: string; label: string };
}) {
  return (
    <RevealOnScroll y={20}>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-primary">
          {eyebrow}
        </span>
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {action && (
          <Link
            href={action.href}
            className="ml-auto text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
          >
            {action.label} →
          </Link>
        )}
      </div>
    </RevealOnScroll>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const summary = useApi(() => analyticsService.dashboardSummary(), []);
  const subjects = useApi(() => analyticsService.subjects(1), []);
  const topics = useApi(() => analyticsService.topics(1), []);
  const weak = useApi(() => analyticsService.dashboardWeak(5), []);

  const loading =
    summary.loading || subjects.loading || topics.loading || weak.loading;
  const error = summary.error ?? subjects.error ?? topics.error ?? weak.error;

  if (loading)
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={5} />
      </div>
    );
  if (error)
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <ErrorState error={error} retry={summary.retry} />
      </div>
    );

  const overview = summary.data;
  const lastSession = overview?.last_session;
  const streakDays = overview?.streak_days ?? 0;

  return (
    <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
      <div className="flex flex-col gap-4 sm:gap-5">
        {/* 1. Hero: greeting + dominant CTA + streak pill */}
        <Card className="bg-hero-ambient p-5">
          <div className="grid gap-4 md:grid-cols-2 md:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[color:var(--accent)]">
                {BRAND.name}
              </p>
              <h1 className="mt-1 text-2xl font-bold">
                Hi {(user?.full_name ?? "there").split(" ")[0]} 👋
              </h1>
              <p className="mt-0.5 text-sm text-muted">
                Here is your preparation at a glance.
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[color:var(--forge)]/40 bg-[color:var(--forge-soft)] px-3 py-1 text-xs font-medium text-[color:var(--forge)]">
                <span aria-hidden="true">🔥</span> {streakDays}d streak
                {streakDays > 0 ? " — keep it going!" : ""}
              </p>
            </div>
            <div className="flex flex-col gap-2 md:items-end">
              {lastSession && lastSession.status === "in_progress" ? (
                <Link
                  href={`/practice/${lastSession.id}`}
                  className="touch-target inline-flex w-full items-center justify-center rounded-md2 bg-[color:var(--accent)] px-6 py-3 text-base font-semibold text-fill-ink transition-colors duration-150 hover:bg-[color:var(--accent-strong)] sm:w-auto"
                >
                  Resume last session →
                </Link>
              ) : (
                <Link
                  href="/practice"
                  className="touch-target inline-flex w-full items-center justify-center rounded-md2 bg-[color:var(--accent)] px-6 py-3 text-base font-semibold text-fill-ink transition-colors duration-150 hover:bg-[color:var(--accent-strong)] sm:w-auto"
                >
                  ⚡ Start practice
                </Link>
              )}
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/subjects"
                  className="touch-target inline-flex items-center rounded-md2 px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
                >
                  📚 Browse subjects
                </Link>
                <Link
                  href="/mistakes"
                  className="touch-target inline-flex items-center rounded-md2 px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
                >
                  ✨ Review mistakes
                </Link>
              </div>
            </div>
          </div>
        </Card>

        {/* 2. Stat row — 40% intensity: one-shot count-up, gentle stagger */}
        <Stagger
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
          role="list"
          staggerChildren={0.06}
          delayChildren={0}
        >
          <StaggerItem role="listitem">
            <StatCard
              label="Accuracy"
              emphasis
              value={
                overview?.accuracy == null ? (
                  "—"
                ) : (
                  <AnimatedCounter
                    value={overview.accuracy}
                    format={formatAccuracy}
                    duration={0.7}
                  />
                )
              }
            />
          </StaggerItem>
          <StaggerItem role="listitem">
            <StatCard
              label="Attempts"
              value={
                <AnimatedCounter
                  value={overview?.total_attempts ?? 0}
                  format={formatCount}
                  duration={0.7}
                />
              }
            />
          </StaggerItem>
          <StaggerItem role="listitem">
            <StatCard
              label="Avg time / Q"
              value={
                overview?.avg_time_s == null ? (
                  "—"
                ) : (
                  <AnimatedCounter
                    value={overview.avg_time_s}
                    format={formatSeconds}
                    duration={0.7}
                  />
                )
              }
            />
          </StaggerItem>
          <StaggerItem role="listitem">
            <StatCard
              label="Streak"
              value={
                <AnimatedCounter
                  value={streakDays}
                  format={formatStreak}
                  duration={0.7}
                />
              }
              sub={streakDays > 0 ? "Keep it going!" : undefined}
            />
          </StaggerItem>
        </Stagger>

        {/* 3. Weak topics + subject bars — staggered card entrance, fills grow from 0 */}
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          <RevealOnScroll delay={0} y={14}>
            <Card className="border-primary/40 bg-primary-soft/40 h-full p-4">
              <SectionHeader eyebrow="Focus" title="Weak topics" />
              <p className="-mt-2 mb-3 text-xs text-muted">
                Accuracy below 45% with at least 5 attempts.
              </p>
              <ul className="flex flex-col gap-1.5">
                {(weak.data ?? []).map((topic, index) => (
                  <RevealOnScroll
                    key={topic.topic_id}
                    delay={Math.min(index * 0.05, 0.2)}
                    y={10}
                  >
                    <li className="flex items-center gap-2 rounded-md2 border border-line bg-surface px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {topic.topic_name ?? "Topic"}
                        <span className="ml-2 text-xs font-normal text-muted">
                          {topic.attempts} attempts
                        </span>
                      </span>
                      <Badge tone="danger">
                        {formatAccuracy(topic.accuracy)}
                      </Badge>
                      <Link
                        href={`/practice?mode=topic&topic_id=${topic.topic_id}`}
                        className="shrink-0 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
                      >
                        Practice →
                      </Link>
                    </li>
                  </RevealOnScroll>
                ))}
                {(weak.data ?? []).length === 0 && (
                  <li className="rounded-md2 border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-muted">
                    No weak topics detected — great work!
                  </li>
                )}
              </ul>
            </Card>
          </RevealOnScroll>

          <RevealOnScroll delay={0.08} y={14}>
            <Card className="h-full p-4">
              <SectionHeader
                eyebrow="Progress"
                title="Subject performance"
                action={{ href: "/subjects", label: "All subjects" }}
              />
              <BarList
                items={(subjects.data?.items ?? []).map((subject) => ({
                  id: subject.subject_id,
                  label: subject.subject_name ?? "Subject",
                  accuracy: subject.accuracy,
                  attempts: subject.attempts,
                  href: `/subjects/${subject.subject_id}/topics`,
                }))}
              />
              {(subjects.data?.items ?? []).length === 0 && (
                <EmptyHint
                  text="Attempt a few questions to see subject-wise strength."
                  href="/practice"
                  cta="Start practice"
                />
              )}
            </Card>
          </RevealOnScroll>
        </div>

        {/* 4. Topic leaderboard (compact) — card reveal, rows fade up in sequence */}
        <RevealOnScroll delay={0.12} y={14}>
          <Card className="p-4">
            <SectionHeader
              eyebrow="Topics"
              title="Topic leaderboard"
              action={{ href: "/analytics", label: "Analytics" }}
            />
            <ul className="divide-y divide-line">
              {(topics.data?.items ?? []).slice(0, 8).map((topic, index) => (
                <RevealOnScroll
                  key={topic.topic_id}
                  delay={Math.min(index * 0.04, 0.24)}
                  y={8}
                >
                  <li className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">
                      {topic.topic_name ?? topic.topic_id}
                      <span className="ml-2 text-xs text-muted">
                        {topic.attempts} attempts
                      </span>
                    </span>
                    <span
                      className={`text-sm font-semibold ${topic.accuracy >= 0.6 ? "text-success" : topic.accuracy >= 0.45 ? "text-warning" : "text-danger"}`}
                    >
                      {formatAccuracy(topic.accuracy)}
                    </span>
                  </li>
                </RevealOnScroll>
              ))}
              {(topics.data?.items ?? []).length === 0 && (
                <li className="py-4 text-center text-sm text-muted">
                  No topic data yet.
                </li>
              )}
            </ul>
          </Card>
        </RevealOnScroll>
      </div>
    </div>
  );
}

export function BarList({
  items,
}: {
  items: Array<{
    id: string;
    label: string;
    accuracy: number;
    attempts: number;
    href?: string;
  }>;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item, index) => {
        const percent = Math.round(item.accuracy * 100);
        return (
          <RevealOnScroll
            key={item.id}
            delay={Math.min(index * 0.05, 0.25)}
            y={10}
          >
            <li>
              <div className="mb-1 flex items-center justify-between text-sm">
                {item.href ? (
                  <Link
                    href={item.href}
                    className="font-medium hover:text-[color:var(--accent)]"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span className="font-medium">{item.label}</span>
                )}
                <span aria-hidden="true" className="text-xs text-muted">
                  {percent}% · {item.attempts}Q
                </span>
              </div>
              <div
                role="img"
                aria-label={`${item.label}: ${percent}% accuracy over ${item.attempts} questions`}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <BarFill
                  percent={Math.max(percent, item.attempts > 0 ? 2 : 0)}
                  tone={
                    percent >= 60
                      ? "bg-success"
                      : percent >= 45
                        ? "bg-warning"
                        : "bg-danger"
                  }
                />
              </div>
            </li>
          </RevealOnScroll>
        );
      })}
    </ul>
  );
}

/**
 * Subject-bar fill: SSR-safe 0 → final width via CSS transition (40% intensity).
 * First paint renders width 0 on both server + client (no hydration mismatch),
 * then grows to `percent` on the next frame; reduced-motion jumps to final.
 */
function BarFill({ percent, tone }: { percent: number; tone: string }) {
  const width = useMountValue(percent);
  return (
    <div
      className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${tone}`}
      style={{ width: `${width}%` }}
    />
  );
}

function EmptyHint({
  text,
  href,
  cta,
}: {
  text: string;
  href: string;
  cta: string;
}) {
  return (
    <p className="rounded-md2 border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
      {text}{" "}
      <Link href={href} className="font-medium text-[color:var(--accent)]">
        {cta}
      </Link>
    </p>
  );
}
