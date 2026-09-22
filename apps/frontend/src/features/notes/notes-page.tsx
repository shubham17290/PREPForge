"use client";
// T24.4 — Notes list + CRUD (plain text, owner-scoped, paginated).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/lib/api";
import { notesService } from "@/services";
import type { NoteItem } from "@/types/api";
import { Card } from "@/components/ui/card";
import { Badge, difficultyTone } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { Breadcrumb, Pagination } from "@/components/layout/navigation";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatDate } from "@/utils/format";

export function NotesPage() {
  const [page, setPage] = useState(1);
  const { notify } = useToast();
  const router = useRouter();
  const { data, loading, error, retry } = useApi(
    () => notesService.list({ page, page_size: 20 }),
    [page],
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
    <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
      <Breadcrumb items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notes" }]} />
      <h1 className="mb-6 mt-3 text-2xl font-bold">Notes</h1>

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="📝"
          message="No notes yet — add one while practicing."
          cta="Start practice"
          onCta={() => router.push("/practice")}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(data?.items ?? []).map((note) => (
              <li key={note.id}>
                <Card
                  className="cursor-pointer transition-shadow hover:shadow-med"
                  // click card to edit
                >
                  <div onClick={() => openEdit(note)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openEdit(note)}>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{note.body}</p>
                    {note.question && (
                      <p className="mt-2 line-clamp-2 text-xs text-muted">{note.question.body}</p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {note.question?.subject && (
                        <Badge tone="info">{note.question.subject.name}</Badge>
                      )}
                      {note.question?.topic && (
                        <Badge tone="neutral">{note.question.topic.name}</Badge>
                      )}
                      {note.question?.difficulty && (
                        <Badge tone={difficultyTone(note.question.difficulty)}>
                          {note.question.difficulty}
                        </Badge>
                      )}
                      <span className="text-xs text-muted">Updated {formatDate(note.updated_at)}</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {note.question && (
                      <Link
                        href={`/questions/${note.question.id}`}
                        className="touch-target inline-flex items-center rounded-md2 border border-line px-3 text-sm font-medium hover:border-primary"
                      >
                        Open question
                      </Link>
                    )}
                    <Button variant="secondary" size="sm" onClick={() => openEdit(note)}>
                      Edit
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} />
        </>
      )}

      <Modal open={!!editing} title="Edit note" onClose={closeEdit}>
        <label htmlFor="note-body" className="text-sm font-medium">
          Your note (plain text, 1–1000 chars)
        </label>
        <textarea
          id="note-body"
          data-testid="note-editor"
          className="mt-2 min-h-[120px] w-full rounded-md2 border border-line bg-surface p-3 text-sm leading-relaxed focus:border-primary focus:outline-none"
          value={draftBody}
          onChange={(e) => setDraftBody(e.target.value)}
          maxLength={1000}
          placeholder="Write your note..."
        />
        <p className="mt-1 text-xs text-muted">{draftBody.length} / 1000</p>
        <div className="mt-4 flex justify-between gap-2">
          <Button variant="secondary" onClick={onDelete} disabled={saving}>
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
