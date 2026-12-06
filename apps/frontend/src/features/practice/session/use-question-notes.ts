"use client";
// Private per-question note: lazy load for the active question + editor modal state.
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { notesService } from "@/services";
import type { NoteItem } from "@/types/api";
import { useToast } from "@/components/ui/overlay";

export function useQuestionNotes(questionId: string | undefined) {
  const { notify } = useToast();
  const [notesByQuestion, setNotesByQuestion] = useState<Record<string, NoteItem>>({});
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    if (!questionId || notesByQuestion[questionId]) return;
    let cancelled = false;
    void notesService
      .forQuestion(questionId)
      .then((note) => {
        if (cancelled || !note) return;
        setNotesByQuestion((prev) => ({ ...prev, [questionId]: note }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [questionId, notesByQuestion]);

  const openNoteModal = useCallback(() => {
    if (!questionId) return;
    setNoteDraft(notesByQuestion[questionId]?.body ?? "");
    setNoteModalOpen(true);
  }, [notesByQuestion, questionId]);

  const saveNote = useCallback(async () => {
    if (!questionId) return;
    const trimmed = noteDraft.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      notify("Note must be 1–1000 characters.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      const existing = notesByQuestion[questionId];
      const saved = existing
        ? await notesService.update(existing.id, { body: trimmed })
        : await notesService.create({ question_id: questionId, body: trimmed });
      setNotesByQuestion((prev) => ({ ...prev, [questionId]: saved }));
      notify(existing ? "Note updated" : "Note saved", "success");
      setNoteModalOpen(false);
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Could not save note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }, [noteDraft, notesByQuestion, notify, questionId]);

  const deleteNote = useCallback(async () => {
    if (!questionId) return;
    const existing = notesByQuestion[questionId];
    if (!existing) return;
    setNoteSaving(true);
    try {
      await notesService.remove(existing.id);
      setNotesByQuestion((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      notify("Note deleted", "info");
      setNoteModalOpen(false);
      setNoteDraft("");
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Could not delete note.", "error");
    } finally {
      setNoteSaving(false);
    }
  }, [notesByQuestion, notify, questionId]);

  return {
    hasNote: Boolean(questionId && notesByQuestion[questionId]),
    noteModalOpen,
    setNoteModalOpen,
    noteDraft,
    setNoteDraft,
    noteSaving,
    openNoteModal,
    saveNote,
    deleteNote,
  };
}
