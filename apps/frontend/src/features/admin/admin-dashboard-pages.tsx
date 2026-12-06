"use client";
// Admin overview, audit log explorer, and user management (roles + status).
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { adminService, type AdminUserRow } from "@/services";
import { ApiError } from "@/lib/api";
import { Badge, Card, CardTitle, StatCard } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE, Select } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDateTime } from "@/utils/format";
import type { QuestionReportStatus } from "@/types/api";
import { Modal, useToast } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";

const ADMIN_TILES: Array<{
  href: string;
  label: string;
  desc: string;
  icon: IconName;
  adminOnly?: boolean;
}> = [
  {
    href: "/admin/questions",
    label: "Question studio",
    desc: "Review & publish versions",
    icon: "layers",
  },
  {
    href: "/admin/reports",
    label: "Report queue",
    desc: "Triage student error reports",
    icon: "flag",
  },
  {
    href: "/admin/subjects",
    label: "Subjects",
    desc: "Manage subject catalog",
    icon: "subjects",
    adminOnly: true,
  },
  {
    href: "/admin/topics",
    label: "Topics",
    desc: "Maintain syllabus taxonomy",
    icon: "filter",
    adminOnly: true,
  },
  {
    href: "/admin/users",
    label: "Users",
    desc: "Roles & account status",
    icon: "user",
    adminOnly: true,
  },
  {
    href: "/admin/audit",
    label: "Audit log",
    desc: "Immutable governance trail",
    icon: "shield",
    adminOnly: true,
  },
];

export function AdminDashboardPage() {
  const { user } = useAuth();
  const questions = useApi(() => adminService.questions({ page: 1 }), []);
  const published = useApi(() => adminService.questions({ status: "published", page: 1 }), []);
  const review = useApi(() => adminService.questions({ status: "in_review", page: 1 }), []);
  const isAdmin = user?.role === "admin";
  const users = useApi(() => adminService.users(1), [], { enabled: isAdmin });
  const audit = useApi(() => adminService.audit({ page: 1 }), [], { enabled: isAdmin });
  const openReports = useApi(() => adminService.questionReports({ status: "open", page: 1 }), []);

  const initialLoading =
    questions.initialLoading ||
    published.initialLoading ||
    openReports.initialLoading ||
    (isAdmin && audit.initialLoading);
  const totalQuestions = questions.data?.meta?.total ?? 0;
  const publishedTotal = published.data?.meta?.total ?? 0;

  return (
    <div className="mx-auto max-w-content space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        eyebrow="Governance"
        title="Admin console"
        description="Platform content lifecycle, taxonomy, access control, and audit trail."
        badge={
          <Badge tone="neutral" className="capitalize">
            {user?.role}
          </Badge>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {ADMIN_TILES.filter((t) => !t.adminOnly || user?.role === "admin").map((tile) => (
          <Link key={tile.href} href={tile.href} className="group rounded-lg2">
            <Card interactive className="h-full p-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary">
                <Icon name={tile.icon} size={17} />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink group-hover:text-ink">
                {tile.label}
              </p>
              <p className="mt-0.5 text-xs text-secondary">{tile.desc}</p>
            </Card>
          </Link>
        ))}
      </div>

      {initialLoading ? (
        <SkeletonList rows={3} />
      ) : (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <StatCard label="Questions" icon="layers" value={totalQuestions} sub="All versions" />
          <StatCard
            label="Published"
            icon="check-circle"
            accent="neutral"
            emphasis
            value={
              totalQuestions > 0 ? `${Math.round((publishedTotal / totalQuestions) * 100)}%` : "—"
            }
            sub={`${publishedTotal} live in practice`}
          />
          <StatCard
            label="In review"
            icon="clock"
            accent="warning"
            value={review.data?.meta?.total ?? 0}
            sub="Awaiting reviewer"
          />
          <StatCard
            label="Open reports"
            icon="flag"
            accent="neutral"
            value={openReports.data?.meta?.total ?? 0}
            sub={
              isAdmin
                ? `${users.data?.meta?.total ?? 0} registered users`
                : "Awaiting moderator triage"
            }
          />
        </div>
      )}

      {isAdmin && (
        <Card>
          <CardTitle
            icon="shield"
            action={
              <Link
                href="/admin/audit"
                className="text-xs font-medium text-muted transition-colors hover:text-ink"
              >
                View full audit log →
              </Link>
            }
          >
            Latest audit activity
          </CardTitle>
          {(audit.data?.items ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-secondary">No audit entries yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {(audit.data?.items ?? []).slice(0, 6).map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{entry.action}</Badge>
                    <span className="text-muted">
                      <span className="font-medium text-ink">{entry.entity_type}</span> by{" "}
                      {entry.actor?.email ?? "system"}
                    </span>
                  </span>
                  <span className="text-xs text-muted">{formatDateTime(entry.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

export function AdminAuditPage() {
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const list = useApi(
    () => adminService.audit({ entity_type: entityType || undefined, page }),
    [entityType, page],
  );

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Audit log" }]}
        eyebrow="Governance"
        title="Audit log"
        description="Every administrative mutation, recorded with actor, timestamp, and before/after state."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <div className="w-48">
            <Select
              aria-label="Filter by entity type"
              value={entityType}
              onChange={(event) => {
                setEntityType(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All entities</option>
              {["questions", "subjects", "topics", "users", "practice_sessions"].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {list.initialLoading ? (
        <SkeletonList rows={6} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : (list.data?.items ?? []).length === 0 ? (
        <EmptyState icon="shield" message="No audit entries match." />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-4 py-3">
                  When
                </th>
                <th scope="col" className="px-4 py-3">
                  Actor
                </th>
                <th scope="col" className="px-4 py-3">
                  Action
                </th>
                <th scope="col" className="px-4 py-3">
                  Entity
                </th>
                <th scope="col" className="px-4 py-3">
                  After
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line font-mono text-xs">
              {list.data?.items.map((entry) => (
                <tr key={entry.id} className="hover:bg-surface-2/35">
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDateTime(entry.created_at)}
                  </td>
                  <td className="max-w-[200px] truncate px-4 py-3">{entry.actor?.email ?? "—"}</td>
                  <td className="px-4 py-3">
                    <Badge tone="info">{entry.action}</Badge>
                  </td>
                  <td className="px-4 py-3">{entry.entity_type}</td>
                  <td
                    className="max-w-[280px] truncate px-4 py-3 text-muted"
                    title={entry.after ? JSON.stringify(entry.after) : undefined}
                  >
                    {entry.after ? JSON.stringify(entry.after) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}

export function AdminUsersPage() {
  const { notify } = useToast();
  const { user: me } = useAuth();
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const list = useApi(() => adminService.users(page), [page]);

  async function updateUser(
    user: AdminUserRow,
    patch: { status?: "active" | "disabled"; role_code?: AdminUserRow["role"] },
    successMessage: string,
  ) {
    setBusyId(user.id);
    try {
      await adminService.updateUser(user.id, patch);
      notify(successMessage, "success");
      list.retry();
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Update failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Users" }]}
        eyebrow="Access control"
        title="Users"
        description="Assign moderator/admin roles or disable compromised accounts. You cannot modify your own account."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
      />

      {list.initialLoading ? (
        <SkeletonList rows={6} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-4 py-3">
                  User
                </th>
                <th scope="col" className="px-4 py-3">
                  Role
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Joined
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(list.data?.items ?? []).map((user) => {
                const isSelf = me?.id === user.id;
                const busy = busyId === user.id;
                return (
                  <tr key={user.id} className="hover:bg-surface-2/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">
                        {user.full_name}
                        {isSelf && (
                          <span className="ml-2 text-xs font-normal text-muted">(you)</span>
                        )}
                      </p>
                      <p className="text-xs text-muted">{user.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Role for ${user.email}`}
                        value={user.role}
                        disabled={isSelf || busy}
                        onChange={(e) =>
                          void updateUser(
                            user,
                            { role_code: e.target.value as AdminUserRow["role"] },
                            `Role updated to ${e.target.value}`,
                          )
                        }
                        className={cn(
                          "rounded-sm2 border border-[color:var(--input-border)] bg-bg px-2.5 py-1.5 text-xs font-medium capitalize text-ink hover:border-[color:var(--input-border-hover)] disabled:opacity-60",
                        )}
                      >
                        <option value="student">student</option>
                        <option value="moderator">moderator</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={user.status === "active" ? "neutral" : "danger"} dot>
                        {user.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {formatDateTime(user.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={user.status === "active" ? "ghost" : "secondary"}
                        className={
                          user.status === "active" ? "text-danger hover:bg-danger-soft" : "text-ink"
                        }
                        disabled={isSelf}
                        loading={busy}
                        onClick={() =>
                          void updateUser(
                            user,
                            { status: user.status === "active" ? "disabled" : "active" },
                            `User ${user.status === "active" ? "disabled" : "enabled"}`,
                          )
                        }
                      >
                        {user.status === "active" ? "Disable" : "Enable"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <Pagination meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}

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

      <Pagination meta={list.data?.meta} onPage={setPage} />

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
