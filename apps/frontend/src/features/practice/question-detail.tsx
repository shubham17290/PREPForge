// PG-STD-QD — Standalone question view (student-safe: answers/explanations are never exposed by the API).
// Deep-linked from Bookmarks and Mistakes; keeps those screens free of 404s during the demo.
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { notesService, questionsService } from "@/services";
import type { NoteItem } from "@/types/api";
import { Badge, Card, CardTitle, difficultyTone } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/layout/navigation";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { useToast } from "@/components/ui/overlay";
import { ApiError } from "@/lib/api";

export function QuestionDetailPage({ questionId }: { questionId: string }) {
  const { data, loading, error, retry } = useApi(
    () => questionsService.get(questionId),
    [questionId],
  );
  const { notify } = useToast();
  const [note, setNote] = useState<NoteItem | null>(null);
  const [noteLoading, setNoteLoading] = useState(true);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteEditing, setNoteEditing] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    notesService
      .list({ page: 1, page_size: 100 })
      .then((page) => {
        if (cancelled) return;
        const found =
          (page.items ?? []).find((n) => n.question_id === questionId) ?? null;
        setNote(found);
        if (found) setNoteDraft(found.body);
      })
      .catch(() => {
        if (!cancelled) setNote(null);
      })
      .finally(() => {
        if (!cancelled) setNoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  async function saveNote() {
    const trimmed = noteDraft.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      if (note) {
        const updated = await notesService.update(note.id, { body: trimmed });
        setNote(updated);
        notify("Note updated", "success");
      } else {
        const created = await notesService.create({
          question_id: questionId,
          body: trimmed,
        });
        setNote(created);
        notify("Note saved", "success");
      }
      setNoteEditing(false);
    } catch (e) {
      notify(
        e instanceof ApiError ? e.message : "Could not save note.",
        "error",
      );
    } finally {
      setNoteSaving(false);
    }
  }

  async function deleteNote() {
    if (!note) return;
    setNoteSaving(true);
    try {
      await notesService.remove(note.id);
      setNote(null);
      setNoteDraft("");
      setNoteEditing(false);
      notify("Note deleted", "info");
    } catch (e) {
      notify(
        e instanceof ApiError ? e.message : "Could not delete note.",
        "error",
      );
    } finally {
      setNoteSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={4} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-8">
        <ErrorState
          error={error ?? { code: "UNKNOWN", message: "Question unavailable." }}
          retry={retry}
        />
      </div>
    );
  }

  const subject = data.subject;
  const topic = data.topic;

  return (
    <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
      <Breadcrumb
        items={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Question" },
        ]}
      />

      <header className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Question preview</h1>
          <p className="mt-1 text-sm text-muted">
            Saved from a practice session — review it, then jump straight into a
            focused set.
          </p>
        </div>
        <span
          aria-hidden="true"
          className="rounded-full bg-[color:var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[color:var(--accent-ink)]"
        >
          {data.type_code.toUpperCase()}
        </span>
      </header>

      {/* Question body + metadata */}
      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="info">{subject.name}</Badge>
          {topic && <Badge tone="neutral">{topic.name}</Badge>}
          <Badge tone="neutral">GATE {data.gate_year}</Badge>
          <Badge tone={difficultyTone(data.difficulty)}>
            {data.difficulty}
          </Badge>
          <Badge tone="neutral">
            {data.marks} mark{data.marks === 1 ? "" : "s"}
          </Badge>
        </div>
        <p className="mt-4 whitespace-pre-wrap text-base leading-relaxed">
          {data.body}
        </p>
      </Card>

      {/* Your note — plain text, owner-scoped, D4 whitespace-pre-wrap */}
      <Card className="mt-4">
        <CardTitle>Your note</CardTitle>
        {noteLoading ? (
          <p className="text-sm text-muted">Loading note…</p>
        ) : noteEditing || !note ? (
          <>
            <label htmlFor="question-note-body" className="text-sm font-medium">
              {note
                ? "Edit your note (plain text, 1–1000 chars)"
                : "Add a personal note for this question"}
            </label>
            <textarea
              id="question-note-body"
              data-testid="note-editor"
              className="mt-2 min-h-[100px] w-full rounded-md2 border border-line bg-surface p-3 text-sm leading-relaxed focus:border-primary focus:outline-none"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              maxLength={1000}
              placeholder="Write your note..."
            />
            <p className="mt-1 text-xs text-muted">{noteDraft.length} / 1000</p>
            <div className="mt-3 flex gap-2">
              <Button
                data-testid="note-save-button"
                onClick={() => void saveNote()}
                loading={noteSaving}
                disabled={noteDraft.trim().length === 0}
              >
                {note ? "Update note" : "Save note"}
              </Button>
              {noteEditing && (
                <Button
                  variant="secondary"
                  onClick={() => setNoteEditing(false)}
                  disabled={noteSaving}
                >
                  Cancel
                </Button>
              )}
              {note && (
                <Button
                  variant="secondary"
                  onClick={() => void deleteNote()}
                  disabled={noteSaving}
                >
                  Delete
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <p
              data-testid="note-body"
              className="whitespace-pre-wrap text-sm leading-relaxed"
            >
              {note.body}
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                data-testid="note-edit-button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setNoteDraft(note.body);
                  setNoteEditing(true);
                }}
              >
                Edit
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void deleteNote()}
                disabled={noteSaving}
              >
                Delete
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* Encouragement + next step */}
      <Card className="mt-4 border-dashed">
        <CardTitle>How would you answer it?</CardTitle>
        <p className="text-sm text-muted">
          Correct answers and explanations are revealed the moment you submit
          during a practice session — attempt this question to see instant
          grading.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {topic && (
            <Link
              href={`/practice?mode=topic&topic_id=${topic.id}&subject_id=${subject.id}`}
              className="touch-target inline-flex items-center rounded-md2 bg-primary px-4 text-sm font-medium text-fill-ink hover:bg-[color:var(--primary-strong)]"
            >
              Practice this topic →
            </Link>
          )}
          <Link
            href="/subjects"
            className="touch-target inline-flex items-center rounded-md2 border border-line bg-surface px-4 text-sm font-medium text-ink hover:border-primary"
          >
            Browse subjects
          </Link>
        </div>
      </Card>
    </div>
  );
}
