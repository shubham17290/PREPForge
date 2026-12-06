import { describe, expect, it, vi } from "vitest";
import {
  dispatchExamShortcut,
  isEditableTarget,
  type ShortcutKeyEvent,
} from "./use-exam-shortcuts";

function makeHandlers(overrides: { blockedByModal?: boolean; helpOpen?: boolean } = {}) {
  return {
    blockedByModal: false,
    helpOpen: false,
    onToggleHelp: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onToggleMark: vi.fn(),
    onToggleBookmark: vi.fn(),
    onSelectOptionIndex: vi.fn(),
    ...overrides,
  };
}

function keyEvent(key: string, init: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
  return {
    key,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: null,
    preventDefault: vi.fn(),
    ...init,
  };
}

describe("isEditableTarget", () => {
  it("detects inputs, textareas, selects, and contenteditable hosts", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({ tagName: "INPUT" } as unknown as HTMLElement)).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" } as unknown as HTMLElement)).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" } as unknown as HTMLElement)).toBe(true);
    expect(
      isEditableTarget({ tagName: "DIV", isContentEditable: true } as unknown as HTMLElement),
    ).toBe(true);
    expect(isEditableTarget({ tagName: "BUTTON" } as unknown as HTMLElement)).toBe(false);
  });
});

describe("dispatchExamShortcut", () => {
  it("never hijacks typing in inputs, notes, or contenteditable regions", () => {
    const h = makeHandlers();
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(
        dispatchExamShortcut(keyEvent("1", { target: target as unknown as HTMLElement }), h),
      ).toBe(false);
      expect(
        dispatchExamShortcut(keyEvent("?", { target: target as unknown as HTMLElement }), h),
      ).toBe(false);
    }
    expect(h.onSelectOptionIndex).not.toHaveBeenCalled();
    expect(h.onToggleHelp).not.toHaveBeenCalled();
  });

  it("ignores browser/system modifier chords and other open modals", () => {
    const h = makeHandlers({ blockedByModal: true });
    expect(dispatchExamShortcut(keyEvent("ArrowRight"), h)).toBe(false);
    const h2 = makeHandlers();
    expect(dispatchExamShortcut(keyEvent("b", { ctrlKey: true }), h2)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("m", { metaKey: true }), h2)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("1", { altKey: true }), h2)).toBe(false);
    expect(h2.onToggleBookmark).not.toHaveBeenCalled();
    expect(h2.onToggleMark).not.toHaveBeenCalled();
    expect(h2.onSelectOptionIndex).not.toHaveBeenCalled();
  });

  it("toggles help on ? and Shift+/, and suppresses exam actions while help is open", () => {
    const h = makeHandlers();
    const q = keyEvent("?");
    expect(dispatchExamShortcut(q, h)).toBe(true);
    expect(q.preventDefault).toHaveBeenCalledOnce();
    const slash = keyEvent("/", { shiftKey: true });
    expect(dispatchExamShortcut(slash, h)).toBe(true);
    expect(h.onToggleHelp).toHaveBeenCalledTimes(2);

    const open = makeHandlers({ helpOpen: true });
    expect(dispatchExamShortcut(keyEvent("ArrowRight"), open)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("2"), open)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("?"), open)).toBe(true);
    expect(open.onNext).not.toHaveBeenCalled();
    expect(open.onSelectOptionIndex).not.toHaveBeenCalled();
    expect(open.onToggleHelp).toHaveBeenCalledOnce();
  });

  it("navigates with ArrowLeft / ArrowRight unless Shift or Alt is held", () => {
    const h = makeHandlers();
    expect(dispatchExamShortcut(keyEvent("ArrowRight"), h)).toBe(true);
    expect(dispatchExamShortcut(keyEvent("ArrowLeft"), h)).toBe(true);
    expect(dispatchExamShortcut(keyEvent("ArrowRight", { shiftKey: true }), h)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("ArrowLeft", { altKey: true }), h)).toBe(false);
    expect(h.onNext).toHaveBeenCalledOnce();
    expect(h.onPrev).toHaveBeenCalledOnce();
  });

  it("maps 1–6 to option indices 0–5 and ignores 0, 7, and Shift+digit", () => {
    const h = makeHandlers();
    for (let n = 1; n <= 6; n += 1) {
      expect(dispatchExamShortcut(keyEvent(String(n)), h)).toBe(true);
    }
    expect(h.onSelectOptionIndex.mock.calls).toEqual([[0], [1], [2], [3], [4], [5]]);
    expect(dispatchExamShortcut(keyEvent("0"), h)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("7"), h)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("!", { shiftKey: true }), h)).toBe(false);
    expect(dispatchExamShortcut(keyEvent("2", { shiftKey: true }), h)).toBe(false);
  });

  it("toggles mark (M/m) and bookmark (B/b) case-insensitively", () => {
    const h = makeHandlers();
    expect(dispatchExamShortcut(keyEvent("m"), h)).toBe(true);
    expect(dispatchExamShortcut(keyEvent("M", { shiftKey: true }), h)).toBe(true);
    expect(dispatchExamShortcut(keyEvent("b"), h)).toBe(true);
    expect(dispatchExamShortcut(keyEvent("B", { shiftKey: true }), h)).toBe(true);
    expect(h.onToggleMark).toHaveBeenCalledTimes(2);
    expect(h.onToggleBookmark).toHaveBeenCalledTimes(2);
  });
});
