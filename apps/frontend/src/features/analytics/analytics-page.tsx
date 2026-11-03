"use client";
// PG-STD-PERF / PG-STD-WEAK — Analytics: overview, subject/topic bars, weak topics (Phase 5 §10).
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { analyticsService } from "@/services";
import { Card, CardTitle, StatCard } from "@/components/ui/card";
import {
  AnimatedCounter,
  RevealOnScroll,
  useMountValue,
} from "@/components/motion";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy, formatSeconds } from "@/utils/format";

export function AnalyticsPage() {
  const overview = useApi(() => analyticsService.overview(), []);
  const subjects = useApi(() => analyticsService.subjects(1), []);
  const topics = useApi(() => analyticsService.topics(1), []);
  const weak = useApi(() => analyticsService.dashboardWeak(10), []);
  const difficulty = useApi(() => analyticsService.difficulty(), []);
  const types = useApi(() => analyticsService.types(), []);
  const trend = useApi(() => analyticsService.trend(12), []);

  const loading =
    overview.loading || subjects.loading || topics.loading || weak.loading;
  const error = overview.error ?? subjects.error ?? topics.error ?? weak.error;

  if (loading)
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={6} />
      </div>
    );
  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState error={error} retry={overview.retry} />
      </div>
    );
  }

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
      label: topic.topic_name ?? topic.topic_id.slice(0, 12),
      accuracy: topic.accuracy,
      attempts: topic.attempts,
      extra: `${topic.attempts}Q · avg ${formatSeconds(topic.avg_time_s)}`,
    }));

  return (
    <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
      <RevealOnScroll y={20}>
        <h1 className="text-2xl font-bold">Performance</h1>
        <p className="mt-1 text-sm text-muted">
          Where you stand and what to fix next.
        </p>
      </RevealOnScroll>

      <RevealOnScroll
        y={20}
        className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <StatCard
          label="Overall accuracy"
          emphasis
          value={
            overview.data?.accuracy == null ? (
              formatAccuracy(null)
            ) : (
              <AnimatedCounter
                value={overview.data.accuracy * 100}
                format={(n) => `${Math.round(n)}%`}
              />
            )
          }
        />
        <StatCard
          label="Total attempts"
          value={
            <AnimatedCounter
              value={overview.data?.total_attempts ?? 0}
              format={(n) => String(Math.round(n))}
            />
          }
        />
        <StatCard
          label="Avg time / Q"
          value={
            overview.data?.avg_time_s == null ? (
              formatSeconds(null)
            ) : (
              <AnimatedCounter
                value={overview.data.avg_time_s}
                format={(n) => formatSeconds(n)}
              />
            )
          }
        />
        <StatCard
          label="Streak"
          value={
            <AnimatedCounter
              value={overview.data?.streak_days ?? 0}
              format={(n) => `${Math.round(n)} days`}
            />
          }
        />
      </RevealOnScroll>

      <RevealOnScroll y={20} className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Subject-wise accuracy</CardTitle>
          <BarRows items={subjectItems} />
          {subjectItems.length === 0 && (
            <p className="py-4 text-center text-sm text-muted">No data yet.</p>
          )}
        </Card>

        <Card>
          <CardTitle>Topic-wise accuracy (weakest first)</CardTitle>
          <BarRows items={topicItems} />
          {topicItems.length === 0 && (
            <p className="py-4 text-center text-sm text-muted">No data yet.</p>
          )}
        </Card>
      </RevealOnScroll>

      <RevealOnScroll y={20} className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Accuracy by difficulty</CardTitle>
          {difficulty.loading ? (
            <SkeletonList rows={3} />
          ) : difficulty.error ? (
            <ErrorState error={difficulty.error} retry={difficulty.retry} />
          ) : (
            <>
              <BarRows
                items={(difficulty.data?.items ?? []).map((d) => ({
                  id: d.difficulty,
                  label: d.difficulty,
                  accuracy: d.accuracy,
                  attempts: d.attempts,
                  extra: `avg ${formatSeconds(d.avg_time_s)}`,
                }))}
              />
              {(difficulty.data?.items ?? []).length === 0 && (
                <p className="py-4 text-center text-sm text-muted">
                  No data yet.
                </p>
              )}
            </>
          )}
        </Card>

        <Card>
          <CardTitle>Accuracy by question type</CardTitle>
          {types.loading ? (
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
                  extra: `avg ${formatSeconds(t.avg_time_s)}`,
                }))}
              />
              {(types.data?.items ?? []).length === 0 && (
                <p className="py-4 text-center text-sm text-muted">
                  No data yet.
                </p>
              )}
            </>
          )}
        </Card>
      </RevealOnScroll>

      <RevealOnScroll y={20}>
        <Card className="mt-6">
          <CardTitle>Accuracy trend (last 12 weeks)</CardTitle>
          {trend.loading ? (
            <SkeletonList rows={3} />
          ) : trend.error ? (
            <ErrorState error={trend.error} retry={trend.retry} />
          ) : (trend.data?.points ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted">
              No trend data yet.
            </p>
          ) : (
            <div
              className="flex items-end gap-1 py-2"
              role="img"
              aria-label="Accuracy trend"
            >
              {(trend.data?.points ?? []).map((p) => {
                const h = Math.round(p.accuracy * 100);
                return (
                  <div
                    key={p.week}
                    className="flex flex-1 flex-col items-center gap-1"
                  >
                    <div
                      className={`w-full rounded-t ${h >= 60 ? "bg-success" : h >= 45 ? "bg-warning" : "bg-danger"}`}
                      style={{ height: `${Math.max(h, 4)}px` }}
                      title={`${p.week}: ${h}% · ${p.attempts}Q`}
                    />
                    <span className="text-[10px] text-muted">
                      {p.week.slice(5)}
                    </span>
                    <span className="text-[10px] font-medium">{h}%</span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-2 text-xs text-muted">
            Weeks oldest → newest. Hover/tilt for details — bars show accuracy,
            label shows week.
          </p>
        </Card>
      </RevealOnScroll>

      <RevealOnScroll y={20}>
        <Card className="border-primary/40 bg-primary-soft/40 mt-6">
          <CardTitle>Weak topics &amp; recommendations</CardTitle>
          <ul className="flex flex-col gap-2">
            {(weak.data ?? []).map((topic, index) => (
              <li key={topic.topic_id}>
                <RevealOnScroll
                  delay={Math.min(index * 60, 300)}
                  className="flex flex-col justify-between gap-2 rounded-md2 border border-line bg-bg p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-medium">{topic.topic_name ?? "Topic"}</p>
                    <p className="text-xs text-muted">
                      {formatAccuracy(topic.accuracy)} over {topic.attempts}{" "}
                      attempts
                    </p>
                  </div>
                  <Link
                    href={`/practice?mode=topic&topic_id=${topic.topic_id}`}
                    className="touch-target inline-flex items-center rounded-md2 bg-primary px-4 py-2 text-center text-sm font-medium text-fill-ink"
                  >
                    Practice this topic →
                  </Link>
                </RevealOnScroll>
              </li>
            ))}
            {(weak.data ?? []).length === 0 && (
              <li className="rounded-md2 border border-dashed border-line py-6 text-center text-sm text-muted">
                No weak topics detected — keep practicing to stay sharp!
              </li>
            )}
          </ul>
          {/* Trend line chart deferred: backend exposes no weekly trend endpoint yet (see Phase 9 report). */}
        </Card>
      </RevealOnScroll>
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
    <ul className="flex flex-col gap-3" role="list">
      {items.map((item, index) => {
        const percent = Math.round(item.accuracy * 100);
        const tone =
          percent >= 60
            ? "bg-success"
            : percent >= 45
              ? "bg-warning"
              : "bg-danger";
        return (
          <li key={item.id}>
            <RevealOnScroll delay={Math.min(index * 50, 500)}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium">
                  {item.label}
                </span>
                <span
                  aria-hidden="true"
                  className="shrink-0 text-xs text-muted"
                >
                  {percent}%{item.extra ? ` · ${item.extra}` : ""}
                </span>
              </div>
              <div
                role="img"
                aria-label={`${item.label}: ${percent}% accuracy`}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <BarFill
                  percent={Math.max(percent, item.attempts > 0 ? 2 : 0)}
                  tone={tone}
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
      className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${tone}`}
      style={{ width: `${width}%` }}
    />
  );
}
