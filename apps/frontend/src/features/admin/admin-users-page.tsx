"use client";

import { useState } from "react";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { adminService, type AdminUserRow } from "@/services";
import { ApiError } from "@/lib/api";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";

export function AdminUsersPage() {
  const { notify } = useToast();
  const { user: me } = useAuth();
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const list = useApi(() => adminService.users(page), [page], { key: `admin:users:${page}` });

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
                          "rounded-sm2 border border-line bg-bg px-2.5 py-1.5 text-xs font-medium capitalize text-ink disabled:opacity-60",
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
      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />
    </div>
  );
}
