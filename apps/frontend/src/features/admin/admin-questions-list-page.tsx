"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { adminService, type AdminQuestion } from "@/services";
import { Badge, Card } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { Modal, useToast } from "@/components/ui/overlay";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatMarks } from "@/lib/format";
import { cn } from "@/lib/utils";
import { statusTone } from "./admin-question-shared";
import { pushWithProgress } from "@/lib/route-progress-store";

const STATUS_TABS = ["", "draft", "in_review", "published", "rejected", "archived"] as const;

export function AdminQuestionsPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const router = useRouter();
  const list = useApi(
    () => adminService.questions({ status: statusFilter || undefined, page }),
    [statusFilter, page],
    { key: `admin:questions:${statusFilter || "all"}:${page}` },
  );
  const toast = useToast();
  const [rejecting, setRejecting] = useState<AdminQuestion | null>(null);
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const items = list.data?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.body.toLowerCase().includes(q) ||
        item.subject.name.toLowerCase().includes(q) ||
        (item.topic?.name.toLowerCase().includes(q) ?? false),
    );
  }, [list.data, query]);

  async function publish(question: AdminQuestion) {
    setBusyId(question.id);
    try {
      await adminService.publishQuestion(question.id);
      toast.notify("Question published ✓", "success");
      list.retry();
    } catch (error) {
      toast.notify(error instanceof ApiError ? error.message : "Publish failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function reject() {
    if (!rejecting) return;
    if (reason.trim().length < 10) {
      toast.notify("Provide a rejection reason of at least 10 characters.", "error");
      return;
    }
    setBusyId(rejecting.id);
    try {
      await adminService.rejectQuestion(rejecting.id, reason.trim());
      toast.notify("Question rejected", "info");
      setRejecting(null);
      setReason("");
      list.retry();
    } catch (error) {
      toast.notify(error instanceof ApiError ? error.message : "Reject failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Questions" }]}
        eyebrow="Content studio"
        title="Questions"
        description="Author, review, and publish immutable question versions. Authors cannot publish their own work."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          isAdmin ? (
            <Link href="/admin/questions/new" className={buttonVariants({ variant: "primary" })}>
              <Icon name="edit" size={16} />
              New question
            </Link>
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {STATUS_TABS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status || "all"}
                type="button"
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                aria-pressed={active}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition-colors",
                  active
                    ? "border-line-strong bg-surface-3 text-ink"
                    : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
                )}
              >
                {status ? status.replace("_", " ") : "All"}
              </button>
            );
          })}
        </div>
        <div className="w-full sm:w-64">
          <Input
            leadingIcon="search"
            placeholder="Filter this page…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter questions"
            className="h-9 min-h-0 py-1.5 text-xs"
          />
        </div>
      </div>

      {list.initialLoading ? (
        <SkeletonList rows={5} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon="layers"
          message={query ? `No questions match “${query}”.` : "No questions in this state yet."}
          cta={isAdmin ? "Create a question" : undefined}
          onCta={isAdmin ? () => pushWithProgress(router, "/admin/questions/new") : undefined}
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-4 py-3">
                  Question
                </th>
                <th scope="col" className="px-4 py-3">
                  Type
                </th>
                <th scope="col" className="px-4 py-3">
                  Marks
                </th>
                <th scope="col" className="px-4 py-3">
                  Year
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredItems.map((question) => {
                const reviewable = question.status === "draft" || question.status === "in_review";
                const ownWork = Boolean(
                  user &&
                  (question as AdminQuestion & { createdById?: string }).createdById === user.id,
                );
                return (
                  <tr key={question.id} className="transition-colors hover:bg-surface-2/35">
                    <td className="max-w-md px-4 py-3.5">
                      <Link
                        href={`/admin/questions/${question.id}/edit`}
                        className="line-clamp-2 font-medium leading-snug text-ink hover:text-secondary"
                      >
                        {question.body}
                      </Link>
                      <p className="mt-1 text-xs text-muted">
                        {question.subject.name}
                        {question.topic ? ` · ${question.topic.name}` : ""} · v{question.version}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone="info">{question.questionType.code.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs">{formatMarks(question.marks)}</td>
                    <td className="px-4 py-3.5 font-mono text-xs">{question.gateYear}</td>
                    <td className="px-4 py-3.5">
                      <Badge tone={statusTone[question.status]}>
                        {question.status.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/admin/questions/${question.id}/edit`}
                          className={buttonVariants({ variant: "ghost", size: "sm" })}
                        >
                          {!isAdmin
                            ? "Review"
                            : question.status === "published"
                              ? "Revise"
                              : "Edit"}
                        </Link>
                        {reviewable && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"

                              loading={busyId === question.id}
                              disabled={ownWork}
                              title={
                                ownWork
                                  ? "Authors cannot publish their own questions"
                                  : "Publish question"
                              }
                              onClick={() => void publish(question)}
                            >
                              Publish
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-danger hover:bg-danger-soft"
                              disabled={busyId !== null || ownWork}
                              onClick={() => setRejecting(question)}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />

      <Modal
        open={Boolean(rejecting)}
        title="Reject question"
        description="Shared with the author so they can correct and resubmit."
        onClose={() => setRejecting(null)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void reject();
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label="Reason (10–500 characters)"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            hint="Be specific about the answer key, options, or wording issue."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busyId === rejecting?.id}>
              Reject question
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ─── Editor ─────────────────────────────────────────────────────────────────
