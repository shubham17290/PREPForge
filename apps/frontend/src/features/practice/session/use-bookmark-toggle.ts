"use client";
// Bookmark state for the practice screen (independent of answer persistence).
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { studentService } from "@/services";
import { useToast } from "@/components/ui/overlay";

export function useBookmarkToggle(questionId: string | undefined) {
  const { notify } = useToast();
  const [bookmarksByQuestion, setBookmarksByQuestion] = useState<Record<string, string>>({});
  const [bookmarkPulse, setBookmarkPulse] = useState(0);

  useEffect(() => {
    void studentService
      .allBookmarks()
      .then(setBookmarksByQuestion)
      .catch(() => undefined);
  }, []);

  const toggleBookmark = useCallback(async () => {
    if (!questionId) return;
    try {
      const existingId = bookmarksByQuestion[questionId];
      if (existingId) {
        await studentService.removeBookmark(existingId);
        setBookmarksByQuestion((curr) => {
          const next = { ...curr };
          delete next[questionId];
          return next;
        });
        setBookmarkPulse((k) => k + 1);
        notify("Bookmark removed", "info");
      } else {
        const created = await studentService.addBookmark(questionId);
        setBookmarksByQuestion((curr) => ({ ...curr, [created.question_id]: created.id }));
        setBookmarkPulse((k) => k + 1);
        notify("Bookmarked", "success");
      }
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Bookmark failed", "error");
    }
  }, [bookmarksByQuestion, notify, questionId]);

  return {
    isBookmarked: Boolean(questionId && bookmarksByQuestion[questionId]),
    bookmarkPulse,
    toggleBookmark,
  };
}
