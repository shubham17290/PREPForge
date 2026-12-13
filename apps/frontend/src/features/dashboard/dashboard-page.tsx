"use client";
// Student dashboard — greeting hero, resume CTA, stat row, weak-topic radar, subject & topic tables.
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { analyticsService, COMPLETE_LIST_PAGE_SIZE } from "@/services";
import { Badge, Card, CardTitle, StatCard } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { AccuracyRing, accuracyToneClass } from "@/components/ui/charts";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy, formatSeconds } from "@/lib/format";
import { cn } from "@/lib/utils";

const formatCount = (n: number) => String(Math.round(n));

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const { user } = useAuth();
  const summary = useApi(() => analyticsService.dashboardSummary(), [], {
    key: "analytics:summary",
    staleTime: 60_000,
  });
  const subjects = useApi(() => analyticsService.subjects(1, COMPLETE_LIST_PAGE_SIZE), [], {
    key: "analytics:subjects:1:100",
    staleTime: 60_000,
  });
  const topics = useApi(
    () => analyticsService.topics(1, { page_size: COMPLETE_LIST_PAGE_SIZE }),
    [],
    {
      key: "analytics:topics:1:100",
      staleTime: 60_000,
    },
  );
  const weak = useApi(() => analyticsService.dashboardWeak(5), [], {
    key: "analytics:weak:5",
    staleTime: 60_000,
  });

  const initialLoading =
    summary.initialLoading ||
    subjects.initialLoading ||
    topics.initialLoading ||
    weak.initialLoading;
  const error = summary.error ?? subjects.error ?? topics.error ?? weak.error;

  function retryAll() {
    summary.retry();
    subjects.retry();
    topics.retry();
    weak.retry();
  }

  if (initialLoading) {
    return (
      <div className="mx-auto max-w-content space-y-4 px-4 py-8 sm:px-8">
        <div className="skeleton h-44 w-full rounded-lg2" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-32 rounded-lg2" />
          ))}
        </div>
        <SkeletonList rows={3} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <ErrorState error={error} retry={retryAll} />
      </div>
    );
  }

  const overview = summary.data;
  const lastSession = overview?.last_session;
  const streakDays = overview?.streak_days ?? 0;
  const hasAttempts = (overview?.total_attempts ?? 0) > 0;
  const firstName = (user?.full_name ?? "there").trim().split(" ")[0];
  const accuracy = overview?.accuracy ?? 0;

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      {/* 1. Hero command card */}
      <div>
        <Card className="p-6 sm:p-7">
          <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
            <div>
              <p className="flex items-center gap-2 text-xs text-muted">
                Your workspace
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-secondary">
                  <Icon name="flame" size={12} />
                  {streakDays} day streak
                </span>
              </p>
              <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {greeting()}, {firstName}.
              </h1>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-secondary">
                {hasAttempts
                  ? weak.data && weak.data.length > 0
                    ? `You have ${weak.data.length} weak topic${weak.data.length === 1 ? "" : "s"} worth drilling today. Small targeted sets compound fast.`
                    : "Consistency beats intensity — a focused 10-question set keeps your streak alive."
                  : "Welcome aboard. Start your first topic drill to unlock accuracy insights and your weak-topic radar."}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {lastSession && lastSession.status === "in_progress" ? (
                  <Link
                    href={`/practice/${lastSession.id}`}
                    className={cn(buttonVariants({ size: "lg", variant: "primary" }), "group")}
                  >
                    <Icon name="clock" size={17} />
                    Resume last session
                    <Icon
                      name="arrow-right"
                      size={16}
                      className="transition-transform group-hover:translate-x-1"
                    />
                  </Link>
                ) : (
                  <Link
                    href="/practice"
                    className={cn(buttonVariants({ size: "lg", variant: "primary" }), "group")}
                  >
                    <Icon name="practice" size={16} />
                    Start practice
                    <Icon
                      name="arrow-right"
                      size={16}
                      className="transition-transform group-hover:translate-x-1"
                    />
                  </Link>
                )}
                <Link
                  href="/subjects"
                  className={buttonVariants({ size: "lg", variant: "secondary" })}
                >
                  <Icon name="subjects" size={16} />
                  Browse subjects
                </Link>
              </div>
            </div>

            <div className="flex items-center gap-5 rounded-lg2 border border-line bg-bg p-4 md:pr-6">
              <AccuracyRing
                value={hasAttempts ? accuracy : 0}
                size={116}
                label={hasAttempts ? formatAccuracy(accuracy) : "—"}
                sublabel="Accuracy"
                color={hasAttempts ? undefined : "rgb(var(--primary-rgb))"}
              />
              <div className="space-y-3 text-xs">
                <div>
                  <p className="text-xs text-muted">Total attempts</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                    {overview?.total_attempts ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Pace / question</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                    {hasAttempts ? formatSeconds(overview?.avg_time_s) : "—"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* 2. Stat row */}
      <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Accuracy"
          icon="target"
          accent="primary"
          emphasis
          value={!hasAttempts ? "—" : formatAccuracy(accuracy)}
          sub={hasAttempts ? "Across graded attempts" : "Solve your first set"}
        />
        <StatCard
          label="Attempts"
          icon="layers"
          accent="neutral"
          value={formatCount(overview?.total_attempts ?? 0)}
          sub="Questions submitted"
        />
        <StatCard
          label="Avg time / Q"
          icon="clock"
          accent="neutral"
          value={!hasAttempts ? "—" : formatSeconds(overview?.avg_time_s ?? 0)}
          sub="Keep pacing under control"
        />
        <StatCard
          label="Streak"
          icon="flame"
          accent="neutral"
          value={`${streakDays}d`}
          sub={streakDays > 0 ? "Active practice days in a row" : "Practice today to ignite"}
        />
      </div>

      {/* 3. Weak topics + subject performance */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="h-full">
          <CardTitle
            icon="target"
            action={
              <Link
                href="/analytics"
                className="text-xs font-medium text-muted transition-colors hover:text-ink"
              >
                Full analytics →
              </Link>
            }
          >
            Weak-topic radar
          </CardTitle>
          <p className="-mt-2 mb-4 text-xs text-secondary">
            Topics below 45% accuracy with at least 5 attempts — highest leverage first.
          </p>
          <ul className="flex flex-col gap-2.5">
            {(weak.data ?? []).map((topic) => (
              <li
                key={topic.topic_id}
                className="group flex items-center gap-3 rounded-md2 border border-line bg-bg px-3.5 py-3 transition-colors hover:border-line-strong"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary">
                  <Icon name="trend-up" size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {topic.topic_name ?? "Topic"}
                  </p>
                  <p className="text-xs text-muted">{topic.attempts} attempts recorded</p>
                </div>
                <Badge tone="danger">{formatAccuracy(topic.accuracy)}</Badge>
                <Link
                  href={`/practice?mode=topic&topic_id=${topic.topic_id}`}
                  className="shrink-0 rounded-sm2 border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-3"
                >
                  Drill →
                </Link>
              </li>
            ))}
            {(weak.data ?? []).length === 0 && (
              <li className="rounded-md2 border border-dashed border-line bg-bg px-4 py-8 text-center">
                <Icon name="check-circle" size={22} className="mx-auto text-secondary" />
                <p className="mt-2 text-sm font-medium text-ink">
                  {hasAttempts
                    ? "No weak topics detected — strong work!"
                    : "Not enough attempts yet."}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {hasAttempts
                    ? "Try a timed subject drill to raise the bar."
                    : "Complete 5+ attempts in a topic to activate the radar."}
                </p>
              </li>
            )}
          </ul>
        </Card>

        <Card className="h-full">
          <CardTitle
            icon="analytics"
            action={
              <Link
                href="/subjects"
                className="text-xs font-medium text-muted transition-colors hover:text-ink"
              >
                All subjects →
              </Link>
            }
          >
            Subject performance
          </CardTitle>
          {(subjects.data?.items ?? []).length === 0 ? (
            <div className="rounded-md2 border border-dashed border-line bg-bg px-4 py-8 text-center">
              <p className="text-sm text-secondary">
                Attempt a few questions to see subject-wise strength.{" "}
                <Link
                  href="/practice"
                  className="font-medium text-ink underline-offset-4 hover:underline"
                >
                  Start practice
                </Link>
              </p>
            </div>
          ) : (
            <BarList
              items={(subjects.data?.items ?? []).map((subject) => ({
                id: subject.subject_id,
                label: subject.subject_name ?? "Subject",
                accuracy: subject.accuracy,
                attempts: subject.attempts,
                href: `/subjects/${subject.subject_id}/topics`,
              }))}
            />
          )}
        </Card>
      </div>

      {/* 4. Topic leaderboard */}
      <Card>
        <CardTitle
          icon="trophy"
          action={
            <Link
              href="/analytics"
              className="text-xs font-medium text-muted transition-colors hover:text-ink"
            >
              View insights →
            </Link>
          }
        >
          Topic leaderboard
        </CardTitle>
        {(topics.data?.items ?? []).length === 0 ? (
          <EmptyState compact icon="analytics" message="No topic data yet." />
        ) : (
          <div className="overflow-hidden rounded-md2 border border-line">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-left text-[11px] font-medium text-muted">
                  <th scope="col" className="px-4 py-2.5">
                    Topic
                  </th>
                  <th scope="col" className="hidden px-4 py-2.5 sm:table-cell">
                    Attempts
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Accuracy
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {(topics.data?.items ?? []).slice(0, 8).map((topic, index) => (
                  <tr key={topic.topic_id} className="transition-colors hover:bg-surface-2">
                    <td className="px-4 py-3">
                      <span className="mr-2.5 font-mono text-xs text-muted">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="font-medium text-ink">{topic.topic_name ?? "Topic"}</span>
                      {topic.subject_name && (
                        <span className="ml-2 hidden text-xs text-muted md:inline">
                          · {topic.subject_name}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 tabular-nums text-secondary sm:table-cell">
                      {topic.attempts}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-right font-semibold tabular-nums",
                        accuracyToneClass(topic.accuracy),
                      )}
                    >
                      {formatAccuracy(topic.accuracy)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/practice?mode=topic&topic_id=${topic.topic_id}`}
                        className="text-xs font-medium text-ink underline-offset-4 hover:underline"
                      >
                        Practice →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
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
    <ul className="flex flex-col gap-4">
      {items.map((item) => {
        const percent = Math.round(item.accuracy * 100);
        const tone = percent >= 60 ? "bg-success" : percent >= 45 ? "bg-warning" : "bg-danger";
        return (
          <li key={item.id}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
              {item.href ? (
                <Link
                  href={item.href}
                  className="truncate font-medium text-ink transition-colors hover:text-secondary"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="truncate font-medium">{item.label}</span>
              )}
              <span className="shrink-0 text-xs tabular-nums text-secondary">
                <span className={cn("font-semibold", accuracyToneClass(item.accuracy))}>
                  {percent}%
                </span>
                {" · "}
                {item.attempts}Q
              </span>
            </div>
            <div
              role="img"
              aria-label={`${item.label}: ${percent}% accuracy over ${item.attempts} questions`}
              className="h-1.5 overflow-hidden rounded-full bg-surface-3"
            >
              <BarFill percent={Math.max(percent, item.attempts > 0 ? 2 : 0)} tone={tone} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BarFill({ percent, tone }: { percent: number; tone: string }) {
  return (
    <div className={cn("bar-grow h-full rounded-full", tone)} style={{ width: `${percent}%` }} />
  );
}
