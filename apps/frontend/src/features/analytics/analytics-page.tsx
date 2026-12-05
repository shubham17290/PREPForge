"use client";
// Performance analytics — stat cards, subject/topic bars, SVG 12-week trend, weak topics.
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { analyticsService } from "@/services";
import { Badge, Card, CardTitle, StatCard } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/layout/page-header";
import { AccuracyRing, TrendAreaChart, accuracyToneClass } from "@/components/ui/charts";
import { AnimatedCounter, RevealOnScroll, useMountValue } from "@/components/motion";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy, formatSeconds } from "@/utils/format";
import { cn } from "@/lib/utils";

export function AnalyticsPage() {
  const [subjectFilter, setSubjectFilter] = useState("");
  const overview = useApi(() => analyticsService.overview(), []);
  const subjects = useApi(() => analyticsService.subjects(1), []);
  const topics = useApi(
    () => analyticsService.topics(1, subjectFilter ? { subject_id: subjectFilter } : {}),
    [subjectFilter],
  );
  const weak = useApi(() => analyticsService.dashboardWeak(10), []);
  const difficulty = useApi(() => analyticsService.difficulty(), []);
  const types = useApi(() => analyticsService.types(), []);
  const trend = useApi(() => analyticsService.trend(12), []);

  const initialLoading =
    overview.initialLoading || subjects.initialLoading || weak.initialLoading;
  const error = overview.error ?? subjects.error ?? weak.error;

  function retryAll() {
    overview.retry();
    subjects.retry();
    topics.retry();
    weak.retry();
  }

  if (initialLoading) {
    return (
      <div className="mx-auto max-w-content space-y-5 px-4 py-8 sm:px-8">
        <div className="skeleton h-16 w-2/3 rounded-lg2" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-32 rounded-lg2" />)}
        </div>
        <SkeletonList rows={5} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState error={error} retry={retryAll} />
      </div>
    );
  }

  const hasData = (overview.data?.total_attempts ?? 0) > 0;
  const subjectItems = (subjects.data?.items ?? []).map((subject) => ({
    id: subject.subject_id,
    label: subject.subject_name ?? "Subject",
    accuracy: subject.accuracy,
    attempts: subject.attempts,
    extra: `avg ${formatSeconds(subject.avg_time_s)}`,
  }));

  const topicItems = [...(topics.data?.items ?? [])]
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 15)
    .map((topic) => ({
      id: topic.topic_id,
      label: topic.topic_name ?? "Topic",
      accuracy: topic.accuracy,
      attempts: topic.attempts,
      extra: `avg ${formatSeconds(topic.avg_time_s)}`,
    }));

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Analytics" }]}
        eyebrow="Insights"
        title="Performance"
        description="Where you stand and what to fix next — measured across your graded attempts."
        badge={topics.fetching ? <Badge tone="primary" dot>Updating…</Badge> : undefined}
        actions={
          <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
            <span className="inline-flex items-center gap-2">Start a drill →</span>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="Overall accuracy"
          icon="target"
          emphasis
          value={
            !hasData ? formatAccuracy(null) : (
              <AnimatedCounter
                value={(overview.data?.accuracy ?? 0) * 100}
                format={(n) => `${Math.round(n)}%`}
              />
            )
          }
        />
        <StatCard
          label="Total attempts"
          icon="layers"
          accent="iris"
          value={<AnimatedCounter value={overview.data?.total_attempts ?? 0} format={(n) => String(Math.round(n))} />}
        />
        <StatCard
          label="Avg time / Q"
          icon="clock"
          accent="success"
          value={
            !hasData ? formatSeconds(null) : (
              <AnimatedCounter value={overview.data?.avg_time_s ?? 0} format={(n) => formatSeconds(n)} />
            )
          }
        />
        <StatCard
          label="Streak"
          icon="flame"
          accent="forge"
          value={<AnimatedCounter value={overview.data?.streak_days ?? 0} format={(n) => `${Math.round(n)} days`} />}
        />
      </div>

      {/* 12-week accuracy trend (hero visual) */}
      <Card>
        <CardTitle icon="trend-up">Accuracy trend (last 12 weeks)</CardTitle>
        {trend.initialLoading ? (
          <SkeletonList rows={2} />
        ) : trend.error ? (
          <ErrorState error={trend.error} retry={trend.retry} />
        ) : (trend.data?.points ?? []).length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No trend data yet.</p>
        ) : (
          <div className="grid items-center gap-6 lg:grid-cols-[1fr_auto]">
            <TrendAreaChart points={trend.data?.points ?? []} />
            <div className="flex items-center justify-center gap-6 border-t border-line pt-4 lg:flex-col lg:border-l lg:border-t-0 lg:pl-8 lg:pr-4 lg:pt-0">
              <AccuracyRing
                value={overview.data?.accuracy ?? 0}
                size={124}
                sublabel="Overall accuracy"
              />
              <p className="max-w-[150px] text-center text-xs text-muted">
                Hover points on the curve for weekly attempts &amp; accuracy.
              </p>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle icon="subjects">Subject-wise accuracy</CardTitle>
          <BarRows items={subjectItems} />
          {subjectItems.length === 0 && <p className="py-4 text-center text-sm text-muted">No data yet.</p>}
        </Card>

        <Card>
          <CardTitle
            icon="target"
            action={
              <Select
                aria-label="Filter topics by subject"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-9 min-h-0 w-44 py-1 text-xs"
              >
                <option value="">All subjects</option>
                {(subjects.data?.items ?? []).map((s) => (
                  <option key={s.subject_id} value={s.subject_id}>{s.subject_name}</option>
                ))}
              </Select>
            }
          >
            Topic-wise accuracy (weakest first)
          </CardTitle>
          {topics.initialLoading ? (
            <SkeletonList rows={4} />
          ) : topics.error ? (
            <ErrorState error={topics.error} retry={topics.retry} />
          ) : (
            <>
              <BarRows items={topicItems} />
              {topicItems.length === 0 && <p className="py-4 text-center text-sm text-muted">No data yet.</p>}
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle icon="layers">Accuracy by difficulty</CardTitle>
          {difficulty.initialLoading ? (
            <SkeletonList rows={3} />
          ) : difficulty.error ? (
            <ErrorState error={difficulty.error} retry={difficulty.retry} />
          ) : (
            <>
              <BarRows
                items={(difficulty.data?.items ?? []).map((d) => ({
                  id: d.difficulty,
                  label: d.difficulty.charAt(0).toUpperCase() + d.difficulty.slice(1),
                  accuracy: d.accuracy,
                  attempts: d.attempts,
                  extra: `${d.attempts}Q · avg ${formatSeconds(d.avg_time_s)}`,
                }))}
              />
              {(difficulty.data?.items ?? []).length === 0 && (
                <p className="py-4 text-center text-sm text-muted">No data yet.</p>
              )}
            </>
          )}
        </Card>

        <Card>
          <CardTitle icon="check-circle">Accuracy by question type</CardTitle>
          {types.initialLoading ? (
            <SkeletonList rows={3} />
          ) : types.error ? (
            <ErrorState error={types.error} retry={types.retry} />
          ) : (
            <>
              <BarRows
                items={(types.data?.items ?? []).map((t) => ({
                  id: t.type_code,
                  label: t.type_code.toUpperCase(),
                  accuracy: t.accuracy,
                  attempts: t.attempts,
                  extra: `${t.attempts}Q · avg ${formatSeconds(t.avg_time_s)}`,
                }))}
              />
              {(types.data?.items ?? []).length === 0 && (
                <p className="py-4 text-center text-sm text-muted">No data yet.</p>
              )}
            </>
          )}
        </Card>
      </div>

      <Card glow="forge" className="border-forge/20">
        <CardTitle icon="sparkles">Weak topics &amp; recommendations</CardTitle>
        <ul className="grid gap-3 md:grid-cols-2">
          {(weak.data ?? []).map((topic) => (
            <li
              key={topic.topic_id}
              className="flex flex-col justify-between gap-3 rounded-md2 border border-line bg-bg/40 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink">{topic.topic_name ?? "Topic"}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatAccuracy(topic.accuracy)} over {topic.attempts} attempts
                  </p>
                </div>
                <Badge tone="danger">Needs focus</Badge>
              </div>
              <Link
                href={`/practice?mode=topic&topic_id=${topic.topic_id}`}
                className={cn(buttonVariants({ size: "sm", variant: "primary" }), "self-start")}
              >
                Practice this topic →
              </Link>
            </li>
          ))}
          {(weak.data ?? []).length === 0 && (
            <li className="col-span-full rounded-md2 border border-dashed border-line-strong py-8 text-center text-sm text-muted">
              No weak topics detected — keep practicing to stay sharp!
            </li>
          )}
        </ul>
      </Card>
    </div>
  );
}

function BarRows({
  items,
}: {
  items: Array<{
    id: string;
    label: string;
    accuracy: number;
    attempts: number;
    extra?: string;
  }>;
}) {
  return (
    <ul className="flex flex-col gap-3.5" role="list">
      {items.map((item, index) => {
        const percent = Math.round(item.accuracy * 100);
        const tone =
          percent >= 60
            ? "from-emerald-500 to-success"
            : percent >= 45
              ? "from-amber-500 to-warning"
              : "from-rose-500 to-danger";
        return (
          <li key={item.id}>
            <RevealOnScroll delay={Math.min(index * 0.04, 0.3)}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium text-ink">{item.label}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted">
                  <span className={cn("font-semibold", accuracyToneClass(item.accuracy))}>{percent}%</span>
                  {item.extra ? ` · ${item.extra}` : ""}
                </span>
              </div>
              <div
                role="img"
                aria-label={`${item.label}: ${percent}% accuracy`}
                className="h-2 overflow-hidden rounded-full bg-surface-3/70"
              >
                <BarFill
                  percent={Math.max(percent, item.attempts > 0 ? 2 : 0)}
                  tone={cn("bg-gradient-to-r", tone)}
                />
              </div>
            </RevealOnScroll>
          </li>
        );
      })}
    </ul>
  );
}

function BarFill({ percent, tone }: { percent: number; tone: string }) {
  const width = useMountValue(percent);
  return (
    <div
      className={cn("h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none", tone)}
      style={{ width: `${width}%` }}
    />
  );
}
