// Persistence compatibility for the current PracticeSession / Attempt schema.
import { Prisma, type PrismaClient } from "./prisma-client";
import { prisma } from "./prisma";
import { errors } from "../errors";
export { seededShuffle } from "../utils/random";

/** Prisma "transaction failed due to a write conflict or a deadlock" (Serializable retry signal). */
function isRetryableWriteRace(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || error.code === "P2002")
  );
}

const MAX_WRITE_ATTEMPTS = 3;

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
    ...(input.frozenPoolSnapshot !== undefined
      ? { frozenPoolSnapshot: input.frozenPoolSnapshot }
      : {}),
    ...(input.selectionMetadata !== undefined
      ? { selectionMetadata: input.selectionMetadata }
      : {}),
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
): Promise<{
  rows: Array<{
    id: string;
    userId: string;
    modeId: string;
    config: unknown;
    timed: boolean;
    totalQuestions: number;
    status: string;
    startedAt: Date;
    endedAt: Date | null;
    abandonedAt: Date | null;
    score: unknown;
    mode: { code: string };
  }>;
  total: number;
}> {
  // Deadlines are stored as UTC `Date.toISOString()` strings in config.deadline,
  // so lexicographic comparison in Postgres is chronologically exact. Treat an
  // expired timed session as logically completed for status filtering so
  // `?status=completed` includes it (and lazy-finalises it) and `?status=in_progress`
  // hides it, while unstarted timed sessions (no deadline yet) stay in_progress.
  const nowIso = new Date().toISOString();
  const expiredTimed: Prisma.PracticeSessionWhereInput = {
    timed: true,
    status: "in_progress",
    config: { path: ["deadline"], lte: nowIso },
  };
  let statusFilter: Prisma.PracticeSessionWhereInput = {};
  if (params.status === "in_progress") {
    statusFilter = {
      status: "in_progress",
      OR: [
        { timed: false },
        { config: { path: ["deadline"], equals: Prisma.DbNull } },
        { config: { path: ["deadline"], equals: Prisma.AnyNull } },
        { config: { path: ["deadline"], equals: "" } },
        { config: { path: ["deadline"], gt: nowIso } },
      ],
    };
  } else if (params.status === "completed") {
    statusFilter = { OR: [{ status: "completed" }, expiredTimed] };
  } else if (params.status) {
    statusFilter = { status: params.status };
  }
  const where: Prisma.PracticeSessionWhereInput = {
    userId,
    ...statusFilter,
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

/**
 * Atomic timed-start claim: the FIRST start anchors `startedAt` + the config
 * deadline; every later/racing start is a no-op that returns the anchored
 * row unchanged. The row lock (FOR UPDATE) serialises concurrent starts and
 * start-vs-complete, so a racing start can neither move an anchored deadline
 * (extending the exam) nor rewrite a completed session's config. A session
 * that is no longer in progress conflicts, exactly like activating a
 * completed session does at the service layer.
 */
export function updateSessionForStart(
  sessionId: string,
  userId: string,
  startedAt: Date,
  config: SessionConfig,
) {
  return prisma.$transaction(async (tx) => {
    const [live] = await tx.$queryRaw<Array<{ status: string; config: unknown }>>`
      SELECT status, config FROM practice_sessions
      WHERE id = ${sessionId} AND user_id = ${userId}
      FOR UPDATE`;
    if (!live) {
      throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
    }
    if (live.status !== "in_progress") {
      throw errors.conflict(
        "SUBMITTED_SESSION_IMMUTABLE",
        "Cannot activate a submitted, completed, or abandoned session",
      );
    }
    const liveConfig =
      live.config !== null && typeof live.config === "object" && !Array.isArray(live.config)
        ? (live.config as Record<string, unknown>)
        : {};
    if (typeof liveConfig.deadline === "string" && liveConfig.deadline) {
      // Already anchored by an earlier/concurrent start — return as-is.
      return tx.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
    }
    return tx.practiceSession.update({
      where: { id: sessionId, userId },
      data: { startedAt, config: config as unknown as Prisma.InputJsonObject },
    });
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
  recomputeScore?: (tx: Prisma.TransactionClient) => Promise<Prisma.Decimal>,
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
    // The UPDATE above holds the session row lock. Answer writes take a share
    // lock on the same row (see upsertAnswerOnce), so every save that raced the
    // pre-computed score has committed by now — re-score inside the lock so a
    // concurrent save can never be counted as attempted but missing from score.
    if (recomputeScore) {
      const fresh = await recomputeScore(tx);
      if (score === undefined || !fresh.equals(score)) {
        await tx.practiceSession.update({ where: { id: sessionId }, data: { score: fresh } });
      }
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

function publishedQuestionInclude() {
  return {
    versions: {
      where: { question: { status: "published" } },
      orderBy: { version: "desc" as const },
      take: 1,
    },
    questionType: true,
  };
}

/**
 * Fetch the full eligible published set ordered canonically by id (so a given
 * seed always reproduces the same pool). When `limit` is provided, applies a
 * DB-side `take`; otherwise the caller shuffles and slices (Backlog Item 6).
 */
export function findEligiblePublishedQuestions(filters: {
  subject_id?: string;
  topic_id?: string;
  year?: number;
  difficulty?: string;
  question_types?: string[];
  /** When omitted, the full eligible set is returned (no `take`). */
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
    include: publishedQuestionInclude(),
    orderBy: { id: "asc" },
    ...(filters.limit !== undefined ? { take: filters.limit } : {}),
  });
}

export function findPublishedQuestionsByIds(questionIds: string[], limit?: number) {
  if (questionIds.length === 0) {
    return Promise.resolve([] as Awaited<ReturnType<typeof findEligiblePublishedQuestions>>);
  }
  return prisma.question.findMany({
    where: {
      id: { in: questionIds },
      status: "published",
    },
    include: publishedQuestionInclude(),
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
  /** True for ungraded in-progress draft saves (POST /:id/draft). */
  isDraft?: boolean;
  /** Optional post-persist hook inside the attempt transaction (not part of the DB write). */
  onPersisted?: (
    tx: Prisma.TransactionClient,
    attempt: { id: string; isCorrect: boolean },
  ) => Promise<void>;
}

export async function upsertAnswer(input: AnswerUpsertInput) {
  // Compound unique uq_attempts_session_question_version guarantees at most one
  // attempt row per (session, questionVersion). Under concurrent saves a write
  // conflict (P2034) or racing first insert (P2002 on that unique key) is retried
  // a few times; any other error propagates unchanged.
  for (let attemptNo = 1; ; attemptNo += 1) {
    try {
      return await upsertAnswerOnce(input);
    } catch (error) {
      if (!isRetryableWriteRace(error) || attemptNo >= MAX_WRITE_ATTEMPTS) throw error;
    }
  }
}

function upsertAnswerOnce(input: AnswerUpsertInput) {
  return prisma.$transaction(async (tx) => {
    // FOR SHARE: blocks while a completion holds the row lock and then re-reads
    // the committed status, so no answer can land after the final score.
    const [live] = await tx.$queryRaw<Array<{ status: string }>>`
      SELECT status FROM practice_sessions
      WHERE id = ${input.sessionId} AND user_id = ${input.userId}
      FOR SHARE`;
    if (!live || live.status !== "in_progress") {
      throw errors.conflict(
        "SUBMITTED_SESSION_IMMUTABLE",
        "Cannot modify answers for a submitted, completed, or abandoned session",
      );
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
    const isDraft = input.isDraft ?? prevObj.__draft === true;
    const selectedAnswers: Prisma.InputJsonObject = {
      ...(Array.isArray(previous) ? { values: previous } : {}),
      ...prevObj,
      ...(input.selectedAnswers !== undefined ? { values: input.selectedAnswers } : {}),
      ...(input.numericAnswer !== undefined ? { numericAnswer: input.numericAnswer } : {}),
      ...(input.answerState !== undefined ? { __answerState: input.answerState } : {}),
      ...(input.markedForReview !== undefined ? { __markedForReview: input.markedForReview } : {}),
      ...(input.negativeMarksApplied !== undefined
        ? { __negativeMarksApplied: input.negativeMarksApplied }
        : {}),
      __draft: isDraft,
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
      // answeredAt is the graded-answer time analytics/XP order by: refresh
      // it on graded updates (the schema default only fires on create).
      // Draft autosaves deliberately leave it untouched — a draft is not an
      // answer, and grading the row later stamps the real answer time.
      update: { ...data, ...(isDraft ? {} : { answeredAt: new Date() }) },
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

/** Draft state lives in the attempt JSON (__draft); legacy array rows are graded. */
function isDraftAttempt(selectedAnswers: unknown): boolean {
  return (
    selectedAnswers !== null &&
    typeof selectedAnswers === "object" &&
    !Array.isArray(selectedAnswers) &&
    (selectedAnswers as Record<string, unknown>).__draft === true
  );
}

/**
 * Graded attempt facts for one question (join Attempt → QuestionVersion →
 * Question.id), ordered answeredAt asc. Drafts are excluded: a draft row is
 * stored incorrect, so counting it would turn first-correct XP into
 * recovery XP.
 */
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
      selectedAnswers: true,
    },
  });
  return rows
    .filter((row) => !isDraftAttempt(row.selectedAnswers))
    .map((row) => ({
      attemptId: row.id,
      isCorrect: row.isCorrect,
      answeredAt: row.answeredAt,
    }));
}

/**
 * Batch variant: one round trip for many questions, grouped by questionId.
 * Used by deferred-XP grants at session completion (a full mock would otherwise
 * issue one query per correct attempt inside the completion transaction).
 */
export async function listPriorAttemptFactsForQuestions(
  userId: string,
  questionIds: string[],
  db: Prisma.TransactionClient | PrismaClient = prisma,
): Promise<Map<string, PriorAttemptFactRow[]>> {
  const result = new Map<string, PriorAttemptFactRow[]>();
  if (questionIds.length === 0) return result;
  const rows = await db.attempt.findMany({
    where: {
      userId,
      questionVersion: { questionId: { in: questionIds } },
    },
    orderBy: { answeredAt: "asc" },
    select: {
      id: true,
      isCorrect: true,
      answeredAt: true,
      selectedAnswers: true,
      questionVersion: { select: { questionId: true } },
    },
  });
  for (const row of rows) {
    if (isDraftAttempt(row.selectedAnswers)) continue;
    const key = row.questionVersion.questionId;
    const entry = result.get(key) ?? [];
    entry.push({ attemptId: row.id, isCorrect: row.isCorrect, answeredAt: row.answeredAt });
    result.set(key, entry);
  }
  return result;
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

export async function calculateSessionScore(
  sessionId: string,
  frozenQuestionVersionIds: string[],
  db: Prisma.TransactionClient | PrismaClient = prisma,
) {
  if (frozenQuestionVersionIds.length === 0) return new Prisma.Decimal(0);
  const attempts = await db.attempt.findMany({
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
    if (
      raw !== null &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      (raw as Record<string, unknown>).__draft === true
    ) {
      continue;
    }
    total = total.plus(attempt.marks);
  }
  return total.toDecimalPlaces(3);
}

export function getMaxPossibleMarks(frozenQuestionVersionIds: string[]) {
  if (frozenQuestionVersionIds.length === 0) return new Prisma.Decimal(0);
  return prisma.questionVersion
    .findMany({
      where: { id: { in: frozenQuestionVersionIds } },
      select: { snapshot: true },
    })
    .then((versions) => {
      const total = versions.reduce((sum, v) => {
        const snap = v.snapshot as unknown as Record<string, unknown>;
        const marks = Number(snap?.marks ?? 0);
        return sum + marks;
      }, 0);
      return new Prisma.Decimal(total);
    });
}

export function listAttemptsForSessions(sessionIds: string[]) {
  if (sessionIds.length === 0)
    return Promise.resolve(
      [] as Array<{
        sessionId: string;
        isCorrect: boolean;
        marks: Prisma.Decimal;
        selectedAnswers: Prisma.JsonValue;
      }>,
    );
  return prisma.attempt.findMany({
    where: { sessionId: { in: sessionIds } },
    select: { sessionId: true, isCorrect: true, marks: true, selectedAnswers: true },
  });
}

export function getQuestionVersionSnapshotsBulk(questionVersionIds: string[]) {
  if (questionVersionIds.length === 0)
    return Promise.resolve([] as Array<{ id: string; snapshot: Prisma.JsonValue }>);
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
