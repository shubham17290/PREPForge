"use client";

import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { adminService } from "@/services";
import { ApiError } from "@/lib/api";
import { Badge, Card } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import type { QuestionReportStatus } from "@/types/api";
import { Modal, useToast } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";

const REPORT_STATUS_TABS: Array<{ value: QuestionReportStatus | ""; label: string }> = [
  { value: "open", label: "Open" },
  { value: "reviewed", label: "Reviewed" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "", label: "All" },
];

const REASON_LABELS: Record<string, string> = {
  wrong_answer: "Wrong answer key",
  ambiguous: "Ambiguous wording",
  typo: "Typo / grammar",
  broken_content: "Broken formula / figure",
  duplicate: "Duplicate question",
  other: "Other",
};

export function AdminReportsPage() {
  const [status, setStatus] = useState<QuestionReportStatus | "">("open");
  const [page, setPage] = useState(1);
  const [resolving, setResolving] = useState<{
    id: string;
    target: "resolved" | "dismissed" | "reviewed";
    body: string;
  } | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const list = useApi(
    () => adminService.questionReports({ status: status || undefined, page }),
    [status, page],
    { key: `admin:reports:${status}:${page}` },
  );

  async function submitResolution(event: React.FormEvent) {
    event.preventDefault();
    if (!resolving) return;
    if (resolving.target !== "reviewed" && note.trim().length === 0) {
      toast.notify("Add a short moderator note before closing this report.", "error");
      return;
    }
    setSaving(true);
    try {
      await adminService.resolveQuestionReport(resolving.id, {
        status: resolving.target,
        ...(note.trim() ? { resolution: note.trim() } : {}),
      });
      toast.notify(
        resolving.target === "reviewed" ? "Marked as reviewed" : `Report ${resolving.target}`,
        "success",
      );
      setResolving(null);
      setNote("");
      list.retry();
    } catch (error) {
      toast.notify(error instanceof ApiError ? error.message : "Could not update report", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Report queue" }]}
        eyebrow="Quality loop"
        title="Student question reports"
        description="Triage student-flagged issues. Resolving a report lets the student flag any new issue on the question."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
      />

      <div
        className="mb-5 flex flex-wrap gap-1.5"
        role="group"
        aria-label="Filter reports by status"
      >
        {REPORT_STATUS_TABS.map((tab) => {
          const active = status === tab.value;
          return (
            <button
              key={tab.value || "all"}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
              className={cn(
                "rounded-md2 border px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "border-line-strong bg-surface-3 text-ink"
                  : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {list.initialLoading ? (
        <SkeletonList rows={4} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : (list.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="flag"
          message={
            status === "open"
              ? "No open reports — the queue is clear."
              : "No reports in this state."
          }
        />
      ) : (
        <div className="space-y-3.5">
          {(list.data?.items ?? []).map((report) => {
            const actionable = report.status === "open" || report.status === "reviewed";
            return (
              <Card key={report.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        report.status === "open"
                          ? "warning"
                          : report.status === "resolved"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {report.status}
                    </Badge>
                    <Badge tone="danger">{REASON_LABELS[report.reason] ?? report.reason}</Badge>
                    <span className="text-xs text-muted">
                      {report.question.subject.name}
                      {report.question.topic ? ` · ${report.question.topic.name}` : ""} · GATE{" "}
                      {report.question.gate_year}
                    </span>
                  </div>
                  <span className="text-xs text-muted">{formatDateTime(report.created_at)}</span>
                </div>

                <p className="mt-3 text-sm font-medium leading-relaxed text-ink">
                  {report.question.body}
                </p>
                {report.detail && (
                  <p className="mt-2.5 rounded-md2 border border-line bg-bg/50 px-3.5 py-2.5 text-sm text-ink/90">
                    <span className="font-semibold text-muted">Student note: </span>
                    {report.detail}
                  </p>
                )}
                {report.resolution && (
                  <p className="mt-2.5 rounded-md2 border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-secondary">
                    <span className="font-medium text-ink">Moderator note: </span>
                    {report.resolution}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/admin/questions/${report.question.id}/edit`}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                  >
                    <Icon name="eye" size={15} />
                    Inspect question ({report.question.status})
                  </Link>
                  {actionable && (
                    <div className="flex flex-wrap gap-2">
                      {report.status === "open" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setResolving({
                              id: report.id,
                              target: "reviewed",
                              body: report.question.body,
                            });
                            setNote(report.resolution ?? "");
                          }}
                        >
                          Mark reviewed
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger hover:bg-danger-soft"
                        onClick={() => {
                          setResolving({
                            id: report.id,
                            target: "dismissed",
                            body: report.question.body,
                          });
                          setNote("");
                        }}
                      >
                        Dismiss
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setResolving({
                            id: report.id,
                            target: "resolved",
                            body: report.question.body,
                          });
                          setNote("");
                        }}
                      >
                        Resolve
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />

      <Modal
        open={Boolean(resolving)}
        title={
          resolving?.target === "resolved"
            ? "Resolve report"
            : resolving?.target === "dismissed"
              ? "Dismiss report"
              : "Mark report reviewed"
        }
        description={resolving?.body}
        onClose={() => setResolving(null)}
      >
        <form onSubmit={(e) => void submitResolution(e)} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold text-ink">
              Moderator note{" "}
              {resolving?.target !== "reviewed" && <span className="text-danger">*</span>}
            </span>
            <textarea
              className={cn(CONTROL_BASE, "min-h-[100px] resize-y")}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Describe the fix, revision, or why no change is needed."
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResolving(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={resolving?.target === "dismissed" ? "danger" : "primary"}
              loading={saving}
            >
              Confirm
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
