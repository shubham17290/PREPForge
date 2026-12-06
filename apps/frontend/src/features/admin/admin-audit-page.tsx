"use client";

import { useState } from "react";
import { useApi } from "@/hooks/use-api";
import { adminService } from "@/services";
import { Badge, Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";

export function AdminAuditPage() {
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const list = useApi(
    () => adminService.audit({ entity_type: entityType || undefined, page }),
    [entityType, page],
    { key: `admin:audit:${entityType}:${page}` },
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
      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />
    </div>
  );
}
