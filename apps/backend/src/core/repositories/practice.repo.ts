// Persistence compatibility for the current PracticeSession / Attempt schema.
import { Prisma, type PrismaClient } from "./prisma-client";
import { prisma } from "./prisma";
import { errors } from "../errors";
import { randomInt } from "node:crypto";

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

/**
 * Atomic completion: only transitions `in_progress` → `completed`. Concurrent
 * completions get count=0 → 409 SESSION_ALREADY_COMPLETED, and the post-persist
 * hook (session XP) runs inside the SAME transaction so XP can never be granted
 * for a session whose completion rolled back (or vice versa).
 */
export function completeSession(
  sessionId: string,
  userId: string,
  score?: Prisma.Decimal,
  inTransaction?: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  return prisma.$transaction(async (tx) => {
    const result = await tx.practiceSession.updateMany({
      where: { id: sessionId, userId, status: "in_progress" },
      data: {
        status: "completed",
        endedAt: new Date(),
        ...(score !== undefined ? { score } : {}),
      },
    });
    if (result.count === 0) {
      throw errors.conflict("SESSION_ALREADY_COMPLETED", "Session is already completed");
    }
    if (inTransaction) await inTransaction(tx);
    return tx.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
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

/** Mulberry32 seeded PRNG — deterministic shuffle for a given session seed. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function publishedQuestionInclude() {
  return {
    versions: {
      where: { question: { status: "published" } },
      orderBy: { version: "desc" as const },
      take: 1,
    },
    questionType: true,
    subject: { select: { id: true, code: true, name: true } },
    topic: { select: { id: true, name: true } },
  };
}

/**
 * Samples up to `limit` published questions uniformly at random across the
 * entire matching pool: fetch candidate IDs (indexed, lightweight), seeded
 * shuffle in memory, then hydrate only the selected IDs with their latest
 * published QuestionVersion. Preserves shuffled order in the returned array.
 */
export async function findEligiblePublishedQuestions(filters: {
  subject_id?: string;
  topic_id?: string;
  year?: number;
  difficulty?: string;
  question_types?: string[];
  limit: number;
  seed?: number;
}) {
  const where: Prisma.QuestionWhereInput = {
    status: "published",
    ...(filters.subject_id ? { subjectId: filters.subject_id } : {}),
    ...(filters.topic_id ? { topicId: filters.topic_id } : {}),
    ...(filters.year ? { gateYear: filters.year } : {}),
    ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
    ...(filters.question_types && filters.question_types.length > 0
      ? { questionType: { code: { in: filters.question_types } } }
      : {}),
  };
  const candidates = await prisma.question.findMany({
    where,
    orderBy: { id: "asc" },
    select: { id: true },
  });
  const seed = filters.seed ?? randomInt(0, 2_147_483_647);
  const selectedIds = seededShuffle(candidates.map((row) => row.id), seed).slice(0, Math.max(0, filters.limit));
  if (selectedIds.length === 0) {
    return [] as Awaited<ReturnType<typeof hydratePublishedByIds>>;
  }
  return hydratePublishedByIds(selectedIds);
}

async function hydratePublishedByIds(orderedIds: string[]) {
  const rows = await prisma.question.findMany({
    where: { id: { in: orderedIds }, status: "published" },
    include: publishedQuestionInclude(),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return orderedIds
    .map((id) => byId.get(id))
    .filter((row): row is NonNullable<typeof row> => row !== undefined);
}

export async function findPublishedQuestionsByIds(questionIds: string[], limit: number, seed?: number) {
  if (questionIds.length === 0 || limit <= 0) {
    return [] as Awaited<ReturnType<typeof hydratePublishedByIds>>;
  }
  const ordered = seededShuffle([...new Set(questionIds)], seed ?? randomInt(0, 2_147_483_647)).slice(0, limit);
  return hydratePublishedByIds(ordered);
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
  /** True for ungraded in-progress draft saves (POST /:id/draft). */
  isDraft?: boolean;
  /** Optional post-persist hook inside the attempt transaction (not part of the DB write). */
  onPersisted?: (tx: Prisma.TransactionClient, attempt: { id: string; isCorrect: boolean }) => Promise<void>;
}

export function upsertAnswer(input: AnswerUpsertInput) {
  // Compound unique uq_attempts_session_question_version guarantees at most one
  // attempt row per (session, questionVersion) even under concurrent requests.
  return prisma.$transaction(async (tx) => {
    const live = await tx.practiceSession.findFirst({
      where: { id: input.sessionId, userId: input.userId },
      select: { status: true },
    });
    if (!live || live.status !== "in_progress") {
      throw errors.conflict("SUBMITTED_SESSION_IMMUTABLE", "Cannot modify answers for a submitted, completed, or abandoned session");
    }

    const existing = await tx.attempt.findUnique({
      where: {
        sessionId_questionVersionId: {
          sessionId: input.sessionId,
          questionVersionId: input.questionVersionId,
        },
      },
      select: { id: true, selectedAnswers: true },
    });
    const previous = existing?.selectedAnswers;
    const prevObj =
      previous !== null && typeof previous === "object" && !Array.isArray(previous)
        ? (previous as Record<string, unknown>)
        : {};
    const selectedAnswers: Prisma.InputJsonObject = {
      ...(Array.isArray(previous) ? { values: previous } : {}),
      ...prevObj,
      ...(input.selectedAnswers !== undefined ? { values: input.selectedAnswers } : {}),
      ...(input.numericAnswer !== undefined ? { numericAnswer: input.numericAnswer } : {}),
      ...(input.answerState !== undefined ? { __answerState: input.answerState } : {}),
      ...(input.markedForReview !== undefined ? { __markedForReview: input.markedForReview } : {}),
      ...(input.negativeMarksApplied !== undefined ? { __negativeMarksApplied: input.negativeMarksApplied } : {}),
      __draft: input.isDraft ?? prevObj.__draft === true,
    };
    const data = {
      sequence: input.sequence,
      selectedAnswers,
      ...(input.isCorrect !== undefined ? { isCorrect: input.isCorrect } : {}),
      ...(input.marks !== undefined ? { marks: input.marks } : {}),
      ...(input.timeTakenSeconds !== undefined ? { timeTakenSeconds: input.timeTakenSeconds } : {}),
    };
    const attempt = await tx.attempt.upsert({
      where: {
        sessionId_questionVersionId: {
          sessionId: input.sessionId,
          questionVersionId: input.questionVersionId,
        },
      },
      update: data,
      create: {
        ...data,
        sessionId: input.sessionId,
        userId: input.userId,
        questionVersionId: input.questionVersionId,
        isCorrect: input.isCorrect ?? false,
        marks: input.marks ?? 0,
        timeTakenSeconds: input.timeTakenSeconds ?? 0,
      },
    });
    if (input.onPersisted) {
      await input.onPersisted(tx, { id: attempt.id, isCorrect: attempt.isCorrect });
    }
    return attempt;
  });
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

export async function calculateSessionScore(sessionId: string, frozenQuestionVersionIds: string[]) {
  if (frozenQuestionVersionIds.length === 0) return new Prisma.Decimal(0);
  const attempts = await prisma.attempt.findMany({
    where: {
      sessionId,
      questionVersionId: { in: frozenQuestionVersionIds },
    },
    select: { marks: true, selectedAnswers: true },
  });
  // Exact Decimal sum (no float drift); ungraded drafts contribute 0.
  let total = new Prisma.Decimal(0);
  for (const attempt of attempts) {
    const raw = attempt.selectedAnswers;
    if (raw !== null && typeof raw === "object" && !Array.isArray(raw) && (raw as Record<string, unknown>).__draft === true) {
      continue;
    }
    total = total.plus(attempt.marks);
  }
  return total.toDecimalPlaces(3);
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

/** True when an attempt row is an ungraded draft autosave (`selectedAnswers.__draft === true`). */
export function isDraftSelectedAnswers(raw: unknown): boolean {
  return (
    raw !== null &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    (raw as Record<string, unknown>).__draft === true
  );
}
