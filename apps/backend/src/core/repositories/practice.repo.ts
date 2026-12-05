// Persistence compatibility for the current PracticeSession / Attempt schema.
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";
import { errors } from "../errors";

/** Prisma "transaction failed due to a write conflict or a deadlock" (Serializable retry signal). */
function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

const SERIALIZABLE_MAX_ATTEMPTS = 3;

export interface SessionConfig {
  mode: string;
  filters: {
    subject_id?: string;
    topic_id?: string;
    year?: number;
    difficulty?: string;
    question_types?: string[];
  };
  question_count: number;
  pool: string[] | null;
  frozenPoolSnapshot?: Prisma.InputJsonValue;
  selectionMetadata?: Prisma.InputJsonValue;
  deadline?: string;
  timedDurationMs?: number;
}

export function parseSessionConfig(config: unknown): SessionConfig {
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new Error("Invalid session config");
  }
  const value = config as Partial<SessionConfig>;
  return {
    ...value,
    mode: value.mode ?? "default",
    filters: value.filters ?? {},
    question_count: value.question_count ?? 0,
    pool: value.pool ?? null,
    frozenPoolSnapshot: value.frozenPoolSnapshot,
    selectionMetadata: value.selectionMetadata,
    deadline: value.deadline,
    timedDurationMs: value.timedDurationMs,
  };
}

export function createSession(input: {
  userId: string;
  modeId: string;
  config: SessionConfig;
  timed: boolean;
  totalQuestions: number;
  status?: string;
  frozenPoolSnapshot?: Prisma.InputJsonValue;
  selectionMetadata?: Prisma.InputJsonValue;
  startedAt?: Date;
}) {
  const config = {
    ...input.config,
    ...(input.frozenPoolSnapshot !== undefined ? { frozenPoolSnapshot: input.frozenPoolSnapshot } : {}),
    ...(input.selectionMetadata !== undefined ? { selectionMetadata: input.selectionMetadata } : {}),
  };
  return prisma.practiceSession.create({
    data: {
      userId: input.userId,
      modeId: input.modeId,
      config: config as Prisma.InputJsonObject,
      timed: input.timed,
      totalQuestions: input.totalQuestions,
      status: input.status ?? "in_progress",
      ...(input.startedAt ? { startedAt: input.startedAt } : {}),
    },
  });
}

export async function listSessionsForUser(
  userId: string,
  params: { page: number; pageSize: number; status?: string; mode?: string },
): Promise<{ rows: Array<{ id: string; userId: string; modeId: string; config: unknown; timed: boolean; totalQuestions: number; status: string; startedAt: Date; endedAt: Date | null; abandonedAt: Date | null; score: unknown; mode: { code: string } }>; total: number }> {
  const where: Prisma.PracticeSessionWhereInput = {
    userId,
    ...(params.status ? { status: params.status } : {}),
    ...(params.mode ? { mode: { code: params.mode } } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.practiceSession.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { mode: { select: { code: true } } },
    }),
    prisma.practiceSession.count({ where }),
  ]);
  return { rows, total };
}

export function findSessionByIdAndOwner(id: string, userId: string) {
  return prisma.practiceSession.findFirst({ where: { id, userId } });
}

export function updateSessionStatus(sessionId: string, status: string, userId: string) {
  return prisma.practiceSession.update({ where: { id: sessionId, userId }, data: { status } });
}

export function updateSessionForStart(sessionId: string, userId: string, startedAt: Date, config: SessionConfig) {
  return prisma.practiceSession.update({
    where: { id: sessionId, userId },
    data: { startedAt, config: config as unknown as Prisma.InputJsonObject },
  });
}

export function completeSession(
  sessionId: string,
  userId: string,
  score?: Prisma.Decimal,
  afterPersist?: () => Promise<void>,
) {
  // The status guard makes completion a compare-and-set: a concurrent
  // completion (or a session that left in_progress meanwhile) matches no row
  // instead of overwriting the earlier final state and score.
  return prisma.practiceSession
    .update({
      where: { id: sessionId, userId, status: "in_progress" },
      data: { status: "completed", endedAt: new Date(), score },
    })
    .catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw errors.conflict("SESSION_ALREADY_COMPLETED", "Session is already completed");
      }
      throw error;
    })
    .then(async (session) => {
      if (afterPersist) await afterPersist();
      return session;
    });
}

export function findPracticeModeByCode(code: string) {
  return prisma.practiceMode.findUnique({ where: { code } });
}

export function findPublishedQuestionVersion(questionId: string) {
  return prisma.questionVersion.findFirst({
    where: {
      questionId,
      question: { status: "published" },
    },
    orderBy: { version: "desc" },
  });
}

export function findEligiblePublishedQuestions(filters: {
  subject_id?: string;
  topic_id?: string;
  year?: number;
  difficulty?: string;
  question_types?: string[];
  /** When omitted, the full eligible set is returned (no `take`) — the
   * caller is responsible for selecting from it (e.g. a seeded shuffle
   * at session creation, Backlog Item 6). */
  limit?: number;
}) {
  return prisma.question.findMany({
    where: {
      status: "published",
      ...(filters.subject_id ? { subjectId: filters.subject_id } : {}),
      ...(filters.topic_id ? { topicId: filters.topic_id } : {}),
      ...(filters.year ? { gateYear: filters.year } : {}),
      ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
      ...(filters.question_types && filters.question_types.length > 0
        ? { questionType: { code: { in: filters.question_types } } }
        : {}),
    },
    include: {
      versions: {
        where: { question: { status: "published" } },
        orderBy: { version: "desc" },
        take: 1,
      },
      questionType: true,
    },
    orderBy: { id: "asc" },
    ...(filters.limit !== undefined ? { take: filters.limit } : {}),
  });
}

export function findPublishedQuestionsByIds(questionIds: string[], limit?: number) {
  if (questionIds.length === 0) return Promise.resolve([] as Awaited<ReturnType<typeof findEligiblePublishedQuestions>>);
  return prisma.question.findMany({
    where: {
      id: { in: questionIds },
      status: "published",
    },
    include: {
      versions: {
        where: { question: { status: "published" } },
        orderBy: { version: "desc" },
        take: 1,
      },
      questionType: true,
    },
    orderBy: { id: "asc" },
    ...(limit !== undefined ? { take: limit } : {}),
  });
}

export interface AnswerUpsertInput {
  sessionId: string;
  userId: string;
  questionVersionId: string;
  questionId: string;
  sequence: number;
  questionNumber?: number;
  questionTypeId?: string;
  selectedAnswers?: string[];
  numericAnswer?: number | null;
  marks?: number;
  isCorrect?: boolean;
  timeTakenSeconds?: number;
  answerState?: string;
  markedForReview?: boolean;
  negativeMarksApplied?: number;
  /** Optional post-persist hook inside the attempt transaction (not part of the DB write). */
  onPersisted?: (tx: Prisma.TransactionClient, attempt: { id: string; isCorrect: boolean }) => Promise<void>;
}

export async function upsertAnswer(input: AnswerUpsertInput) {
  // Attempt has no composite unique constraint, so read/write runs in a
  // Serializable transaction. Concurrent saves for the same question (e.g. a
  // double click) surface as P2034 serialization conflicts — retry those a
  // few times; any other error propagates unchanged.
  for (let attemptNo = 1; ; attemptNo += 1) {
    try {
      return await upsertAnswerOnce(input);
    } catch (error) {
      if (!isSerializationConflict(error) || attemptNo >= SERIALIZABLE_MAX_ATTEMPTS) throw error;
    }
  }
}

function upsertAnswerOnce(input: AnswerUpsertInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.attempt.findFirst({
      where: { sessionId: input.sessionId, questionVersionId: input.questionVersionId },
    });
    const previous = existing?.selectedAnswers;
    const selectedAnswers: Prisma.InputJsonObject = {
      ...(Array.isArray(previous) ? { values: previous } :
        previous !== null && typeof previous === "object" ? previous : {}),
      ...(input.selectedAnswers !== undefined ? { values: input.selectedAnswers } : {}),
      ...(input.numericAnswer !== undefined ? { numericAnswer: input.numericAnswer } : {}),
      ...(input.answerState !== undefined ? { __answerState: input.answerState } : {}),
      ...(input.markedForReview !== undefined ? { __markedForReview: input.markedForReview } : {}),
      ...(input.negativeMarksApplied !== undefined ? { __negativeMarksApplied: input.negativeMarksApplied } : {}),
    };
    const data = {
      sequence: input.sequence,
      selectedAnswers,
      ...(input.isCorrect !== undefined ? { isCorrect: input.isCorrect } : {}),
      ...(input.marks !== undefined ? { marks: input.marks } : {}),
      ...(input.timeTakenSeconds !== undefined ? { timeTakenSeconds: input.timeTakenSeconds } : {}),
    };
    const attempt = existing
      ? await tx.attempt.update({ where: { id: existing.id }, data })
      : await tx.attempt.create({
          data: {
            ...data,
            sessionId: input.sessionId,
            userId: input.userId,
            questionVersionId: input.questionVersionId,
            // Required legacy columns, not a grading decision; never exposed by the service.
            isCorrect: input.isCorrect ?? false,
            marks: input.marks ?? 0,
            timeTakenSeconds: input.timeTakenSeconds ?? 0,
          },
        });
    if (input.onPersisted) {
      await input.onPersisted(tx, { id: attempt.id, isCorrect: attempt.isCorrect });
    }
    return attempt;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export interface PriorAttemptFactRow {
  attemptId: string;
  isCorrect: boolean;
  answeredAt: Date;
}

/** Attempt facts for one question (join Attempt → QuestionVersion → Question.id), ordered answeredAt asc. */
export async function listPriorAttemptFactsForQuestion(
  userId: string,
  questionId: string,
  db: Prisma.TransactionClient | PrismaClient = prisma,
): Promise<PriorAttemptFactRow[]> {
  const rows = await db.attempt.findMany({
    where: {
      userId,
      questionVersion: { questionId },
    },
    orderBy: { answeredAt: "asc" },
    select: {
      id: true,
      isCorrect: true,
      answeredAt: true,
    },
  });
  return rows.map((row) => ({
    attemptId: row.id,
    isCorrect: row.isCorrect,
    answeredAt: row.answeredAt,
  }));
}

export function listAnswersForSession(sessionId: string) {
  return prisma.attempt.findMany({
    where: { sessionId },
    orderBy: { sequence: "asc" },
    select: {
      id: true,
      questionVersionId: true,
      sequence: true,
      selectedAnswers: true,
      isCorrect: true,
      marks: true,
      timeTakenSeconds: true,
      questionVersion: { select: { questionId: true } },
    },
  });
}

export function getQuestionVersionsByIds(questionVersionIds: string[]) {
  if (questionVersionIds.length === 0) return [];
  return prisma.questionVersion.findMany({
    where: { id: { in: questionVersionIds } },
    include: {
      question: {
        include: {
          options: {
            orderBy: { sortOrder: "asc" },
          },
          numericAnswers: false, // Never expose numeric answers/tolerance to students
          questionType: true,
        },
      },
    },
  });
}

export function getQuestionVersionsWithSnapshotByIds(questionVersionIds: string[]) {
  if (questionVersionIds.length === 0) return [];
  return prisma.questionVersion.findMany({
    where: { id: { in: questionVersionIds } },
    include: {
      question: {
        include: {
          options: {
            orderBy: { sortOrder: "asc" },
          },
          numericAnswers: true,
          questionType: true,
        },
      },
    },
  });
}

export function calculateSessionScore(sessionId: string, frozenQuestionVersionIds: string[]) {
  if (frozenQuestionVersionIds.length === 0) return new Prisma.Decimal(0);
  return prisma.$transaction(async (tx) => {
    // Get all attempts for this session that belong to the frozen pool
    const attempts = await tx.attempt.findMany({
      where: {
        sessionId,
        questionVersionId: { in: frozenQuestionVersionIds },
      },
      select: { marks: true, selectedAnswers: true },
    });

    // Net score = awarded marks − negative marks. The grader stores awarded
    // marks in `marks` (0 for a wrong answer) and the MCQ penalty separately in
    // selectedAnswers.__negativeMarksApplied, so both must be combined here.
    const total = attempts.reduce((sum, attempt) => {
      const state = attempt.selectedAnswers;
      const negative =
        state !== null && typeof state === "object" && !Array.isArray(state)
          ? Number((state as Record<string, unknown>).__negativeMarksApplied ?? 0)
          : 0;
      return sum + Number(attempt.marks) - (Number.isFinite(negative) ? negative : 0);
    }, 0);
    return new Prisma.Decimal(total.toFixed(2));
  });
}

export function getMaxPossibleMarks(frozenQuestionVersionIds: string[]) {
  if (frozenQuestionVersionIds.length === 0) return new Prisma.Decimal(0);
  return prisma.questionVersion.findMany({
    where: { id: { in: frozenQuestionVersionIds } },
    select: { snapshot: true },
  }).then(versions => {
    const total = versions.reduce((sum, v) => {
      const snap = v.snapshot as unknown as Record<string, unknown>;
      const marks = Number(snap?.marks ?? 0);
      return sum + marks;
    }, 0);
    return new Prisma.Decimal(total);
  });
}

export function listAttemptsForSessions(sessionIds: string[]) {
  if (sessionIds.length === 0) return Promise.resolve([] as Array<{ sessionId: string; isCorrect: boolean; marks: Prisma.Decimal; selectedAnswers: Prisma.JsonValue }>);
  return prisma.attempt.findMany({
    where: { sessionId: { in: sessionIds } },
    select: { sessionId: true, isCorrect: true, marks: true, selectedAnswers: true },
  });
}

export function getQuestionVersionSnapshotsBulk(questionVersionIds: string[]) {
  if (questionVersionIds.length === 0) return Promise.resolve([] as Array<{ id: string; snapshot: Prisma.JsonValue }>);
  return prisma.questionVersion.findMany({
    where: { id: { in: questionVersionIds } },
    select: { id: true, snapshot: true },
  });
}
