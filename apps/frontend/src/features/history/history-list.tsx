"use client";
// T24.2 — History list: owner-scoped, paginated, filterable session list.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { practiceService } from "@/services";
import type { HistoryItem } from "@/types/api";
import { Card, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { Breadcrumb, Pagination } from "@/components/layout/navigation";
import { formatDateTime } from "@/utils/format";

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
  if (status === "abandoned") return "neutral";
  return "neutral";
}

function statusLabel(status: string): string {
  if (status === "in_progress") return "In Progress";
  if (status === "completed") return "Completed";
  if (status === "submitted") return "Completed";
  if (status === "abandoned") return "Abandoned";
  return status;
}

export function HistoryList() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");

  const { data, loading, error, retry } = useApi(
    () => practiceService.history({ page, page_size: 20, ...(status ? { status } : {}), ...(mode ? { mode } : {}) }),
    [page, status, mode],
  );

  function onStatus(newStatus: string) {
    setStatus(newStatus);
    setPage(1);
  }

  function onMode(newMode: string) {
    setMode(newMode);
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
      <Breadcrumb items={[{ label: "Dashboard", href: "/dashboard" }, { label: "History" }]} />
      <h1 className="mb-1 mt-3 text-2xl font-bold">Practice history</h1>
      <p className="mb-6 text-sm text-muted">Your past practice sessions — newest first.</p>

      <div className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Status</span>
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value || "all-status"}
              type="button"
              onClick={() => onStatus(f.value)}
              aria-pressed={status === f.value}
              data-testid={`filter-status-${f.value || "all"}`}
              className={`rounded-full px-3 py-1 text-sm font-medium ${status === f.value ? "bg-primary text-fill-ink" : "border border-line bg-surface text-muted hover:border-primary"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Mode</span>
          {MODE_FILTERS.map((f) => (
            <button
              key={f.value || "all-mode"}
              type="button"
              onClick={() => onMode(f.value)}
              aria-pressed={mode === f.value}
              data-testid={`filter-mode-${f.value || "all"}`}
              className={`rounded-full px-3 py-1 text-sm font-medium ${mode === f.value ? "bg-primary text-fill-ink" : "border border-line bg-surface text-muted hover:border-primary"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="📭"
          message="No practice sessions yet. Start one →"
          cta="Start practice"
          onCta={() => router.push("/practice")}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(data?.items ?? []).map((session) => (
              <li key={session.id} data-testid="history-item">
                <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={statusTone(session.status)}>{statusLabel(session.status)}</Badge>
                      <Badge tone="info">{session.mode}</Badge>
                      {session.timed && <Badge tone="warning">Timed</Badge>}
                      <Badge tone="neutral">{session.total_questions} Qs</Badge>
                    </div>
                    <p className="mt-2 text-sm text-muted">
                      Started {formatDateTime(session.started_at)}
                      {session.ended_at && ` · Ended ${formatDateTime(session.ended_at)}`}
                    </p>
                    {session.summary ? (
                      <p className="mt-1 text-sm">
                        <span className="font-medium text-success">{session.summary.correct} correct</span>
                        <span className="text-muted"> · {session.summary.incorrect} incorrect</span>
                        <span className="text-muted"> · {session.summary.skipped} skipped</span>
                        <span className="text-muted"> · {session.summary.attempted} attempted</span>
                      </p>
                    ) : (
                      <p className="mt-1 text-sm font-medium text-warning">In progress — resume to continue</p>
                    )}
                    {session.score && (
                      <p className="mt-1 text-sm text-muted">
                        Net score{" "}
                        {Math.round((session.score.total_marks - session.score.negative_marks) * 100) / 100} /{" "}
                        {session.score.max_marks}
                        {session.score.negative_marks ? ` · Negative ${session.score.negative_marks}` : ""}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {session.status === "in_progress" ? (
                      <Link
                        href={`/practice/${session.id}`}
                        data-testid={`resume-${session.id}`}
                        className="touch-target inline-flex items-center rounded-md2 bg-primary px-4 text-sm font-medium text-fill-ink hover:bg-primary/90"
                      >
                        Resume
                      </Link>
                    ) : session.status === "completed" || session.status === "submitted" ? (
                      <Link
                        href={`/results/${session.id}`}
                        data-testid={`view-result-${session.id}`}
                        className="touch-target inline-flex items-center rounded-md2 border border-line px-4 text-sm font-medium hover:border-primary"
                      >
                        View result
                      </Link>
                    ) : session.status === "abandoned" ? (
                      <Link
                        href={`/results/${session.id}`}
                        data-testid={`view-result-${session.id}`}
                        className="touch-target inline-flex items-center rounded-md2 border border-line px-4 text-sm font-medium text-muted hover:border-primary"
                      >
                        View result
                      </Link>
                    ) : null}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}
