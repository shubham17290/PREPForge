"use client";
// Session result — net marks equation, per-topic breakdown, full per-question review & explanations.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { practiceService } from "@/services";
import type { SessionResultQuestion } from "@/types/api";
import { Badge, Card, CardTitle, StatCard, difficultyTone } from "@/components/ui/card";
import { MathText } from "@/components/ui/math-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { AccuracyRing, accuracyToneClass } from "@/components/ui/charts";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatAccuracy, formatDateTime, formatMarks } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ReportQuestionDialog } from "./report-question-dialog";

type ReviewFilter = "all" | "incorrect" | "correct" | "skipped";

export function ResultPage({ sessionId }: { sessionId?: string }) {
  const params = useParams<{ sessionId: string }>();
  const id = sessionId ?? params.sessionId;
  const { data, initialLoading, error, retry } = useApi(
    () => {
      if (!id) return Promise.reject(new Error("Missing session"));
      return practiceService.result(id);
    },
    [id],
    { key: `results:${id}`, staleTime: 300_000 },
  );

  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [openExplanation, setOpenExplanation] = useState<string | null>(null);

  const filteredQuestions = useMemo(() => {
    const list = data?.questions ?? [];
    if (reviewFilter === "all") return list;
    if (reviewFilter === "skipped") return list.filter((q) => !q.attempted);
    if (reviewFilter === "correct") return list.filter((q) => q.attempted && q.correct);
    return list.filter((q) => q.attempted && !q.correct);
  }, [data, reviewFilter]);

  if (initialLoading) {
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={6} />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState
          error={error ?? { code: "UNKNOWN", message: "Result unavailable." }}
          retry={retry}
        />
      </div>
    );
  }

  const { summary, score } = data;
  const accuracy = summary.attempted > 0 ? summary.correct / summary.attempted : 0;
  const scoreRatio = score.max_marks > 0 ? Math.max(0, score.total_marks / score.max_marks) : 0;
  const grossMarks =
    score.gross_marks ?? Math.round((score.total_marks + score.negative_marks) * 1000) / 1000;

  const verdict: { title: string; icon: IconName; tone: string } =
    summary.attempted === 0
      ? { title: "Session reviewed", icon: "info", tone: "text-muted" }
      : accuracy >= 0.8
        ? { title: "Outstanding command!", icon: "trophy", tone: "text-success" }
        : accuracy >= 0.6
          ? { title: "Well done — solid accuracy", icon: "check-circle", tone: "text-success" }
          : accuracy >= 0.45
            ? { title: "Good effort — closing the gaps", icon: "trend-up", tone: "text-warning" }
            : {
                title: "Keep practicing — every miss is a map",
                icon: "target",
                tone: "text-danger",
              };

  const mistakeQuestions = (data.questions ?? []).filter((q) => q.attempted && !q.correct);

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "History", href: "/history" },
          { label: "Session result" },
        ]}
        eyebrow="Session report"
        title="Result & answer review"
        description={`Started ${formatDateTime(data.started_at)}${data.ended_at ? ` · Ended ${formatDateTime(data.ended_at)}` : ""}`}
        badge={
          <Badge tone="neutral">
            {data.timed ? "Timed" : "Untimed"} · {data.mode}
          </Badge>
        }
      />

      {/* Hero score card */}
      <div>
        <Card className="p-6 sm:p-8">
          <div className="grid items-center gap-8 lg:grid-cols-[auto_1fr_auto]">
            <div className="flex justify-center">
              <AccuracyRing
                value={scoreRatio}
                size={148}
                stroke={12}
                label={formatMarks(score.total_marks)}
                sublabel={`of ${formatMarks(score.max_marks)} marks`}
              />
            </div>

            <div className="text-center lg:text-left">
              <span
                className={cn("inline-flex items-center gap-2 text-sm font-semibold", verdict.tone)}
              >
                <Icon name={verdict.icon} size={17} />
                {verdict.title}
              </span>
              <p className="mt-3 text-4xl font-semibold tabular-nums tracking-tight text-ink sm:text-5xl">
                {formatAccuracy(accuracy)}
              </p>
              <p className="mt-1.5 text-sm text-secondary">
                {summary.correct} correct of {summary.attempted} attempted · {summary.skipped}{" "}
                skipped ({summary.skipped} unanswered)
              </p>

              {/* Net marks equation */}
              <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-2 rounded-md2 border border-line bg-bg px-4 py-2.5 font-mono text-xs sm:text-sm">
                <span className="text-muted">
                  Gross <strong className="text-success">+{formatMarks(grossMarks)}</strong>
                </span>
                <span className="text-muted">−</span>
                <span className="text-muted">
                  Penalty{" "}
                  <strong className="text-danger">{formatMarks(score.negative_marks)}</strong>
                </span>
                <span className="text-muted">=</span>
                <span className="font-semibold text-ink">Net {formatMarks(score.total_marks)}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 lg:w-48 lg:grid-cols-1">
              <MiniCount label="Correct" value={summary.correct} tone="success" />
              <MiniCount label="Incorrect" value={summary.incorrect} tone="danger" />
              <MiniCount label="Skipped" value={summary.skipped} tone="neutral" />
            </div>
          </div>
        </Card>
      </div>

      {/* Stat row (retains canonical labels) */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="Net score"
          icon="trophy"
          emphasis
          value={formatMarks(score.total_marks)}
          sub={`of ${formatMarks(score.max_marks)} max · ${formatMarks(grossMarks)} awarded`}
        />
        <StatCard
          label="Negative marks"
          icon="alert"
          accent="danger"
          value={formatMarks(score.negative_marks)}
          sub="MCQ penalties deducted"
        />
        <StatCard
          label="Attempted"
          icon="check-circle"
          accent="neutral"
          value={String(summary.attempted)}
          sub={`${summary.incorrect} incorrect`}
        />
        <StatCard
          label="Mode"
          icon="clock"
          accent="neutral"
          value={<span className="capitalize">{data.mode}</span>}
          sub={data.timed ? "Timed" : "Untimed"}
        />
      </div>

      {/* Per-topic + mistakes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle icon="target">Per-topic breakdown</CardTitle>
          {data.per_topic.length === 0 ? (
            <p className="py-4 text-center text-sm text-secondary">No attempts recorded.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {data.per_topic.map((topic, index) => {
                const percent =
                  topic.attempted > 0 ? Math.round((topic.correct / topic.attempted) * 100) : 0;
                const ratio = topic.attempted > 0 ? topic.correct / topic.attempted : 0;
                return (
                  <li key={topic.topic_id ?? `unassigned-${index}`}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">
                          {topic.topic_name ?? (topic.topic_id ? "Topic" : "Unassigned")}
                        </p>
                        {topic.subject_name && (
                          <p className="truncate text-[11px] text-muted">{topic.subject_name}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-secondary">
                        <span className={cn("font-semibold", accuracyToneClass(ratio))}>
                          {percent}%
                        </span>
                        {" · "}
                        {topic.correct}/{topic.attempted}
                      </span>
                    </div>
                    <div
                      role="img"
                      aria-label={`${percent}% correct`}
                      className="h-1.5 overflow-hidden rounded-full bg-surface-3"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full",
                          percent >= 60 ? "bg-success" : percent >= 45 ? "bg-warning" : "bg-danger",
                        )}
                        style={{ width: `${Math.max(percent, topic.attempted > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle icon="mistakes">Review your mistakes</CardTitle>
          {mistakeQuestions.length === 0 ? (
            <EmptyState
              icon="check-circle"
              message={
                summary.attempted === 0
                  ? "No questions were attempted in this session."
                  : "No mistakes — flawless session!"
              }
            />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {mistakeQuestions.slice(0, 5).map((question) => {
                const expanded = openExplanation === question.questionId;
                const explanation =
                  question.explanation ??
                  data.explanations.find((item) => item.question_id === question.questionId)
                    ?.explanation;
                return (
                  <li key={question.questionId}>
                    <button
                      type="button"
                      onClick={() => setOpenExplanation(expanded ? null : question.questionId)}
                      aria-expanded={expanded}
                      className="w-full rounded-md2 border border-line bg-bg p-3.5 text-left transition-colors hover:border-line-strong"
                    >
                      <p className="line-clamp-2 text-sm font-medium text-ink">
                        {question.body ?? `Question #${question.questionNumber}`}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone="info">{question.questionType.toUpperCase()}</Badge>
                          <Badge tone={difficultyTone(question.difficulty)}>
                            {question.difficulty}
                          </Badge>
                        </div>
                        <span className="text-xs font-medium text-secondary">
                          {expanded ? "Hide" : "Why?"} →
                        </span>
                      </div>
                    </button>
                    {expanded && (
                      <div className="mt-2 rounded-md2 border border-line bg-surface-2 p-3.5 text-sm">
                        <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-secondary">
                          Explanation
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed text-secondary">
                          {explanation || "Explanation will be available soon."}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Per-question answer review */}
      {data.questions.length > 0 && (
        <Card>
          <CardTitle
            icon="layers"
            action={
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Filter question review"
              >
                {(["all", "incorrect", "correct", "skipped"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setReviewFilter(f)}
                    aria-pressed={reviewFilter === f}
                    className={cn(
                      "rounded-md2 border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                      reviewFilter === f
                        ? "border-line-strong bg-surface-3 text-ink"
                        : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            }
          >
            Question-by-question review
          </CardTitle>

          {filteredQuestions.length === 0 ? (
            <p className="py-6 text-center text-sm text-secondary">No questions in this filter.</p>
          ) : (
            <ol className="flex flex-col gap-4">
              {filteredQuestions.map((q) => (
                <QuestionReviewCard key={q.questionVersionId} question={q} />
              ))}
            </ol>
          )}
        </Card>
      )}

      {/* Explanations (canonical section) */}
      <Card>
        <CardTitle icon="notes">Explanations</CardTitle>
        {data.explanations.length === 0 ? (
          <p className="py-2 text-center text-sm text-secondary">
            No explanations available for this session.
          </p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {data.explanations.map((entry, index) => (
              <li key={entry.question_id} className="py-3">
                <details open={index === 0} className="group">
                  <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-3 rounded-sm2 text-sm font-semibold text-ink hover:text-secondary">
                    <span>Explanation #{index + 1}</span>
                    <Icon
                      name="chevron-down"
                      size={16}
                      className="text-muted transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap rounded-md2 border border-line bg-bg p-3.5 text-sm leading-relaxed text-secondary">
                    <MathText text={entry.explanation} />
                  </p>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link
          href="/practice?mode=mistake"
          className={buttonVariants({ size: "lg", variant: "primary" })}
        >
          <Icon name="refresh" size={16} />
          Practice mistakes again
        </Link>
        <Link href="/practice" className={buttonVariants({ size: "lg", variant: "secondary" })}>
          New session
        </Link>
        <Link href="/dashboard" className={buttonVariants({ size: "lg", variant: "ghost" })}>
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}

function MiniCount({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "danger" | "neutral";
}) {
  const cls =
    tone === "success"
      ? "border-success/25 bg-success-soft text-success"
      : tone === "danger"
        ? "border-danger/25 bg-danger-soft text-danger"
        : "border-line bg-bg text-secondary";
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-md2 border px-3.5 py-2.5 lg:py-2",
        cls,
      )}
    >
      <span className="text-xs font-medium">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </div>
  );
}

function QuestionReviewCard({ question }: { question: SessionResultQuestion }) {
  const [expanded, setExpanded] = useState(false);
  const statusTone = !question.attempted ? "neutral" : question.correct ? "success" : "danger";
  const statusLabel = !question.attempted ? "Skipped" : question.correct ? "Correct" : "Incorrect";
  const hasBody = Boolean(question.body);

  return (
    <li
      className={cn(
        "rounded-md2 border bg-bg p-4 sm:p-5",
        !question.attempted
          ? "border-line"
          : question.correct
            ? "border-success/25"
            : "border-danger/25",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs font-bold text-muted">Q{question.questionNumber}</span>
          <Badge tone={statusTone}>{statusLabel}</Badge>
          <Badge tone="info">{question.questionType.toUpperCase()}</Badge>
          {question.topicName && <Badge tone="neutral">{question.topicName}</Badge>}
          <Badge tone={difficultyTone(question.difficulty)}>{question.difficulty}</Badge>
        </div>
        <div className="text-right font-mono text-xs">
          <span
            className={cn(
              "font-semibold",
              question.correct
                ? "text-success"
                : question.negativeMarksApplied > 0
                  ? "text-danger"
                  : "text-secondary",
            )}
          >
            {question.marksAwarded > 0 ? "+" : ""}
            {formatMarks(question.marksAwarded)}
          </span>
          <span className="ml-1 text-muted">/ {formatMarks(question.marks)}</span>
          {question.negativeMarksApplied > 0 && (
            <span className="ml-1.5 font-sans text-[11px] text-muted">
              (incl. −{formatMarks(question.negativeMarksApplied)} penalty)
            </span>
          )}
        </div>
      </div>

      {hasBody && (
        <p className="mt-3 whitespace-pre-wrap text-[15px] font-medium leading-relaxed text-ink">
          <MathText text={question.body} />
        </p>
      )}

      {/* Options review */}
      {question.options && question.options.length > 0 && (
        <ul className="mt-3.5 grid gap-2">
          {question.options.map((opt, idx) => {
            const isCorrect = Boolean(opt.isCorrect);
            const cls = isCorrect
              ? "border-success/50 bg-success-soft text-ink"
              : opt.selected
                ? "border-danger/50 bg-danger-soft text-ink"
                : "border-line bg-surface text-secondary";
            return (
              <li
                key={opt.id}
                className={cn(
                  "flex items-start gap-2.5 rounded-md2 border px-3 py-2.5 text-sm",
                  cls,
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border font-mono text-[10px] font-bold",
                    isCorrect
                      ? "border-success/70 bg-success-soft text-success"
                      : opt.selected
                        ? "border-danger/70 bg-danger-soft text-danger"
                        : "border-line-strong",
                  )}
                >
                  {isCorrect ? (
                    <Icon name="check" size={11} />
                  ) : opt.selected ? (
                    <Icon name="x" size={11} />
                  ) : (
                    String.fromCharCode(65 + idx)
                  )}
                </span>
                <span className="flex-1">
                  <MathText text={opt.body} />
                </span>
                {opt.selected && (
                  <span className="shrink-0 text-[10px] font-medium uppercase text-secondary">
                    You
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* NAT review */}
      {question.questionType.toLowerCase() === "nat" && (
        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
          <div
            className={cn(
              "rounded-md2 border px-3.5 py-2.5 text-sm",
              question.correct
                ? "border-success/35 bg-success-soft"
                : question.attempted
                  ? "border-danger/35 bg-danger-soft"
                  : "border-line bg-surface",
            )}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-secondary">
              Your answer
            </p>
            <p className="mt-0.5 font-mono font-semibold text-ink">
              {question.studentAnswer.numericAnswer ?? "—"}
            </p>
          </div>
          <div className="rounded-md2 border border-success/35 bg-success-soft px-3.5 py-2.5 text-sm">
            <p className="text-[11px] font-medium uppercase tracking-wider text-success">
              Accepted answer
            </p>
            <p className="mt-0.5 font-mono font-semibold text-ink">
              {question.correctRange
                ? `${formatMarks(question.correctRange.min)} to ${formatMarks(question.correctRange.max)}`
                : question.correctValue !== undefined
                  ? formatMarks(question.correctValue)
                  : "—"}
            </p>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          {(question.explanation || !hasBody) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              <Icon name={expanded ? "chevron-down" : "chevron-right"} size={14} />
              {expanded ? "Hide explanation" : "Show explanation"}
            </Button>
          )}
        </div>
        <ReportQuestionDialog questionId={question.questionId} />
      </div>
      {expanded && (question.explanation || !hasBody) && (
        <p className="mt-2 whitespace-pre-wrap rounded-md2 border border-line bg-surface-2 p-3.5 text-sm leading-relaxed text-secondary">
          <MathText text={question.explanation || "Explanation will be available soon."} />
        </p>
      )}
    </li>
  );
}
