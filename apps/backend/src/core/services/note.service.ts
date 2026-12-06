// T24.4 — Note service (D1-D5).
// D1 single note per (user, question) via exists check → 409.
// D2 IDOR 404 for not-owned (never 403).
// D3 draft/unpublished → 404 QUESTION_NOT_FOUND.
// No questionVersion reference — live Question only.
import { Prisma } from "../repositories/prisma-client";
import { errors } from "../errors";
import * as noteRepo from "../repositories/note.repo";

export async function createNote(
  userId: string,
  input: { questionId: string; body: string },
) {
  const question = await noteRepo.findQuestionStatusForNote(input.questionId);
  if (!question || question.status !== "published") {
    throw errors.notFound("QUESTION_NOT_FOUND", "Question not found.");
  }
  const existing = await noteRepo.findNoteByUserAndQuestion(
    userId,
    input.questionId,
  );
  if (existing) {
    throw errors.conflict("ALREADY_NOTE_EXISTS", "A note for this question already exists.");
  }
  try {
    return await noteRepo.createNote({
      userId,
      questionId: input.questionId,
      body: input.body,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw errors.conflict("ALREADY_NOTE_EXISTS", "A note for this question already exists.");
    }
    throw error;
  }
}

export async function listNotes(
  userId: string,
  page: number,
  pageSize: number,
  filters: { questionId?: string; questionIds?: string[] } = {},
) {
  return noteRepo.listNotes(userId, page, pageSize, filters);
}

export async function getNote(id: string, userId: string) {
  const note = await noteRepo.findNoteByIdAndOwner(id, userId);
  if (!note) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");
  return note;
}

export async function updateNote(
  id: string,
  userId: string,
  body: string,
) {
  const existing = await noteRepo.findNoteByIdAndOwner(id, userId);
  if (!existing) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");
  await noteRepo.updateNoteOwned(id, userId, body);
  const updated = await noteRepo.findNoteByIdAndOwner(id, userId);
  // Should exist; fallback to existing if race
  return updated ?? existing;
}

export async function deleteNote(id: string, userId: string) {
  const existing = await noteRepo.findNoteByIdAndOwner(id, userId);
  if (!existing) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");
  await noteRepo.deleteNoteOwned(id, userId);
  return true;
}
