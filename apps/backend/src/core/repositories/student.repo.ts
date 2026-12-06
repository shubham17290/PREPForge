// PHASE 8 — Student features (bookmarks, mistakes) data access (Phase 3 §6.18–6.19)
import { Prisma } from "./prisma-client";
import { prisma } from "./prisma";
import { GRADED_ATTEMPT_WHERE } from "./analytics.repo";
import { isDraftSelectedAnswers } from "./practice.repo";

// ─── Bookmarks ───────────────────────────────────────────────────────────────

export async function listBookmarks(userId: string, page: number, pageSize: number) {
  const where: Prisma.BookmarkWhereInput = { userId };
  const [items, total] = await prisma.$transaction([
    prisma.bookmark.findMany({
      where,
      orderBy: { createdAt: "desc" },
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
    prisma.bookmark.count({ where }),
  ]);
  return { items, total };
}

/** Lightweight bookmark IDs for a set of question IDs (single indexed query). */
export async function listBookmarkRefsForQuestions(userId: string, questionIds: string[]) {
  if (questionIds.length === 0) return [];
  return prisma.bookmark.findMany({
    where: { userId, questionId: { in: questionIds } },
    select: { id: true, questionId: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function findBookmarkById(id: string) {
  return prisma.bookmark.findUnique({
    where: { id },
    select: { id: true, userId: true, questionId: true },
  });
}

export async function bookmarkExists(userId: string, questionId: string): Promise<boolean> {
  const found = await prisma.bookmark.findFirst({
    where: { userId, questionId },
    select: { id: true },
  });
  return found !== null;
}

export async function createBookmark(userId: string, questionId: string) {
  return prisma.bookmark.create({ data: { userId, questionId } });
}

/** Owner-scoped delete (Phase 4 §5.3). Returns number of rows removed. */
export async function deleteBookmarkOwned(id: string, userId: string): Promise<number> {
  const result = await prisma.bookmark.deleteMany({ where: { id, userId } });
  return result.count;
}

export async function findQuestionStatusById(questionId: string) {
  return prisma.question.findUnique({
    where: { id: questionId },
    select: { id: true, status: true },
  });
}

// ─── Mistakes (derived; Phase 4 §3.2.10) ─────────────────────────────────────

export interface IncorrectAttemptRow {
  questionId: string;
  answeredAt: Date;
  topicId: string | null;
  subjectId: string;
  incorrectCount?: number;
}

/**
 * Unresolved mistakes: a question is a mistake iff the user's LATEST graded
 * attempt on it is incorrect. Once answered correctly, it clears from the
 * mistake book until missed again. Ungraded drafts and timed in_progress
 * attempts are excluded; no pre-dedupe row cap.
 */
export async function incorrectAttemptsForUser(
  userId: string,
  filters: { topicId?: string; subjectId?: string },
): Promise<IncorrectAttemptRow[]> {
  const where: Prisma.AttemptWhereInput = {
    userId,
    ...GRADED_ATTEMPT_WHERE,
    ...(filters.topicId || filters.subjectId
      ? {
          questionVersion: {
            question: {
              ...(filters.topicId ? { topicId: filters.topicId } : {}),
              ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
            },
          },
        }
      : {}),
  };
  const rows = await prisma.attempt.findMany({
    where,
    orderBy: [{ answeredAt: "desc" }, { id: "desc" }],
    select: {
      isCorrect: true,
      selectedAnswers: true,
      answeredAt: true,
      questionVersion: {
        select: { question: { select: { id: true, topicId: true, subjectId: true } } },
      },
    },
  });

  const latestByQuestion = new Map<
    string,
    {
      isCorrect: boolean;
      answeredAt: Date;
      topicId: string | null;
      subjectId: string;
      incorrectCount: number;
    }
  >();
  for (const row of rows) {
    if (isDraftSelectedAnswers(row.selectedAnswers)) continue;
    const questionId = row.questionVersion.question.id;
    const existing = latestByQuestion.get(questionId);
    if (!existing) {
      latestByQuestion.set(questionId, {
        isCorrect: row.isCorrect,
        answeredAt: row.answeredAt,
        topicId: row.questionVersion.question.topicId,
        subjectId: row.questionVersion.question.subjectId,
        incorrectCount: row.isCorrect ? 0 : 1,
      });
    } else if (!row.isCorrect) {
      existing.incorrectCount += 1;
    }
  }

  const out: IncorrectAttemptRow[] = [];
  for (const [questionId, info] of latestByQuestion) {
    if (info.isCorrect) continue;
    out.push({
      questionId,
      answeredAt: info.answeredAt,
      topicId: info.topicId,
      subjectId: info.subjectId,
      incorrectCount: info.incorrectCount,
    });
  }
  out.sort(
    (a, b) =>
      b.answeredAt.getTime() - a.answeredAt.getTime() || a.questionId.localeCompare(b.questionId),
  );
  return out;
}

export interface MistakeQuestionPreview {
  id: string;
  body: string;
  difficulty: string;
  gateYear: number;
  marks: Prisma.Decimal;
  type_code: string;
  subject: { id: string; code: string; name: string };
  topic: { id: string; name: string } | null;
}

export async function questionPreviewsByIds(
  ids: string[],
): Promise<Map<string, MistakeQuestionPreview>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.question.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      body: true,
      difficulty: true,
      gateYear: true,
      marks: true,
      questionType: { select: { code: true } },
      subject: { select: { id: true, code: true, name: true } },
      topic: { select: { id: true, name: true } },
    },
  });
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        body: row.body,
        difficulty: row.difficulty,
        gateYear: row.gateYear,
        marks: row.marks,
        type_code: row.questionType.code,
        subject: row.subject,
        topic: row.topic,
      },
    ]),
  );
}
