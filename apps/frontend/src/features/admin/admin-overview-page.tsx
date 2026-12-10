"use client";

import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { adminService } from "@/services";
import { Badge, Card, CardTitle, StatCard } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { SkeletonList } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";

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
  const questions = useApi(() => adminService.questions({ page: 1 }), [], {
    key: "admin:questions:all:1",
  });
  const published = useApi(() => adminService.questions({ status: "published", page: 1 }), [], {
    key: "admin:questions:published:1",
  });
  const review = useApi(() => adminService.questions({ status: "in_review", page: 1 }), [], {
    key: "admin:questions:in_review:1",
  });
  const isAdmin = user?.role === "admin";
  const users = useApi(() => adminService.users(1), [], { key: "admin:users:1", enabled: isAdmin });
  const audit = useApi(() => adminService.audit({ page: 1 }), [], {
    key: "admin:audit::1",
    enabled: isAdmin,
  });
  const openReports = useApi(() => adminService.questionReports({ status: "open", page: 1 }), [], {
    key: "admin:reports:open:1",
  });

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
