"use client";

import { useEffect } from "react";

export interface ExamShortcutHandlers {
  readonly enabled: boolean;
  /** True when any modal/sheet other than the help dialog is open. */
  readonly blockedByModal: boolean;
  readonly helpOpen: boolean;
  readonly onToggleHelp: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onToggleMark: () => void;
  readonly onToggleBookmark: () => void;
  readonly onSelectOptionIndex: (index: number) => void;
}

export type ExamShortcutHandlersMap = Omit<
  ExamShortcutHandlers,
  "enabled" | "blockedByModal"
>;

export interface ShortcutKeyEvent {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target?: EventTarget | null;
  preventDefault(): void;
}

export function isEditableTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as Partial<HTMLElement>;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable === true
  );
}

/**
 * Pure shortcut dispatcher (unit-testable without a DOM). Returns true when a
 * shortcut was handled. Escape on the help dialog is intentionally left to the
 * Modal component, which stops propagation so only one handler closes it.
 */
export function dispatchExamShortcut(
  event: ShortcutKeyEvent,
  handlers: ExamShortcutHandlersMap & { readonly blockedByModal: boolean },
): boolean {
  const typing = isEditableTarget(event.target);
  if (typing || event.metaKey || event.ctrlKey || handlers.blockedByModal) return false;

  if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
    event.preventDefault();
    handlers.onToggleHelp();
    return true;
  }
  if (handlers.helpOpen) return false;

  const key = event.key.toLowerCase();
  if (event.key === "ArrowRight" && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    handlers.onNext();
    return true;
  }
  if (event.key === "ArrowLeft" && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    handlers.onPrev();
    return true;
  }
  if (key === "m" && !event.altKey) {
    event.preventDefault();
    handlers.onToggleMark();
    return true;
  }
  if (key === "b" && !event.altKey) {
    event.preventDefault();
    handlers.onToggleBookmark();
    return true;
  }
  if (!event.altKey && !event.shiftKey && /^[1-6]$/.test(event.key)) {
    event.preventDefault();
    handlers.onSelectOptionIndex(Number(event.key) - 1);
    return true;
  }
  return false;
}

/**
 * Global exam keyboard shortcuts. Ignored while typing in inputs/textareas/
 * selects/contenteditable or when modifier keys / other modals are active.
 * `?` (Shift+/) toggles the shortcut reference dialog while live solving.
 */
export function useExamShortcuts({
  enabled,
  blockedByModal,
  helpOpen,
  onToggleHelp,
  onPrev,
  onNext,
  onToggleMark,
  onToggleBookmark,
  onSelectOptionIndex,
}: ExamShortcutHandlers): void {
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      dispatchExamShortcut(event, {
        blockedByModal,
        helpOpen,
        onToggleHelp,
        onPrev,
        onNext,
        onToggleMark,
        onToggleBookmark,
        onSelectOptionIndex,
      });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    enabled,
    blockedByModal,
    helpOpen,
    onToggleHelp,
    onPrev,
    onNext,
    onToggleMark,
    onToggleBookmark,
    onSelectOptionIndex,
  ]);
}
