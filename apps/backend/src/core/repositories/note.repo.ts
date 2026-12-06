// T24.4 — Notes repository (Phase 3 §6.19; D1-D5 ownership).
// Owner-scoped; single $transaction for list; no N+1.
import { Prisma } from "./prisma-client";
import { prisma } from "./prisma";

export async function listNotes(
  userId: string,
  page: number,
  pageSize: number,
  filters: { questionId?: string; questionIds?: string[] } = {},
) {
  const where: Prisma.NoteWhereInput = {
    userId,
    ...(filters.questionIds
      ? { questionId: { in: filters.questionIds } }
      : filters.questionId
        ? { questionId: filters.questionId }
        : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.note.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        question: {
          select: {
            id: true,
            body: true,
            difficulty: true,
            gateYear: true,
            subject: { select: { id: true, code: true, name: true } },
            topic: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.note.count({ where }),
  ]);
  return { items, total };
}

export async function findNoteByIdAndOwner(id: string, userId: string) {
  return prisma.note.findFirst({
    where: { id, userId },
    include: {
      question: {
        select: {
          id: true,
          body: true,
          difficulty: true,
          gateYear: true,
          subject: { select: { id: true, code: true, name: true } },
          topic: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function findNoteByUserAndQuestion(
  userId: string,
  questionId: string,
) {
  return prisma.note.findFirst({
    where: { userId, questionId },
    select: { id: true },
  });
}

export async function createNote(input: {
  userId: string;
  questionId: string;
  body: string;
}) {
  return prisma.note.create({
    data: {
      userId: input.userId,
      questionId: input.questionId,
      body: input.body,
    },
  });
}

export async function updateNoteOwned(
  id: string,
  userId: string,
  body: string,
) {
  const result = await prisma.note.updateMany({
    where: { id, userId },
    data: { body },
  });
  return result.count;
}

export async function deleteNoteOwned(id: string, userId: string) {
  const result = await prisma.note.deleteMany({ where: { id, userId } });
  return result.count;
}

export async function findQuestionStatusForNote(questionId: string) {
  return prisma.question.findUnique({
    where: { id: questionId },
    select: { id: true, status: true },
  });
}
