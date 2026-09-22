import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../core/repositories/note.repo", () => ({
  listNotes: vi.fn(),
  findNoteByIdAndOwner: vi.fn(),
  findNoteByUserAndQuestion: vi.fn(),
  createNote: vi.fn(),
  updateNoteOwned: vi.fn(),
  deleteNoteOwned: vi.fn(),
}));

vi.mock("../core/repositories/prisma", () => ({
  prisma: {
    question: {
      findUnique: vi.fn(),
    },
  },
}));

import * as noteRepo from "../core/repositories/note.repo";
import { prisma } from "../core/repositories/prisma";
import * as noteService from "../core/services/note.service";

const listNotesMock = vi.mocked(noteRepo.listNotes);
const findNoteByIdAndOwnerMock = vi.mocked(noteRepo.findNoteByIdAndOwner);
const findNoteByUserAndQuestionMock = vi.mocked(noteRepo.findNoteByUserAndQuestion);
const createNoteMock = vi.mocked(noteRepo.createNote);
const updateNoteOwnedMock = vi.mocked(noteRepo.updateNoteOwned);
const deleteNoteOwnedMock = vi.mocked(noteRepo.deleteNoteOwned);
const questionFindUniqueMock = vi.mocked(prisma.question.findUnique);

function makeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: "note-1",
    userId: "user-1",
    questionId: "q-1",
    body: "my note",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    question: {
      id: "q-1",
      body: "Question body?",
      difficulty: "easy",
      gateYear: 2024,
      subject: { id: "subj-1", code: "cs", name: "CS" },
      topic: { id: "topic-1", name: "Topic" },
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Note service", () => {
  it("1. createNote: published question → succeeds, returns note", async () => {
    questionFindUniqueMock.mockResolvedValue({ id: "q-1", status: "published" } as never);
    findNoteByUserAndQuestionMock.mockResolvedValue(null);
    createNoteMock.mockResolvedValue(makeNote() as never);

    const result = await noteService.createNote("user-1", { questionId: "q-1", body: "hello" });

    expect(result.id).toBe("note-1");
    expect(createNoteMock).toHaveBeenCalledWith({ userId: "user-1", questionId: "q-1", body: "hello" });
  });

  it("2. createNote: draft/nonexistent question → 404 QUESTION_NOT_FOUND", async () => {
    // nonexistent
    questionFindUniqueMock.mockResolvedValue(null as never);
    await expect(noteService.createNote("user-1", { questionId: "q-missing", body: "x" })).rejects.toMatchObject({
      code: "QUESTION_NOT_FOUND",
    });
    expect(findNoteByUserAndQuestionMock).not.toHaveBeenCalled();

    // draft
    questionFindUniqueMock.mockResolvedValue({ id: "q-2", status: "draft" } as never);
    await expect(noteService.createNote("user-1", { questionId: "q-2", body: "x" })).rejects.toMatchObject({
      code: "QUESTION_NOT_FOUND",
    });
  });

  it("3. createNote: duplicate (user already has note on this question) → 409 ALREADY_NOTE_EXISTS", async () => {
    questionFindUniqueMock.mockResolvedValue({ id: "q-1", status: "published" } as never);
    findNoteByUserAndQuestionMock.mockResolvedValue({ id: "existing" } as never);

    await expect(noteService.createNote("user-1", { questionId: "q-1", body: "dup" })).rejects.toMatchObject({
      code: "ALREADY_NOTE_EXISTS",
    });
    expect(createNoteMock).not.toHaveBeenCalled();
  });

  it("5. listNotes: owner-scoped — only current user's notes returned (repo receives userId)", async () => {
    const fakeItems = [makeNote({ id: "n1", userId: "user-A" })];
    listNotesMock.mockResolvedValue({ items: fakeItems as never, total: 1 });

    const result = await noteService.listNotes("user-A", 1, 20);

    expect(listNotesMock).toHaveBeenCalledWith("user-A", 1, 20);
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(listNotesMock).not.toHaveBeenCalledWith("user-B", expect.anything(), expect.anything());
  });

  it("6. listNotes: pagination meta correct", async () => {
    listNotesMock.mockResolvedValue({ items: [], total: 42 } as never);
    const result = await noteService.listNotes("user-1", 2, 20);
    expect(listNotesMock).toHaveBeenCalledWith("user-1", 2, 20);
    expect(result.total).toBe(42);
  });

  it("7. getNote: not owned → 404 (not 403) — D2", async () => {
    findNoteByIdAndOwnerMock.mockResolvedValue(null);
    await expect(noteService.getNote("note-1", "intruder")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    // ensure status is 404, not 403
    try {
      await noteService.getNote("note-1", "intruder");
    } catch (e) {
      expect((e as { status: number }).status).toBe(404);
      expect((e as { code: string }).code).not.toBe("FORBIDDEN_NOT_OWNER");
    }
  });

  it("8. getNote: nonexistent → 404", async () => {
    findNoteByIdAndOwnerMock.mockResolvedValue(null);
    await expect(noteService.getNote("missing", "user-1")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("9. updateNote: not owned → 404 (not 403) — D2", async () => {
    findNoteByIdAndOwnerMock.mockResolvedValue(null);
    await expect(noteService.updateNote("note-1", "intruder", "new body")).rejects.toMatchObject({
      code: "RESOURCE_NOT_FOUND",
    });
    expect(updateNoteOwnedMock).not.toHaveBeenCalled();
  });

  it("10. deleteNote: not owned → 404 (not 403) — D2", async () => {
    findNoteByIdAndOwnerMock.mockResolvedValue(null);
    await expect(noteService.deleteNote("note-1", "intruder")).rejects.toMatchObject({
      code: "RESOURCE_NOT_FOUND",
    });
    expect(deleteNoteOwnedMock).not.toHaveBeenCalled();
  });

  it("11. N+1 prevention: listNotes calls repo exactly once (no per-row query)", async () => {
    listNotesMock.mockResolvedValue({ items: [makeNote(), makeNote({ id: "n2" })] as never, total: 2 });
    await noteService.listNotes("user-1", 1, 20);
    expect(listNotesMock).toHaveBeenCalledTimes(1);
    // No other repo method should be called during list
    expect(findNoteByIdAndOwnerMock).not.toHaveBeenCalled();
    expect(findNoteByUserAndQuestionMock).not.toHaveBeenCalled();
  });

  it("updateNote: owned → succeeds and returns updated", async () => {
    const existing = makeNote();
    const updated = makeNote({ body: "updated body" });
    findNoteByIdAndOwnerMock.mockResolvedValueOnce(existing as never).mockResolvedValueOnce(updated as never);
    updateNoteOwnedMock.mockResolvedValue(1);

    const result = await noteService.updateNote("note-1", "user-1", "updated body");
    expect(updateNoteOwnedMock).toHaveBeenCalledWith("note-1", "user-1", "updated body");
    expect(result.body).toBe("updated body");
  });

  it("deleteNote: owned → succeeds", async () => {
    findNoteByIdAndOwnerMock.mockResolvedValue(makeNote() as never);
    deleteNoteOwnedMock.mockResolvedValue(1);
    const result = await noteService.deleteNote("note-1", "user-1");
    expect(result).toBe(true);
    expect(deleteNoteOwnedMock).toHaveBeenCalledWith("note-1", "user-1");
  });
});
