"use client";
// ADM-SUBJ / ADM-TLC — Subject & topic CRUD tables with confirm modals (Phase 5 §16).
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/lib/api";
import {
  adminService,
  COMPLETE_LIST_PAGE_SIZE,
  type AdminSubject,
  type AdminTopic,
} from "@/services";
import { Card, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Modal, useToast } from "@/components/ui/overlay";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { cn } from "@/lib/utils";
export function AdminSubjectsPage() {
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const list = useApi(() => adminService.subjects(page), [page], { key: `admin:subjects:${page}` });
  const [editing, setEditing] = useState<AdminSubject | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState<AdminSubject | null>(null);

  async function run(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    try {
      await action();
      notify(successMessage, "success");
      list.retry();
      setEditing(null);
      setCreating(false);
      setConfirmingDelete(null);
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Request failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Subjects" }]}
        eyebrow="Taxonomy"
        title="Subjects"
        description="Create and organize the GATE CS & IT subject catalog."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            onClick={() => {
              setCreating(true);
              setCode("");
              setName("");
            }}
          >
            New subject
          </Button>
        }
      />

      {list.initialLoading ? (
        <SkeletonList rows={5} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-4 py-3">
                  Code
                </th>
                <th scope="col" className="px-4 py-3">
                  Name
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
              {(list.data?.items ?? []).map((subject) => (
                <tr key={subject.id} className="hover:bg-surface-2/35">
                  <td className="px-4 py-3 font-mono">{subject.code}</td>
                  <td className="px-4 py-3 font-medium">{subject.name}</td>
                  <td className="px-4 py-3">
                    <Badge tone={subject.isActive ? "success" : "danger"}>
                      {subject.isActive ? "active" : "inactive"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      className="touch-target rounded px-2 text-sm font-medium text-ink underline-offset-4 hover:underline"
                      onClick={() => {
                        setEditing(subject);
                        setName(subject.name);
                      }}
                    >
                      Edit
                    </button>
                    {subject.isActive && (
                      <button
                        type="button"
                        className="touch-target ml-2 rounded px-2 text-sm font-medium text-danger"
                        onClick={() => setConfirmingDelete(subject)}
                      >
                        Deactivate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(list.data?.items ?? []).length === 0 && (
            <EmptyState compact icon="subjects" message="No subjects yet." />
          )}
        </Card>
      )}

      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />

      <Modal open={creating} title="Create subject" onClose={() => setCreating(false)}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => adminService.createSubject({ code, name }), "Subject created");
          }}
        >
          <Input
            label="Code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            hint="lowercase letters/numbers, e.g. algorithms"
            mono
          />
          <Input
            label="Name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" loading={busy}>
            Create
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} title="Edit subject" onClose={() => setEditing(null)}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!editing) return;
            void run(
              () =>
                adminService.updateSubject(editing.id, {
                  name,
                }),
              "Subject updated",
            );
          }}
        >
          <Input
            label="Name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" loading={busy}>
            Save changes
          </Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(confirmingDelete)}
        title="Deactivate subject?"
        onClose={() => setConfirmingDelete(null)}
      >
        <p className="text-sm text-muted">
          “{confirmingDelete?.name}” will be hidden from students. Existing data is preserved.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmingDelete(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() =>
              confirmingDelete &&
              void run(
                () => adminService.deactivateSubject(confirmingDelete.id),
                "Subject deactivated",
              )
            }
          >
            Deactivate
          </Button>
        </div>
      </Modal>
    </div>
  );
}

export function AdminTopicsPage() {
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const list = useApi(() => adminService.topics({ page }), [page], {
    key: `admin:topics:all:${page}`,
  });
  const subjects = useApi(() => adminService.subjects(1, COMPLETE_LIST_PAGE_SIZE), [], {
    key: "admin:subjects:1:100",
    staleTime: 60_000,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminTopic | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<AdminTopic | null>(null);
  const [name, setName] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    try {
      await action();
      notify(successMessage, "success");
      list.retry();
      setEditing(null);
      setCreating(false);
      setConfirmingDelete(null);
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Request failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Topics" }]}
        eyebrow="Taxonomy"
        title="Topics"
        description="Granular syllabus topics mapped to their parent subject."
        badge={
          list.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            onClick={() => {
              setCreating(true);
              setName("");
              setSubjectId("");
            }}
          >
            New topic
          </Button>
        }
      />

      {list.initialLoading ? (
        <SkeletonList rows={5} />
      ) : list.error ? (
        <ErrorState error={list.error} retry={list.retry} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-4 py-3">
                  Topic
                </th>
                <th scope="col" className="px-4 py-3">
                  Subject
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
              {(list.data?.items ?? []).map((topic) => (
                <tr key={topic.id} className="hover:bg-surface-2/35">
                  <td className="px-4 py-3 font-medium">{topic.name}</td>
                  <td className="px-4 py-3 text-muted">{topic.subject.name}</td>
                  <td className="px-4 py-3">
                    <Badge tone={topic.isActive ? "success" : "danger"}>
                      {topic.isActive ? "active" : "inactive"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      className="touch-target rounded px-2 text-sm font-medium text-ink underline-offset-4 hover:underline"
                      onClick={() => {
                        setEditing(topic);
                        setName(topic.name);
                      }}
                    >
                      Edit
                    </button>
                    {topic.isActive && (
                      <button
                        type="button"
                        className="touch-target ml-2 rounded px-2 text-sm font-medium text-danger"
                        onClick={() => setConfirmingDelete(topic)}
                      >
                        Deactivate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(list.data?.items ?? []).length === 0 && (
            <EmptyState compact icon="subjects" message="No topics yet." />
          )}
        </Card>
      )}

      <Pagination meta={list.data?.meta} onPage={setPage} busy={list.fetching} />

      <Modal open={creating} title="Create topic" onClose={() => setCreating(false)}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () => adminService.createTopic({ subject_id: subjectId, name }),
              "Topic created",
            );
          }}
        >
          <Select
            required
            label="Subject"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
          >
            <option value="">Select subject…</option>
            {(subjects.data?.items ?? []).map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
          <Input
            label="Topic name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" loading={busy} disabled={!subjectId}>
            Create
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} title="Rename topic" onClose={() => setEditing(null)}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!editing) return;
            void run(() => adminService.updateTopic(editing.id, { name }), "Topic updated");
          }}
        >
          <Input
            label="Topic name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(confirmingDelete)}
        title="Deactivate topic?"
        onClose={() => setConfirmingDelete(null)}
      >
        <p className="text-sm text-muted">
          “{confirmingDelete?.name}” will be hidden from students. Existing data is preserved.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmingDelete(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() =>
              confirmingDelete &&
              void run(() => adminService.deactivateTopic(confirmingDelete.id), "Topic deactivated")
            }
          >
            Deactivate
          </Button>
        </div>
      </Modal>
    </div>
  );
}
