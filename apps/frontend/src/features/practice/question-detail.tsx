"use client";
// Standalone question view: safe option preview (no answer leak) + personal note CRUD.
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { notesService, questionsService, studentService } from "@/services";
import type { NoteItem } from "@/types/api";
import { Badge, Card, CardTitle, difficultyTone } from "@/components/ui/card";
import { MathText } from "@/components/ui/math-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { useToast } from "@/components/ui/overlay";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatMarks } from "@/lib/format";

export function QuestionDetailPage({ questionId }: { questionId: string }) {
  const { data, initialLoading, error, retry } = useApi(
    () => questionsService.get(questionId),
    [questionId],
    { key: `questions:${questionId}`, staleTime: 120_000 },
  );
  const { notify } = useToast();
  const noteQuery = useApi(() => notesService.forQuestion(questionId), [questionId], {
    key: `notes:q:${questionId}`,
  });
  const bookmarksQuery = useApi(
    () =>
      studentService
        .bookmarksForQuestions([questionId])
        .catch(() => ({}) as Record<string, string>),
    [questionId],
    { key: `bookmarks:q:${questionId}` },
  );
  const [noteOverride, setNoteOverride] = useState<NoteItem | null | undefined>(undefined);
  const note = noteOverride !== undefined ? noteOverride : noteQuery.data;
  const noteLoading = noteQuery.initialLoading;
  const [noteDraft, setNoteDraft] = useState("");
  const [noteEditing, setNoteEditing] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [bookmarkOverride, setBookmarkOverride] = useState<string | null | undefined>(undefined);
  const bookmarkId =
    bookmarkOverride !== undefined ? bookmarkOverride : (bookmarksQuery.data?.[questionId] ?? null);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [activeQuestionId, setActiveQuestionId] = useState(questionId);
  if (activeQuestionId !== questionId) {
    setActiveQuestionId(questionId);
    setNoteOverride(undefined);
    setBookmarkOverride(undefined);
    setNoteEditing(false);
    setNoteDraft("");
  }

  async function toggleBookmark() {
    setBookmarkBusy(true);
    try {
      if (bookmarkId) {
        await studentService.removeBookmark(bookmarkId);
        setBookmarkOverride(null);
        notify("Bookmark removed", "info");
      } else {
        const created = await studentService.addBookmark(questionId);
        setBookmarkOverride(created.id);
        notify("Bookmarked", "success");
      }
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Bookmark failed", "error");
    } finally {
      setBookmarkBusy(false);
    }
  }

  async function saveNote() {
    const trimmed = noteDraft.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      const saved = note
        ? await notesService.update(note.id, { body: trimmed })
        : await notesService.create({ question_id: questionId, body: trimmed });
      setNoteOverride(saved);
      notify(note ? "Note updated" : "Note saved", "success");
      setNoteEditing(false);
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Could not save note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }

  async function deleteNote() {
    if (!note) return;
    setNoteSaving(true);
    try {
      await notesService.remove(note.id);
      setNoteOverride(null);
      setNoteDraft("");
      setNoteEditing(false);
      notify("Note deleted", "info");
    } catch (e) {
      notify(e instanceof ApiError ? e.message : "Could not delete note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }

  if (initialLoading) {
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

  const { subject, topic } = data;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: subject.name, href: `/subjects/${subject.id}/topics` },
          { label: "Question" },
        ]}
        eyebrow={`GATE ${data.gate_year} · ${formatMarks(data.marks)} mark${data.marks === 1 ? "" : "s"}`}
        title="Question preview"
        description="Review the prompt and options, keep a personal note, then jump into a focused set."
        badge={<Badge tone="primary">{data.type_code.toUpperCase()}</Badge>}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void toggleBookmark()}
            loading={bookmarkBusy}
            aria-pressed={Boolean(bookmarkId)}
          >
            <Icon
              name="bookmark"
              size={15}
              fill={bookmarkId ? "currentColor" : "none"}
              className={bookmarkId ? "text-ink" : undefined}
            />
            {bookmarkId ? "Bookmarked" : "Bookmark"}
          </Button>
        }
      />

      {/* Question body + safe options */}
      <Card>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="info">{subject.name}</Badge>
          {topic && <Badge tone="neutral">{topic.name}</Badge>}
          <Badge tone="neutral">GATE {data.gate_year}</Badge>
          <Badge tone={difficultyTone(data.difficulty)} className="capitalize">
            {data.difficulty}
          </Badge>
          <Badge className="text-ink">+{formatMarks(data.marks)}</Badge>
          <Badge tone={data.type_code === "mcq" ? "danger" : "success"}>
            {data.type_code === "mcq"
              ? `−${formatMarks(data.negative_marks ?? data.marks / 3)} if wrong`
              : "No negative"}
          </Badge>
        </div>

        <p className="mt-5 whitespace-pre-wrap text-[16px] font-medium leading-[1.75] text-ink">
          <MathText text={data.body} />
        </p>

        {data.type_code !== "nat" && (
          <div className="mt-6">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
              {data.type_code === "msq" ? "Options (one or more correct)" : "Options"}
            </p>
            {(data.options ?? []).length > 0 ? (
              <ul className="flex flex-col gap-2.5">
                {(data.options ?? []).map((opt, idx) => (
                  <li
                    key={opt.id}
                    className="flex items-start gap-3 rounded-md2 border border-line bg-bg/40 px-4 py-3 text-[15px] leading-relaxed"
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid h-6 w-6 shrink-0 place-items-center border border-line-strong bg-surface-2 font-mono text-xs font-bold text-muted",
                        data.type_code === "msq" ? "rounded-[6px]" : "rounded-full",
                      )}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>
                      <MathText text={opt.body} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-md2 border border-dashed border-line-strong bg-bg/40 px-4 py-5 text-center text-sm text-muted">
                Option preview isn&apos;t cached here — open this topic in practice to attempt it.
              </p>
            )}
          </div>
        )}

        {data.type_code === "nat" && (
          <div className="mt-6 flex items-center gap-3 rounded-md2 border border-line bg-bg/40 px-4 py-3.5 text-sm text-muted">
            <Icon name="info" size={17} className="shrink-0 text-secondary" />
            Numerical answer type — enter a decimal value during practice; graded within official
            key tolerance.
          </div>
        )}

        {data.explanation && (
          <div className="mt-6 rounded-md2 border border-line bg-surface-2 p-4">
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-secondary">
              Explanation
            </p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink/90">
              <MathText text={data.explanation} />
            </p>
          </div>
        )}
      </Card>

      {/* Your note */}
      <Card className="mt-5">
        <CardTitle icon="notes">Your note</CardTitle>
        {noteLoading ? (
          <p className="text-sm text-muted">Loading note…</p>
        ) : noteEditing || !note ? (
          <>
            <label htmlFor="question-note-body" className="text-[13px] font-semibold text-ink">
              {note
                ? "Edit your note (plain text, 1–1000 chars)"
                : "Add a personal note for this question"}
            </label>
            <textarea
              id="question-note-body"
              data-testid="note-editor"
              data-autofocus
              className={cn(CONTROL_BASE, "mt-2 min-h-[110px] leading-relaxed")}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              maxLength={1000}
              placeholder="Write your note..."
            />
            <p className="mt-1 text-right text-xs text-muted">{noteDraft.length} / 1000</p>
            <div className="mt-3 flex flex-wrap gap-2">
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
                  onClick={() => {
                    setNoteDraft(note?.body ?? "");
                    setNoteEditing(false);
                  }}
                  disabled={noteSaving}
                >
                  Cancel
                </Button>
              )}
              {note && (
                <Button
                  variant="ghost"
                  className="text-danger hover:bg-danger-soft"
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
              className="whitespace-pre-wrap rounded-md2 border border-line bg-bg/40 p-4 text-sm leading-relaxed"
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
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft"
                onClick={() => void deleteNote()}
                disabled={noteSaving}
              >
                Delete
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* Next step */}
      <Card className="mt-5 border-dashed">
        <CardTitle icon="shield">How would you answer it?</CardTitle>
        <p className="text-sm text-muted">
          Correct answers are revealed only after you submit during practice — attempt this topic to
          test yourself under real marking rules.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {topic ? (
            <Link
              href={`/practice?mode=topic&topic_id=${topic.id}&subject_id=${subject.id}`}
              className={buttonVariants({ variant: "primary" })}
            >
              Practice this topic →
            </Link>
          ) : (
            <Link
              href={`/practice?mode=subject&subject_id=${subject.id}`}
              className={buttonVariants({ variant: "primary" })}
            >
              Practice this subject →
            </Link>
          )}
          <Link href="/subjects" className={buttonVariants({ variant: "secondary" })}>
            Browse subjects
          </Link>
        </div>
      </Card>
    </div>
  );
}
