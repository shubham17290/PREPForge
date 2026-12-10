"use client";
// Notes list + inline edit/delete modal (plain text, owner-scoped, paginated).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/lib/api";
import { notesService } from "@/services";
import type { NoteItem } from "@/types/api";
import { Badge, Card, difficultyTone } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE } from "@/components/ui/field";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/route-progress-store";

export function NotesPage() {
  const [page, setPage] = useState(1);
  const { notify } = useToast();
  const router = useRouter();
  const { data, initialLoading, fetching, error, retry } = useApi(
    () => notesService.list({ page, page_size: 20 }),
    [page],
    { key: `notes:page:${page}` },
  );

  const [editing, setEditing] = useState<NoteItem | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [saving, setSaving] = useState(false);

  function openEdit(note: NoteItem) {
    setEditing(note);
    setDraftBody(note.body);
  }

  function closeEdit() {
    setEditing(null);
    setDraftBody("");
  }

  async function onUpdate() {
    if (!editing) return;
    const trimmed = draftBody.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    setSaving(true);
    try {
      await notesService.update(editing.id, { body: trimmed });
      notify("Note updated", "success");
      closeEdit();
      retry();
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Could not update note.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!editing) return;
    setSaving(true);
    try {
      await notesService.remove(editing.id);
      notify("Note deleted", "info");
      closeEdit();
      retry();
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Could not delete note.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notes" }]}
        eyebrow="Personal annotations"
        title="Notes"
        description="Concise reminders attached to questions you've practiced."
        badge={
          fetching ? (
            <Badge tone="primary" dot>
              Refreshing…
            </Badge>
          ) : undefined
        }
      />

      {initialLoading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="notes"
          message="No notes yet — add one while practicing."
          cta="Start practice"
          onCta={() => pushWithProgress(router, "/practice")}
        />
      ) : (
        <>
          <ul className="grid gap-3.5 md:grid-cols-2">
            {(data?.items ?? []).map((note) => (
              <li key={note.id}>
                <Card className="flex h-full flex-col justify-between">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                    {note.body}
                  </p>
                  <div className="mt-4">
                    {note.question && (
                      <p className="line-clamp-2 rounded-md2 border border-line bg-bg/40 px-3 py-2 text-xs text-muted">
                        {note.question.body}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {note.question?.subject && (
                        <Badge tone="info">{note.question.subject.name}</Badge>
                      )}
                      {note.question?.topic && (
                        <Badge tone="neutral">{note.question.topic.name}</Badge>
                      )}
                      {note.question?.difficulty && (
                        <Badge
                          tone={difficultyTone(note.question.difficulty)}
                          className="capitalize"
                        >
                          {note.question.difficulty}
                        </Badge>
                      )}
                      <span className="text-[11px] text-muted">
                        Updated {formatDate(note.updated_at)}
                      </span>
                    </div>
                    <div className="mt-3.5 flex items-center gap-2 border-t border-line pt-3">
                      {note.question && (
                        <Link
                          href={`/questions/${note.question.id}`}
                          className={buttonVariants({ variant: "secondary", size: "sm" })}
                        >
                          Open question
                        </Link>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => openEdit(note)}>
                        Edit
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} busy={fetching} />
        </>
      )}

      <Modal open={Boolean(editing)} title="Edit note" onClose={closeEdit}>
        <label htmlFor="note-body" className="text-[13px] font-semibold text-ink">
          Your note (plain text, 1–1000 chars)
        </label>
        <textarea
          id="note-body"
          data-testid="note-editor"
          className={cn(CONTROL_BASE, "mt-2 min-h-[130px] leading-relaxed")}
          value={draftBody}
          onChange={(e) => setDraftBody(e.target.value)}
          maxLength={1000}
          placeholder="Write your note..."
        />
        <p className="mt-1 text-right text-xs text-muted">{draftBody.length} / 1000</p>
        <div className="mt-4 flex justify-between gap-2">
          <Button
            variant="ghost"
            className="text-danger hover:bg-danger-soft"
            onClick={() => void onDelete()}
            disabled={saving}
          >
            Delete
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={closeEdit} disabled={saving}>
              Cancel
            </Button>
            <Button
              data-testid="note-save-button"
              onClick={() => void onUpdate()}
              loading={saving}
              disabled={draftBody.trim().length === 0}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
