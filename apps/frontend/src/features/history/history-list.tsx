"use client";
// Practice history — owner-scoped, filterable, paginated session list.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { practiceService } from "@/services";
import { Badge, Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDateTime, formatMarks } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/route-progress-store";

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "completed", label: "Completed" },
  { value: "in_progress", label: "In Progress" },
  { value: "abandoned", label: "Abandoned" },
] as const;

const MODE_FILTERS = [
  { value: "", label: "All" },
  { value: "topic", label: "Topic" },
  { value: "subject", label: "Subject" },
  { value: "year", label: "Year" },
  { value: "difficulty", label: "Difficulty" },
  { value: "mistake", label: "Mistake" },
  { value: "custom", label: "Custom" },
] as const;

function statusTone(status: string): "neutral" | "info" | "success" | "warning" | "danger" {
  if (status === "completed" || status === "submitted") return "success";
  if (status === "in_progress") return "warning";
  return "neutral";
}

function statusLabel(status: string): string {
  if (status === "in_progress") return "In Progress";
  if (status === "completed" || status === "submitted") return "Completed";
  if (status === "abandoned") return "Abandoned";
  return status;
}

export function HistoryList() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");

  const { data, initialLoading, fetching, error, retry } = useApi(
    () =>
      practiceService.history({
        page,
        page_size: 20,
        ...(status ? { status } : {}),
        ...(mode ? { mode } : {}),
      }),
    [page, status, mode],
    { key: `history:${page}:${status}:${mode}` },
  );

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "History" }]}
        eyebrow="Session log"
        title="Practice history"
        description="Your past practice sessions — newest first."
        badge={
          fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
            <Icon name="practice" size={15} />
            New session
          </Link>
        }
      />

      <div className="mb-6 space-y-3 rounded-lg2 border border-line bg-surface p-4">
        <FilterRow
          label="Status"
          items={STATUS_FILTERS}
          value={status}
          testPrefix="filter-status"
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
        <FilterRow
          label="Mode"
          items={MODE_FILTERS}
          value={mode}
          testPrefix="filter-mode"
          onChange={(v) => {
            setMode(v);
            setPage(1);
          }}
        />
      </div>

      {initialLoading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="history"
          message={
            status || mode
              ? "No sessions match these filters."
              : "No practice sessions yet. Start one →"
          }
          cta="Start practice"
          onCta={() => pushWithProgress(router, "/practice")}
        />
      ) : (
        <div className={cn("transition-opacity", fetching && "opacity-70")}>
          <ul className="flex flex-col gap-3">
            {(data?.items ?? []).map((session) => {
              const resumable = session.status === "in_progress";
              return (
                <li key={session.id} data-testid="history-item">
                  <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={statusTone(session.status)} dot>
                          {statusLabel(session.status)}
                        </Badge>
                        <Badge tone="info" className="capitalize">
                          {session.mode}
                        </Badge>
                        {session.timed && <Badge tone="neutral">Timed</Badge>}
                        <Badge tone="neutral">{session.total_questions} Qs</Badge>
                      </div>
                      <p className="mt-2.5 text-xs text-muted">
                        Started {formatDateTime(session.started_at)}
                        {session.ended_at && ` · Ended ${formatDateTime(session.ended_at)}`}
                      </p>
                      {session.summary ? (
                        <p className="mt-1.5 text-sm">
                          <span className="font-semibold text-success">
                            {session.summary.correct} correct
                          </span>
                          <span className="text-secondary">
                            {" "}
                            · {session.summary.incorrect} incorrect · {session.summary.skipped}{" "}
                            skipped
                          </span>
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm font-medium text-warning">
                          In progress — resume to continue
                        </p>
                      )}
                      {session.score && (
                        <p className="mt-1 font-mono text-xs text-muted">
                          Score{" "}
                          <strong className="text-ink">
                            {formatMarks(session.score.total_marks)}
                          </strong>{" "}
                          / {formatMarks(session.score.max_marks)}
                          {session.score.negative_marks > 0 &&
                            ` · −${formatMarks(session.score.negative_marks)} penalty`}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {resumable ? (
                        <Link
                          href={`/practice/${session.id}`}
                          data-testid={`resume-${session.id}`}
                          className={buttonVariants({ variant: "primary", size: "sm" })}
                        >
                          Resume →
                        </Link>
                      ) : session.status === "completed" ||
                        session.status === "submitted" ||
                        session.status === "abandoned" ? (
                        <Link
                          href={`/results/${session.id}`}
                          data-testid={`view-result-${session.id}`}
                          className={buttonVariants({ variant: "secondary", size: "sm" })}
                        >
                          View result
                        </Link>
                      ) : null}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} busy={fetching} />
        </div>
      )}
    </div>
  );
}

function FilterRow({
  label,
  items,
  value,
  testPrefix,
  onChange,
}: {
  label: string;
  items: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  testPrefix: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-14 shrink-0 text-xs font-medium text-secondary">{label}</span>
      {items.map((f) => {
        const active = value === f.value;
        return (
          <button
            key={f.value || "all"}
            type="button"
            onClick={() => onChange(f.value)}
            aria-pressed={active}
            data-testid={`${testPrefix}-${f.value || "all"}`}
            className={cn(
              "rounded-md2 border px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "border-line-strong bg-surface-3 text-ink"
                : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink",
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
