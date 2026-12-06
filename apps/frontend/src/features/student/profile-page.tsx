"use client";

import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { subjectsService } from "@/services";
import { Card, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/route-progress-store";

export function ProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const subjects = useApi(() => subjectsService.list(), [], {
    key: "subjects:list",
    staleTime: 120_000,
  });
  const targetSubject = user?.target_subject_id
    ? (subjects.data?.items ?? []).find((subject) => subject.id === user.target_subject_id)
    : null;
  const initial = (user?.full_name || user?.email || "U").slice(0, 1).toUpperCase();

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
        eyebrow="Account"
        title="Your profile"
        description="Account details, appearance preferences, and session security."
      />

      <div className="space-y-5">
        <Card>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg2 border border-line bg-surface-2 text-xl font-semibold text-ink">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-ink">
                  {user?.full_name ?? "—"}
                </h2>
                <Badge tone="neutral" className="capitalize">
                  {user?.role ?? "student"}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-sm text-secondary">{user?.email ?? "—"}</p>
            </div>
          </div>

          <dl className="mt-5 divide-y divide-line-subtle border-t border-line-subtle">
            <Row
              label="Target subject"
              value={
                targetSubject?.name ?? (user?.target_subject_id ? "—" : "All GATE CS & IT subjects")
              }
            />
            <Row label="Member since" value={formatDate(user?.created_at)} />
          </dl>
        </Card>

        <Card>
          <h2 className="text-[15px] font-semibold text-ink">Preferences</h2>
          <div className="mt-3 flex items-center justify-between gap-4 rounded-md2 border border-line bg-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium text-ink">Color theme</p>
              <p className="text-xs text-muted">Pure-black dark or light — saved on this device.</p>
            </div>
            <ThemeToggle />
          </div>
        </Card>

        <Card>
          <h2 className="text-[15px] font-semibold text-ink">Security</h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-secondary">
              Need to rotate your password? Use a secure email reset link.
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => pushWithProgress(router, "/reset-password")}
              >
                <Icon name="lock" size={14} />
                Reset password
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft"
                onClick={() => {
                  void logout().then(() => pushWithProgress(router, "/login"));
                }}
              >
                <Icon name="logout" size={14} />
                Log out
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className={cn("text-right text-sm font-medium text-ink", className)}>{value}</dd>
    </div>
  );
}
