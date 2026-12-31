// PHASE 12G-T10 Practice Service Layer
import { AppError, errors } from "../errors";
import { config } from "../config/env";
import {
  findActiveSubject,
  findTopicById,
  subjectNamesByIds,
  topicNamesByIds,
} from "../repositories/taxonomy.repo";
import { invalidateAttemptFacts } from "../repositories/analytics.repo";

import {
  createSession as createSessionRepo,
  findSessionByIdAndOwner,
  listAnswersForSession,
  listAttemptsForSessions,
  getQuestionVersionSnapshotsBulk,
  listSessionsForUser,
  parseSessionConfig,
  SessionConfig,
  upsertAnswer,
  completeSession as completeSessionRepo,
  updateSessionForStart,
  findPracticeModeByCode,
  findEligiblePublishedQuestions,
  findPublishedQuestionsByIds,
  getQuestionVersionsByIds,
  getQuestionVersionsWithSnapshotByIds,
  calculateSessionScore,
  getMaxPossibleMarks,
  listPriorAttemptFactsForQuestion,
  listPriorAttemptFactsForQuestions,
} from "../repositories/practice.repo";
import { incorrectAttemptsForUser } from "../repositories/student.repo";
import { Prisma, type PracticeSession } from "../../core/repositories/prisma-client";
import {
  getCorrectOptionIds,
  getNumericAnswers,
  gradePracticeAnswer,
} from "../grading/grading.service";
import { seededShuffle } from "../utils/random";
import { grantXp, computeAttemptXp } from "./gamification.service";

const STATUS = {
  IN_PROGRESS: "in_progress",
  SUBMITTED: "submitted",
  COMPLETED: "completed",
  ABANDONED: "abandoned",
} as const;

// ─── Timed enforcement — server authoritative deadline ───────────────────────
export function getTimedDurationMs(totalQuestions: number): number {
  return totalQuestions * config.practice.timedSecondsPerQuestion * 1000;
}

export async function getDeadlineForSession(session: PracticeSession): Promise<Date | null> {
  if (!session.timed) return null;
  try {
    const cfgMaybe = parseSessionConfig(session.config) as SessionConfig | Promise<SessionConfig>;
    const cfg = cfgMaybe instanceof Promise ? await cfgMaybe : cfgMaybe;
    if (cfg.deadline) {
      const d = new Date(cfg.deadline);
      if (!isNaN(d.getTime())) return d;
    }
    return null;
  } catch {
    return null;
  }
}

export async function isTimedExpired(session: PracticeSession, now = new Date()): Promise<boolean> {
  const deadline = await getDeadlineForSession(session);
  return deadline !== null && now.getTime() >= deadline.getTime();
}

// ─── Lazy finalisation of expired timed sessions ───────────────────────────
// No cron / background job: the first server contact after the deadline
// finalises the session (status completed, endedAt, score from the
// pre-deadline graded attempts — post-deadline attempts are already
// rejected — plus the once-only session XP via the existing idempotency
// key). Returns the refreshed session row, or null when there is nothing
// to finalise (untimed, unexpired, or already terminal). A concurrent
// finalise winning the race is the same final state, not an error.
export async function finalizeExpiredSession(
  session: PracticeSession,
  userId: string,
): Promise<PracticeSession | null> {
  if (session.status !== STATUS.IN_PROGRESS) return null;
  if (!(await isTimedExpired(session))) return null;
  try {
    await completeSession(session.id, userId);
  } catch (error) {
    if (error instanceof AppError && error.code === "SESSION_ALREADY_COMPLETED") {
      // A concurrent finalise already completed the session.
    } else {
      throw error;
    }
  }
  return await findSessionByIdAndOwner(session.id, userId);
}

export interface CreateSessionInput {
  userId: string;
  modeId?: string;
  config?: SessionConfig;
  timed?: boolean;
  totalQuestions: number;
  frozenPoolSnapshot?: Prisma.InputJsonValue;
  selectionMetadata?: Prisma.InputJsonValue;
  startedAt?: Date;
}

export interface RouteCreateSessionInput {
  mode: string;
  filters: Record<string, unknown>;
  timed?: boolean;
  questionCount?: number;
}

export interface RouteRecordAttemptInput {
  question_id: string;
  answer: Record<string, unknown>;
  time_taken_seconds: number;
  marked_for_review?: boolean;
}

export interface RouteSaveDraftInput {
  question_id: string;
  answer: Record<string, unknown> | null;
  time_taken_seconds?: number;
  marked_for_review?: boolean;
}

export interface RecordAttemptResult {
  created: boolean;
  payload: {
    attempt_id: string;
    question_id: string;
    is_correct: boolean | null;
    marks: number | null;
    time_taken_seconds: number;
  };
}

export interface SaveAnswerInput {
  sessionId: string;
  userId: string;
  questionId: string;
  publishedVersionId: string;
  questionNumber?: number;
  answerState?: string;
  markedForReview?: boolean;
  selectedAnswers?: string[] | null;
  numericAnswer?: number | null;
}

export interface SessionDTO {
  id: string;
  userId: string;
  modeId: string;
  status: string;
  totalQuestions: number;
  timed: boolean;
  config: SessionConfig;
  startedAt: Date;
  completedAt: Date | null;
  frozenPoolSnapshot?: Prisma.InputJsonValue;
  selectionMetadata?: Prisma.InputJsonValue;
  deadline?: string | null;
  timedDurationMs?: number | null;
}

export interface PublicSessionDTO {
  id: string;
  mode: string;
  timed: boolean;
  total_questions: number;
  status: string;
  started_at: string;
  expires_at: string | null;
  /** Server clock at response time — lets clients correct device clock skew. */
  server_time: string;
}

async function toSessionDTO(session: PracticeSession): Promise<SessionDTO> {
  let parsedConfig: SessionConfig = {
    mode: "default",
    filters: {},
    question_count: session.totalQuestions ?? 0,
    pool: null,
  };

  if (session.config) {
    try {
      parsedConfig = await parseSessionConfig(session.config);
    } catch {
      // Keep the legacy fallback for malformed config without exposing raw JSON.
    }
  }

  const deadlineDate = await getDeadlineForSession(session as PracticeSession);
  return {
    id: session.id,
    userId: session.userId,
    modeId: session.modeId,
    status: session.status,
    totalQuestions: session.totalQuestions,
    timed: session.timed,
    config: parsedConfig,
    startedAt: session.startedAt,
    completedAt: session.endedAt,
    frozenPoolSnapshot: parsedConfig.frozenPoolSnapshot,
    selectionMetadata: parsedConfig.selectionMetadata,
    deadline: deadlineDate ? deadlineDate.toISOString() : null,
    timedDurationMs: parsedConfig.timedDurationMs ?? null,
  };
}

async function toPublicSessionDTO(session: PracticeSession): Promise<PublicSessionDTO> {
  let mode = "topic";
  try {
    const parsed = await parseSessionConfig(session.config);
    if (parsed.mode && parsed.mode !== "default") mode = parsed.mode;
    else if (parsed.mode === "default") mode = "topic";
  } catch {
    // keep default
  }
  const deadline = await getDeadlineForSession(session);
  return {
    id: session.id,
    mode,
    timed: session.timed,
    total_questions: session.totalQuestions,
    status: session.status,
    started_at: session.startedAt.toISOString(),
    expires_at: deadline ? deadline.toISOString() : null,
    server_time: new Date().toISOString(),
  };
}

export async function createPracticeSession(input: CreateSessionInput): Promise<SessionDTO> {
  if (!input.userId) {
    throw errors.validation([{ field: "userId", code: "MISSING", message: "userId is required" }]);
  }
  if (!input.modeId) {
    throw errors.validation([{ field: "modeId", code: "MISSING", message: "modeId is required" }]);
  }
  if (!input.totalQuestions || input.totalQuestions <= 0) {
    throw errors.validation([
      {
        field: "totalQuestions",
        code: "INVALID",
        message: "totalQuestions must be a positive number",
      },
    ]);
  }

  const baseConfig = input.config ?? {
    mode: "default",
    filters: {},
    question_count: input.totalQuestions,
    pool: null,
  };

  const isTimed = input.timed ?? false;
  let finalConfig: SessionConfig = baseConfig;
  if (isTimed) {
    const durationMs = getTimedDurationMs(input.totalQuestions);
    // Server authoritative — ignore any client-supplied deadline; deadline anchored at START, not CREATE
    finalConfig = {
      ...baseConfig,
      timedDurationMs: durationMs,
    };
    if (finalConfig.deadline) delete (finalConfig as unknown as Record<string, unknown>).deadline;
  }

  const session = await createSessionRepo({
    userId: input.userId,
    modeId: input.modeId,
    config: finalConfig,
    timed: isTimed,
    totalQuestions: input.totalQuestions,
    frozenPoolSnapshot: input.frozenPoolSnapshot,
    selectionMetadata: input.selectionMetadata,
    ...(input.startedAt ? { startedAt: input.startedAt } : {}),
  });
  return await toSessionDTO(session);
}

type FrozenPoolEntry = {
  questionId: string;
  questionVersionId: string;
  questionNumber: number;
  sequence: number;
};

interface AttemptState {
  values?: string[];
  numericAnswer?: number | null;
  __answerState?: string;
  __markedForReview?: boolean;
  __negativeMarksApplied?: number;
  __draft?: boolean;
}

export function readAttemptState(raw: unknown): AttemptState {
  if (Array.isArray(raw)) return { values: raw as string[] };
  if (raw !== null && typeof raw === "object") return raw as AttemptState;
  return {};
}

function parseFrozenPool(parsedConfig: SessionConfig): FrozenPoolEntry[] {
  const frozenPool = parsedConfig.frozenPoolSnapshot as FrozenPoolEntry[] | undefined;
  if (!frozenPool || !Array.isArray(frozenPool) || frozenPool.length === 0) {
    throw errors.conflict("NO_FROZEN_POOL", "Session does not have a frozen question pool");
  }
  return frozenPool;
}

/**
 * Timed integrity: a timed in-progress session has no deadline until START
 * anchors it, and a missing deadline is not "expired" — without this guard
 * an API client could read and answer every question with unlimited time,
 * then start the clock. Untimed and terminal sessions are unaffected.
 */
async function assertTimedSessionStarted(session: PracticeSession): Promise<void> {
  if (
    session.timed &&
    session.status === STATUS.IN_PROGRESS &&
    (await getDeadlineForSession(session)) === null
  ) {
    throw errors.conflict(
      "SESSION_NOT_STARTED",
      "Timed session must be started before its questions can be accessed or answered",
    );
  }
}

async function assertSessionMutable(session: PracticeSession, userId: string): Promise<void> {
  if (
    session.status === STATUS.SUBMITTED ||
    session.status === STATUS.COMPLETED ||
    session.status === STATUS.ABANDONED
  ) {
    throw errors.conflict(
      "SUBMITTED_SESSION_IMMUTABLE",
      "Cannot modify answers for a submitted, completed, or abandoned session",
    );
  }
  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict(
      "INVALID_SESSION_STATE",
      `Cannot save answer in status "${session.status}"`,
    );
  }
  await assertTimedSessionStarted(session);
  if (session.timed && (await isTimedExpired(session))) {
    await finalizeExpiredSession(session, userId).catch(() => null);
    throw errors.sessionExpired();
  }
}

function parseNumericValue(raw: unknown, field: string): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  let parsed: number;
  if (typeof raw === "number") {
    parsed = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
      throw errors.validation([
        {
          field,
          code: "VALIDATION_INVALID_VALUE",
          message: "Numeric answer must be a valid number.",
        },
      ]);
    }
    parsed = Number(trimmed);
  } else {
    throw errors.validation([
      {
        field,
        code: "VALIDATION_INVALID_VALUE",
        message: "Numeric answer must be a number or numeric string.",
      },
    ]);
  }
  if (!Number.isFinite(parsed) || Math.abs(parsed) > 1e12) {
    throw errors.validation([
      {
        field,
        code: "VALIDATION_INVALID_VALUE",
        message: "Numeric answer must be a finite number within range.",
      },
    ]);
  }
  return parsed;
}

/**
 * Strictly validates the client's answer shape against the frozen snapshot's
 * question type and option IDs. Prevents submitting option IDs from another
 * question or an MCQ payload for a NAT question.
 */
export function parseAnswerForSnapshot(
  answer: Record<string, unknown> | null,
  typeCode: string,
  snapshot: Record<string, unknown>,
  { allowEmpty = false }: { allowEmpty?: boolean } = {},
): { selectedAnswers?: string[]; numericAnswer?: number | null; empty: boolean } {
  if (answer === null) {
    if (!allowEmpty) {
      throw errors.validation([
        {
          field: "answer",
          code: "VALIDATION_INVALID_ANSWER",
          message: '"answer" must be an object.',
        },
      ]);
    }
    return { selectedAnswers: [], numericAnswer: null, empty: true };
  }

  const allowedKeys =
    typeCode === "mcq" ? ["option_id"] : typeCode === "msq" ? ["option_ids"] : ["value"];
  for (const key of Object.keys(answer)) {
    if (!allowedKeys.includes(key)) {
      throw errors.validation([
        {
          field: `answer.${key}`,
          code: "VALIDATION_INVALID_ANSWER",
          message: `Question type "${typeCode}" accepts only ${allowedKeys.join(", ")}.`,
        },
      ]);
    }
  }

  if (typeCode === "mcq") {
    const raw = answer["option_id"];
    if (raw === null || raw === undefined || raw === "") {
      if (allowEmpty) return { selectedAnswers: [], numericAnswer: null, empty: true };
      throw errors.validation([
        {
          field: "answer.option_id",
          code: "VALIDATION_REQUIRED",
          message: '"option_id" is required.',
        },
      ]);
    }
    if (!isValidOptionId(raw)) {
      throw errors.validation([
        {
          field: "answer.option_id",
          code: "VALIDATION_INVALID_ANSWER",
          message: '"option_id" must be a non-empty string of at most 64 characters.',
        },
      ]);
    }
    const validIds = new Set(
      ((snapshot["options"] as Array<{ id?: unknown }> | undefined) ?? []).map((opt) =>
        String(opt.id),
      ),
    );
    if (!validIds.has(raw)) {
      throw errors.validation([
        {
          field: "answer.option_id",
          code: "VALIDATION_INVALID_OPTION",
          message: "Selected option does not belong to this question.",
        },
      ]);
    }
    return { selectedAnswers: [raw], numericAnswer: null, empty: false };
  }

  if (typeCode === "msq") {
    const raw = answer["option_ids"];
    if (!Array.isArray(raw) || raw.length > MAX_SELECTED_OPTIONS || !raw.every(isValidOptionId)) {
      throw errors.validation([
        {
          field: "answer.option_ids",
          code: "VALIDATION_INVALID_ANSWER",
          message: `"option_ids" must be an array of at most ${MAX_SELECTED_OPTIONS} non-empty strings (max 64 chars each).`,
        },
      ]);
    }
    if (raw.length === 0) {
      if (allowEmpty) return { selectedAnswers: [], numericAnswer: null, empty: true };
      throw errors.validation([
        {
          field: "answer.option_ids",
          code: "VALIDATION_REQUIRED",
          message: "Select at least one option.",
        },
      ]);
    }
    // Duplicates carry no meaning for set-equality grading — normalize them.
    const uniqueIds = [...new Set(raw)];
    const validIds = new Set(
      ((snapshot["options"] as Array<{ id?: unknown }> | undefined) ?? []).map((opt) =>
        String(opt.id),
      ),
    );
    for (const id of uniqueIds) {
      if (!validIds.has(id)) {
        throw errors.validation([
          {
            field: "answer.option_ids",
            code: "VALIDATION_INVALID_OPTION",
            message: "Selected option does not belong to this question.",
          },
        ]);
      }
    }
    return { selectedAnswers: uniqueIds, numericAnswer: null, empty: false };
  }

  if (typeCode === "nat") {
    const numeric = parseNumericValue(answer["value"], "answer.value");
    if (numeric === null) {
      if (allowEmpty) return { selectedAnswers: [], numericAnswer: null, empty: true };
      throw errors.validation([
        { field: "answer.value", code: "VALIDATION_REQUIRED", message: '"value" is required.' },
      ]);
    }
    return { selectedAnswers: [], numericAnswer: numeric, empty: false };
  }

  throw errors.conflict("INVALID_QUESTION_TYPE", `Unsupported question type "${typeCode}"`);
}

async function resolveMutableTarget(session: PracticeSession, userId: string, questionId: string) {
  await assertSessionMutable(session, userId);
  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }
  const poolEntry = parseFrozenPool(parsedConfig).find((item) => item.questionId === questionId);
  if (!poolEntry) {
    throw errors.notFound(
      "QUESTION_NOT_IN_POOL",
      `Question ${questionId} is not part of this session's frozen pool`,
    );
  }
  const [questionVersion] = await getQuestionVersionsWithSnapshotByIds([
    poolEntry.questionVersionId,
  ]);
  if (!questionVersion) {
    throw errors.notFound(
      "QUESTION_VERSION_NOT_FOUND",
      `Question version ${poolEntry.questionVersionId} not found`,
    );
  }
  const snapshot = questionVersion.snapshot as Record<string, unknown>;
  const questionType = getQuestionType(snapshot);
  if (!questionType) {
    throw errors.conflict("INVALID_QUESTION_TYPE", "Question type not found in snapshot");
  }
  return { poolEntry, snapshot, typeCode: questionType.code };
}

// Route-compatible createSession — public snake_case DTO
export async function createSessionRoute(
  userId: string,
  input: RouteCreateSessionInput,
): Promise<PublicSessionDTO> {
  const mode = await findPracticeModeByCode(input.mode);
  if (!mode) {
    throw errors.validation([
      {
        field: "mode",
        code: "INVALID_PRACTICE_MODE",
        message: `Practice mode "${input.mode}" does not exist.`,
      },
    ]);
  }

  const requestedCount = input.questionCount ?? config.practice.defaultQuestions;
  const subjectId = input.filters.subject_id as string | undefined;
  const topicId = input.filters.topic_id as string | undefined;

  // Cross-filter integrity: referenced taxonomy must exist, be active, and agree.
  if (subjectId && !(await findActiveSubject(subjectId))) {
    throw errors.validation([
      {
        field: "filters.subject_id",
        code: "VALIDATION_UNKNOWN_SUBJECT",
        message: "Subject does not exist or is inactive.",
      },
    ]);
  }
  if (topicId) {
    const topic = await findTopicById(topicId);
    if (!topic || !topic.isActive) {
      throw errors.validation([
        {
          field: "filters.topic_id",
          code: "VALIDATION_UNKNOWN_TOPIC",
          message: "Topic does not exist or is inactive.",
        },
      ]);
    }
    if (subjectId && topic.subjectId !== subjectId) {
      throw errors.validation([
        {
          field: "filters.topic_id",
          code: "VALIDATION_TOPIC_SUBJECT_MISMATCH",
          message: "Topic does not belong to the selected subject.",
        },
      ]);
    }
  }

  // The shuffle seed is generated FIRST: it drives pool selection below
  // and is stored in selectionMetadata, so a session's pool is reproducible
  // from its frozen pool + seed (Backlog Item 6, H4).
  const shuffleSeed = Math.floor(Math.random() * 1_000_000);

  let eligibleQuestions: Awaited<ReturnType<typeof findEligiblePublishedQuestions>>;
  if (input.mode === "mistake") {
    // Owner-scoped latest-incorrect questions only.
    const mistakeRows = await incorrectAttemptsForUser(userId, {
      ...(subjectId ? { subjectId } : {}),
      ...(topicId ? { topicId } : {}),
    });
    const uniqueMistakeIds = [...new Set(mistakeRows.map((row) => row.questionId))];
    // Fetch the full mistake set (no DB-side take): selection is a seeded
    // shuffle below, not the lowest IDs.
    eligibleQuestions = await findPublishedQuestionsByIds(uniqueMistakeIds);
  } else {
    // Fetch the full eligible set ordered by id — version-less rows are
    // dropped BEFORE selection so they never consume a slot.
    eligibleQuestions = await findEligiblePublishedQuestions({
      ...(subjectId ? { subject_id: subjectId } : {}),
      ...(topicId ? { topic_id: topicId } : {}),
      year: input.filters.year as number | undefined,
      difficulty: input.filters.difficulty as string | undefined,
      question_types: input.filters.question_types as string[] | undefined,
    });
  }

  // Canonical id ordering guarantees same seed + same eligible set reproduces
  // the same pool regardless of how the caller/mocks ordered rows.
  const validQuestions = eligibleQuestions
    .filter((q) => q.versions[0])
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // Cap at min(available, requested) so a student with 3 mistakes can still
  // start a default 20-question mistake session; only an empty pool is a 422.
  const selectedQuestions = seededShuffle(validQuestions, shuffleSeed).slice(0, requestedCount);

  const validPool: FrozenPoolEntry[] = selectedQuestions.map((q, index) => ({
    questionId: q.id,
    questionVersionId: q.versions[0]!.id,
    questionNumber: index + 1,
    sequence: index + 1,
  }));

  if (validPool.length === 0) {
    throw errors.noMatchingQuestions();
  }
  const actualCount = validPool.length;

  const sessionConfig: SessionConfig = {
    mode: input.mode,
    filters: input.filters as SessionConfig["filters"],
    question_count: actualCount,
    pool: validPool.map((item) => item.questionId),
  };

  const selectionMetadata = {
    poolSnapshot: validPool,
    shuffleSeed,
    requestedCount,
    createdAt: new Date().toISOString(),
  };

  const internal = await createPracticeSession({
    userId,
    modeId: mode.id,
    config: sessionConfig,
    timed: input.timed ?? false,
    totalQuestions: actualCount,
    frozenPoolSnapshot: validPool as unknown as Prisma.InputJsonValue,
    selectionMetadata: selectionMetadata as unknown as Prisma.InputJsonValue,
  });
  return {
    id: internal.id,
    mode: input.mode,
    timed: internal.timed,
    total_questions: internal.totalQuestions,
    status: internal.status,
    started_at: internal.startedAt.toISOString(),
    expires_at: internal.deadline ?? null,
    server_time: new Date().toISOString(),
  };
}

export async function getPracticeSession(
  sessionId: string,
  userId: string,
): Promise<PublicSessionDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  // Lazy finalisation: an expired timed session reads back as completed.
  // Best-effort — a finalise failure must not break the state read; the
  // next contact retries, and attempts stay blocked past the deadline.
  const finalized = await finalizeExpiredSession(session, userId).catch(() => null);
  return await toPublicSessionDTO(finalized ?? session);
}

export async function activatePracticeSession(
  sessionId: string,
  userId: string,
): Promise<PublicSessionDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }

  const currentStatus = session.status;
  if (currentStatus === STATUS.IN_PROGRESS) {
    // An expired timed session must never come back as live: finalise it,
    // then behave exactly like a completed session (409) so callers land
    // on the completed/result flow instead of a dead practice page.
    if (session.timed && (await isTimedExpired(session))) {
      await finalizeExpiredSession(session, userId).catch(() => null);
      throw errors.conflict(
        "SUBMITTED_SESSION_IMMUTABLE",
        "Cannot activate a submitted, completed, or abandoned session",
      );
    }
    // For timed sessions, anchor deadline at START (not CREATE). First START sets startedAt + deadline.
    if (session.timed) {
      let cfg: SessionConfig | null = null;
      try {
        const cfgMaybe = parseSessionConfig(session.config) as
          SessionConfig | Promise<SessionConfig>;
        cfg = cfgMaybe instanceof Promise ? await cfgMaybe : cfgMaybe;
      } catch {
        // If config malformed, fall back to existing session
        cfg = null;
      }
      if (cfg && !cfg.deadline) {
        const now = new Date();
        const durationMs = getTimedDurationMs(session.totalQuestions);
        const deadline = new Date(now.getTime() + durationMs);
        const newConfig: SessionConfig = {
          ...cfg,
          timedDurationMs: durationMs,
          deadline: deadline.toISOString(),
        };
        // Atomic claim: a concurrent start may already have anchored the
        // deadline (returned unchanged), and a concurrent completion
        // conflicts instead of being overwritten. Those outcomes must
        // propagate — never fall back to the stale pre-start session.
        const updated = await updateSessionForStart(sessionId, userId, now, newConfig);
        return await toPublicSessionDTO(updated);
      }
    }
    return await toPublicSessionDTO(session);
  }

  if (
    currentStatus === STATUS.SUBMITTED ||
    currentStatus === STATUS.COMPLETED ||
    currentStatus === STATUS.ABANDONED
  ) {
    throw errors.conflict(
      "SUBMITTED_SESSION_IMMUTABLE",
      "Cannot activate a submitted, completed, or abandoned session",
    );
  }

  throw errors.conflict("INVALID_SESSION_STATE", `Cannot activate from status '${currentStatus}'`);
}

export async function savePracticeAnswer(input: SaveAnswerInput): Promise<void> {
  const session = await findSessionByIdAndOwner(input.sessionId, input.userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${input.sessionId} not found or not owned`);
  }

  if (
    session.status === STATUS.SUBMITTED ||
    session.status === STATUS.COMPLETED ||
    session.status === STATUS.ABANDONED
  ) {
    throw errors.conflict(
      "SUBMITTED_SESSION_IMMUTABLE",
      "Cannot modify answers for a submitted, completed, or abandoned session",
    );
  }

  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict(
      "INVALID_SESSION_STATE",
      `Cannot save answer in status "${session.status}"`,
    );
  }

  await assertTimedSessionStarted(session);

  if (session.timed && (await isTimedExpired(session))) {
    // Finalise first (best-effort) so the expired session shows up as
    // completed with its pre-deadline score; the attempt itself is still
    // rejected — the deadline is authoritative.
    await finalizeExpiredSession(session, input.userId).catch(() => null);
    throw errors.sessionExpired();
  }

  const upsertInput: Parameters<typeof upsertAnswer>[0] = {
    sessionId: input.sessionId,
    userId: input.userId,
    questionId: input.questionId,
    questionVersionId: input.publishedVersionId,
    sequence: input.questionNumber ?? 0,
    questionNumber: input.questionNumber,
    answerState:
      input.answerState ??
      (input.selectedAnswers && input.selectedAnswers.length > 0 ? "answered" : "unanswered"),
    markedForReview: input.markedForReview ?? false,
    selectedAnswers: input.selectedAnswers ?? undefined,
    numericAnswer: input.numericAnswer,
  };

  await upsertAnswer(upsertInput);
}

// Route-compatible recordAttempt (graded submit)
export async function recordAttemptRoute(
  sessionId: string,
  userId: string,
  input: RouteRecordAttemptInput,
): Promise<RecordAttemptResult> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session)
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);

  const { poolEntry, snapshot, typeCode } = await resolveMutableTarget(
    session,
    userId,
    input.question_id,
  );
  const parsed = parseAnswerForSnapshot(input.answer, typeCode, snapshot);

  const marks = Number(getSnapshotValue<number>(snapshot, "marks") ?? 1);
  const negativeMarks =
    getSnapshotValue<number>(snapshot, "negativeMarks") ??
    getSnapshotValue<number>(snapshot, "negative_marks");

  const gradingResult = gradePracticeAnswer({
    questionTypeCode: typeCode,
    studentAnswer: {
      selectedAnswers: parsed.selectedAnswers,
      numericAnswer: parsed.numericAnswer,
    },
    snapshot,
    marks,
    negativeMarks,
  });

  // Persist and compute XP inside the same transaction. Draft saves never earn XP.
  // Timed in-progress sessions defer XP to completion: an immediate grant would
  // reveal correctness through the XP summary while the verdict is sealed.
  const deferXp = session.timed && session.status === STATUS.IN_PROGRESS;
  const attempt = await upsertAnswer({
    sessionId,
    userId,
    questionId: input.question_id,
    questionVersionId: poolEntry.questionVersionId,
    sequence: poolEntry.sequence,
    questionNumber: poolEntry.questionNumber,
    answerState: "answered",
    ...(input.marked_for_review !== undefined ? { markedForReview: input.marked_for_review } : {}),
    selectedAnswers: parsed.selectedAnswers,
    numericAnswer: parsed.numericAnswer,
    timeTakenSeconds: input.time_taken_seconds,
    isCorrect: gradingResult.correct,
    marks: gradingResult.marksAwarded,
    negativeMarksApplied: gradingResult.negativeMarksApplied,
    isDraft: false,
    onPersisted: async (tx, persistedAttempt) => {
      if (deferXp) return;
      const priorFacts = await listPriorAttemptFactsForQuestion(userId, input.question_id, tx);
      const priorHistory = priorFacts.filter((fact) => fact.attemptId !== persistedAttempt.id);
      const computed = computeAttemptXp({
        userId,
        attemptId: persistedAttempt.id,
        questionId: input.question_id,
        isCorrect: persistedAttempt.isCorrect,
        priorHistory,
      });
      if (computed) {
        await grantXp(
          {
            userId,
            eventType: computed.eventType,
            points: computed.points,
            idempotencyKey: computed.idempotencyKey,
            referenceId: persistedAttempt.id,
          },
          tx,
        );
      }
    },
  });

  invalidateAttemptFacts(userId);
  const shouldHideVerdict = session.timed && session.status === STATUS.IN_PROGRESS;
  return {
    created: true,
    payload: {
      attempt_id: attempt.id,
      question_id: input.question_id,
      is_correct: shouldHideVerdict ? null : gradingResult.correct,
      marks: shouldHideVerdict ? null : gradingResult.marksAwarded,
      time_taken_seconds: input.time_taken_seconds,
    },
  };
}

/**
 * Ungraded draft persistence (navigation/autosave/clear-response). Never grades,
 * never awards XP, and never counts as an attempted question in results/history
 * until submitted via POST /:id/attempts.
 */
export async function saveDraftAttempt(
  sessionId: string,
  userId: string,
  input: RouteSaveDraftInput,
) {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session)
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);

  const { poolEntry, snapshot, typeCode } = await resolveMutableTarget(
    session,
    userId,
    input.question_id,
  );
  const parsed = parseAnswerForSnapshot(input.answer, typeCode, snapshot, { allowEmpty: true });

  const attempt = await upsertAnswer({
    sessionId,
    userId,
    questionId: input.question_id,
    questionVersionId: poolEntry.questionVersionId,
    sequence: poolEntry.sequence,
    questionNumber: poolEntry.questionNumber,
    answerState: parsed.empty ? "unanswered" : "answered",
    ...(input.marked_for_review !== undefined ? { markedForReview: input.marked_for_review } : {}),
    selectedAnswers: parsed.selectedAnswers,
    numericAnswer: parsed.numericAnswer,
    ...(input.time_taken_seconds !== undefined
      ? { timeTakenSeconds: input.time_taken_seconds }
      : {}),
    isCorrect: false,
    marks: 0,
    negativeMarksApplied: 0,
    isDraft: true,
  });

  invalidateAttemptFacts(userId);
  const state = readAttemptState(attempt.selectedAnswers);
  return {
    questionId: input.question_id,
    questionVersionId: poolEntry.questionVersionId,
    questionNumber: poolEntry.questionNumber,
    selectedAnswers: state.values ?? [],
    numericAnswer: state.numericAnswer ?? null,
    answerState: state.__answerState ?? (parsed.empty ? "unanswered" : "answered"),
    markedForReview: state.__markedForReview ?? false,
    isCorrect: null,
    marks: null,
    timeTakenSeconds: attempt.timeTakenSeconds,
    attemptId: attempt.id,
  };
}

// Helper functions to extract data from QuestionVersion snapshot
function getSnapshotValue<T>(snapshot: Record<string, unknown>, key: string): T | undefined {
  return snapshot[key] as T | undefined;
}

function getQuestionType(
  snapshot: Record<string, unknown>,
): { code: string; supportsMultiple?: boolean } | undefined {
  const qt = getSnapshotValue<Record<string, unknown>>(snapshot, "questionType");
  if (qt && qt.code) {
    return {
      code: String(qt.code),
      supportsMultiple: qt.supportsMultiple as boolean | undefined,
    };
  }
  // snake_case fallback: publish/seed snapshots store `type_code` string (e.g., "mcq")
  const typeCodeSnake =
    getSnapshotValue<string>(snapshot, "type_code") ??
    getSnapshotValue<string>(snapshot, "typeCode");
  if (typeCodeSnake) {
    return { code: String(typeCodeSnake), supportsMultiple: undefined };
  }
  return undefined;
}

const MAX_SELECTED_OPTIONS = 26;

function isValidOptionId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

export async function getPracticeSessionAnswers(sessionId: string, userId: string) {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  const answers = await listAnswersForSession(sessionId);
  const shouldHideVerdict = session.timed && session.status === STATUS.IN_PROGRESS;
  return answers.map((row) => {
    const state = readAttemptState(row.selectedAnswers);
    const isDraft = state.__draft === true;
    return {
      questionId: row.questionVersion?.questionId ?? null,
      questionVersionId: row.questionVersionId,
      questionNumber: row.sequence,
      selectedAnswers: state.values ?? [],
      numericAnswer: state.numericAnswer ?? null,
      answerState: state.__answerState,
      markedForReview: state.__markedForReview ?? false,
      isCorrect: shouldHideVerdict || isDraft ? null : row.isCorrect,
      marks: shouldHideVerdict || isDraft ? null : Number(row.marks ?? 0),
      timeTakenSeconds: row.timeTakenSeconds ?? 0,
      attemptId: row.id,
    };
  });
}

// getSessionQuestions — built from the frozen immutable QuestionVersion snapshot
// (never live QuestionOption rows, whose IDs change when a new revision is saved).
export interface SessionQuestionDTO {
  id: string;
  body: string;
  type_code: string;
  gate_year: number;
  marks: number;
  negative_marks: number | null;
  difficulty: string;
  subject?: { id: string; code: string; name: string };
  topic?: { id: string; name: string } | null;
  unit?: string | null;
  options: Array<{ id: string; body: string; sort_order: number }>;
}

async function taxonomyLookupForSnapshots(snapshots: Array<Record<string, unknown>>) {
  const subjectIds = new Set<string>();
  const topicIds = new Set<string>();
  for (const snap of snapshots) {
    const sid = (snap["subject_id"] ?? snap["subjectId"]) as string | undefined;
    const tid = (snap["topic_id"] ?? snap["topicId"]) as string | null | undefined;
    if (sid) subjectIds.add(sid);
    if (tid) topicIds.add(tid);
  }
  const [subjects, topics] = await Promise.all([
    subjectNamesByIds([...subjectIds]),
    topicNamesByIds([...topicIds]),
  ]);
  return { subjects, topics };
}

export async function getSessionQuestions(
  sessionId: string,
  userId: string,
): Promise<SessionQuestionDTO[]> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  await finalizeExpiredSession(session, userId).catch(() => null);
  // Terminal/expired sessions carry a deadline (or are no longer
  // in-progress), so completed/result reads are unaffected.
  await assertTimedSessionStarted(session);

  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }
  const frozenPool = parseFrozenPool(parsedConfig);
  const questionVersions = await getQuestionVersionsByIds(
    frozenPool.map((item) => item.questionVersionId),
  );
  const versionMap = new Map(questionVersions.map((qv) => [qv.id, qv]));
  const snapshots = questionVersions.map((qv) => qv.snapshot as Record<string, unknown>);
  const { subjects, topics } = await taxonomyLookupForSnapshots(snapshots);

  const questions: SessionQuestionDTO[] = [];
  for (const poolEntry of frozenPool) {
    const qv = versionMap.get(poolEntry.questionVersionId);
    if (!qv) continue;
    const snapshot = qv.snapshot as Record<string, unknown>;
    const live = qv.question as unknown as {
      body: string;
      marks: unknown;
      difficulty: string;
      gateYear: number;
      negativeMarks: unknown;
      subject: { id: string; code: string; name: string };
      topic: { id: string; name: string } | null;
      questionType: { code: string; hasOptions: boolean };
      options?: Array<{ id: string; body: string; sortOrder: number }>;
    };
    const typeCode = getQuestionType(snapshot)?.code ?? live.questionType.code;
    const marks = Number(snapshot["marks"] ?? live.marks ?? 1);
    const rawNeg = snapshot["negative_marks"] ?? snapshot["negativeMarks"] ?? live.negativeMarks;
    const negativeMarks =
      typeCode === "mcq"
        ? rawNeg === null || rawNeg === undefined
          ? Math.round((marks / 3) * 1000) / 1000
          : Number(rawNeg)
        : 0;

    const subjectId = (snapshot["subject_id"] as string | undefined) ?? live.subject?.id;
    const topicId = (snapshot["topic_id"] as string | null | undefined) ?? live.topic?.id ?? null;
    const subject = (subjectId ? subjects.get(subjectId) : undefined) ?? live.subject;
    const topicMeta = topicId ? topics.get(topicId) : undefined;
    const topic = topicId
      ? { id: topicId, name: topicMeta?.name ?? live.topic?.name ?? "Topic" }
      : null;

    let options: SessionQuestionDTO["options"] = [];
    if (Array.isArray(snapshot["options"])) {
      options = (snapshot["options"] as Array<Record<string, unknown>>).map((opt, index) => ({
        id: String(opt.id),
        body: String(opt.body ?? ""),
        sort_order: Number(opt.sort_order ?? opt.sortOrder ?? index),
      }));
    } else if (live.questionType.hasOptions && Array.isArray(live.options)) {
      options = live.options.map((opt) => ({
        id: opt.id,
        body: opt.body,
        sort_order: opt.sortOrder,
      }));
    }

    let unit: string | null = null;
    if (typeCode === "nat") {
      const nas = getNumericAnswers(snapshot);
      unit = nas.find((na) => na.unit && na.unit.trim().length > 0)?.unit ?? null;
    }

    questions.push({
      id: poolEntry.questionId,
      body: String(snapshot["body"] ?? live.body),
      type_code: typeCode,
      gate_year: Number(snapshot["gate_year"] ?? live.gateYear ?? 0),
      marks,
      negative_marks: negativeMarks,
      difficulty: String(snapshot["difficulty"] ?? live.difficulty ?? "medium"),
      ...(subject ? { subject: { id: subject.id, code: subject.code, name: subject.name } } : {}),
      topic,
      unit,
      options,
    });
  }
  return questions;
}

// completeSession — atomic in_progress → completed + score + once-only session XP.
export async function completeSession(sessionId: string, userId: string): Promise<SessionDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  if (session.status === STATUS.COMPLETED) {
    throw errors.conflict("SESSION_ALREADY_COMPLETED", "Session is already completed");
  }
  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict(
      "INVALID_SESSION_STATE",
      `Cannot complete session with status "${session.status}"`,
    );
  }

  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }
  const frozenPool = parseFrozenPool(parsedConfig);
  const frozenVersionIds = frozenPool.map((item) => item.questionVersionId);
  const score = await calculateSessionScore(sessionId, frozenVersionIds);
  const sessionPoints = parsedConfig.mode === "mistake" ? 3 : 5;

  const updated = await completeSessionRepo(
    sessionId,
    userId,
    score,
    async (tx) => {
      // Timed sessions defer per-attempt XP until submit (see recordAttemptRoute),
      // so the XP total can never leak a verdict while the clock is running.
      if (session.timed) await grantDeferredAttemptXp(sessionId, userId, tx);
      await grantXp(
        {
          userId,
          eventType: "session_complete",
          points: sessionPoints,
          idempotencyKey: `session_complete:${userId}:${sessionId}`,
          referenceId: sessionId,
        },
        tx as Parameters<typeof grantXp>[1],
      );
    },
    (tx) => calculateSessionScore(sessionId, frozenVersionIds, tx),
  );
  invalidateAttemptFacts(userId);
  return await toSessionDTO(updated);
}

/**
 * Grants the per-attempt XP that timed sessions withheld while in progress.
 * Runs inside the completion transaction; idempotency keys make it safe to
 * replay, and history is evaluated in answer order exactly as it would have
 * been at answer time.
 */
async function grantDeferredAttemptXp(
  sessionId: string,
  userId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const attempts = await tx.attempt.findMany({
    where: { sessionId, userId, isCorrect: true },
    orderBy: { answeredAt: "asc" },
    select: {
      id: true,
      isCorrect: true,
      answeredAt: true,
      selectedAnswers: true,
      questionVersion: { select: { questionId: true } },
    },
  });
  const correctQuestionIds = [
    ...new Set(
      attempts
        .filter((a) => readAttemptState(a.selectedAnswers).__draft !== true)
        .map((a) => a.questionVersion.questionId),
    ),
  ];
  const priorFactsByQuestion = await listPriorAttemptFactsForQuestions(
    userId,
    correctQuestionIds,
    tx,
  );
  for (const attempt of attempts) {
    if (readAttemptState(attempt.selectedAnswers).__draft === true) continue;
    const questionId = attempt.questionVersion.questionId;
    const priorFacts = priorFactsByQuestion.get(questionId) ?? [];
    const priorHistory = priorFacts.filter(
      (fact) =>
        fact.attemptId !== attempt.id && fact.answeredAt.getTime() <= attempt.answeredAt.getTime(),
    );
    const computed = computeAttemptXp({
      userId,
      attemptId: attempt.id,
      questionId,
      isCorrect: true,
      priorHistory,
    });
    if (!computed) continue;
    await grantXp(
      {
        userId,
        eventType: computed.eventType,
        points: computed.points,
        idempotencyKey: computed.idempotencyKey,
        referenceId: attempt.id,
      },
      tx as Parameters<typeof grantXp>[1],
    );
  }
}

// getResult — comprehensive result built from immutable frozen snapshots.
export interface QuestionResultDTO {
  questionId: string;
  questionVersionId: string;
  questionNumber: number;
  sequence: number;
  questionType: string;
  body: string;
  gateYear: number | null;
  subjectName: string | null;
  topicId: string | null;
  topicName: string | null;
  marks: number;
  difficulty: string;
  attempted: boolean;
  correct: boolean;
  marksAwarded: number;
  negativeMarksApplied: number;
  markedForReview: boolean;
  explanation: string | null;
  timeTakenSeconds: number;
  studentAnswer: {
    selectedAnswers?: string[];
    numericAnswer?: number | null;
  };
  options?: Array<{
    id: string;
    body: string;
    sortOrder: number;
    selected: boolean;
    isCorrect?: boolean;
  }>;
  correctValue?: number;
  correctRange?: { min: number; max: number } | null;
}

export interface PublicResultDTO {
  session_id: string;
  mode: string;
  timed: boolean;
  status: string;
  started_at: string;
  ended_at: string | null;
  score: { total_marks: number; max_marks: number; negative_marks: number; gross_marks: number };
  summary: { attempted: number; correct: number; incorrect: number; skipped: number };
  per_topic: Array<{
    topic_id: string | null;
    topic_name: string | null;
    subject_name: string | null;
    attempted: number;
    correct: number;
    incorrect: number;
  }>;
  mistakes: string[];
  explanations: Array<{ question_id: string; explanation: string }>;
  questions: QuestionResultDTO[];
}

function natAcceptedRange(snapshot: Record<string, unknown>): { min: number; max: number } | null {
  const nas = getNumericAnswers(snapshot);
  if (nas.length === 0) return null;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const na of nas) {
    if (!Number.isFinite(na.value)) continue;
    const tol = Math.max(
      Number.isFinite(na.toleranceAbs) ? na.toleranceAbs : 0,
      na.value !== 0 && Number.isFinite(na.toleranceRel) ? Math.abs(na.value * na.toleranceRel) : 0,
    );
    min = Math.min(min, na.value - tol);
    max = Math.max(max, na.value + tol);
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
}

export async function getResult(sessionId: string, userId: string): Promise<PublicResultDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  if (session.status !== STATUS.COMPLETED && session.status !== STATUS.SUBMITTED) {
    throw errors.conflict("RESULT_NOT_READY", "Session not completed yet");
  }

  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }
  const frozenPool = parseFrozenPool(parsedConfig);
  const frozenQuestionVersionIds = frozenPool.map((item) => item.questionVersionId);

  const [questionVersions, attempts, maxPossibleMarks] = await Promise.all([
    getQuestionVersionsWithSnapshotByIds(frozenQuestionVersionIds),
    listAnswersForSession(sessionId),
    getMaxPossibleMarks(frozenQuestionVersionIds),
  ]);
  const versionMap = new Map(questionVersions.map((qv) => [qv.id, qv]));
  const attemptMap = new Map(attempts.map((a) => [a.questionVersionId, a]));
  const { subjects, topics } = await taxonomyLookupForSnapshots(
    questionVersions.map((qv) => qv.snapshot as Record<string, unknown>),
  );

  const questions: QuestionResultDTO[] = [];
  let attemptedCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let totalMarksAwarded = new Prisma.Decimal(0);
  let totalNegativeMarks = new Prisma.Decimal(0);
  const perTopicMap = new Map<
    string | null,
    {
      topic_name: string | null;
      subject_name: string | null;
      attempted: number;
      correct: number;
      incorrect: number;
    }
  >();
  const mistakes: string[] = [];
  const explanations: Array<{ question_id: string; explanation: string }> = [];

  for (const poolEntry of frozenPool) {
    const qv = versionMap.get(poolEntry.questionVersionId);
    if (!qv) continue;

    const snapshot = qv.snapshot as Record<string, unknown>;
    const live = qv.question as unknown as {
      body: string;
      marks: unknown;
      difficulty: string;
      gateYear: number;
      explanation: string | null;
      subjectId: string;
      topicId: string | null;
      subject?: { id: string; code: string; name: string };
      topic?: { id: string; name: string } | null;
      questionType: { code: string; hasOptions: boolean };
      options?: Array<{ id: string; body: string; sortOrder: number }>;
    };
    const typeCode = getQuestionType(snapshot)?.code ?? live.questionType.code;
    const marks = Number(snapshot["marks"] ?? live.marks ?? 1);
    const body = String(snapshot["body"] ?? live.body);
    const difficulty = String(snapshot["difficulty"] ?? live.difficulty ?? "medium");
    const gateYear = Number(snapshot["gate_year"] ?? live.gateYear ?? 0) || null;
    const explanation =
      (
        (snapshot["explanation"] as string | null | undefined) ??
        live.explanation ??
        null
      )?.trim() || null;

    const subjectId = (snapshot["subject_id"] as string | undefined) ?? live.subjectId;
    const topicId = ((snapshot["topic_id"] as string | null | undefined) ?? live.topicId) || null;
    const subjectName =
      (subjectId ? subjects.get(subjectId)?.name : undefined) ?? live.subject?.name ?? null;
    const topicName = topicId ? (topics.get(topicId)?.name ?? live.topic?.name ?? null) : null;

    const attempt = attemptMap.get(poolEntry.questionVersionId);
    const state = readAttemptState(attempt?.selectedAnswers);
    // Ungraded draft saves are NOT attempts (OD-06 skipped).
    const attempted = Boolean(attempt) && state.__draft !== true;
    const isCorrect = attempted ? attempt?.isCorrect === true : false;
    const marksAwardedDec = attempted
      ? new Prisma.Decimal(attempt?.marks ?? 0)
      : new Prisma.Decimal(0);
    const negativeDec = attempted
      ? new Prisma.Decimal(state.__negativeMarksApplied ?? 0)
      : new Prisma.Decimal(0);
    const marksAwarded = Number(marksAwardedDec.toDecimalPlaces(3));
    const negativeMarksApplied = Number(negativeDec.toDecimalPlaces(3));

    if (attempted) {
      attemptedCount += 1;
      if (isCorrect) correctCount += 1;
      else {
        incorrectCount += 1;
        mistakes.push(poolEntry.questionId);
      }
      totalMarksAwarded = totalMarksAwarded.plus(marksAwardedDec);
      totalNegativeMarks = totalNegativeMarks.plus(negativeDec);
    }

    const topicEntry = perTopicMap.get(topicId) ?? {
      topic_name: topicName,
      subject_name: subjectName,
      attempted: 0,
      correct: 0,
      incorrect: 0,
    };
    if (attempted) {
      topicEntry.attempted += 1;
      if (isCorrect) topicEntry.correct += 1;
      else topicEntry.incorrect += 1;
    }
    perTopicMap.set(topicId, topicEntry);

    if (explanation) {
      explanations.push({ question_id: poolEntry.questionId, explanation });
    }

    const studentSelected = state.values ?? [];
    let options: QuestionResultDTO["options"] = undefined;
    if (typeCode === "mcq" || typeCode === "msq") {
      const correctOptionIds = getCorrectOptionIds(snapshot);
      const rawOptions = Array.isArray(snapshot["options"])
        ? (snapshot["options"] as Array<Record<string, unknown>>).map((opt, index) => ({
            id: String(opt.id),
            body: String(opt.body ?? ""),
            sortOrder: Number(opt.sort_order ?? opt.sortOrder ?? index),
          }))
        : (live.options ?? []).map((opt) => ({
            id: opt.id,
            body: opt.body,
            sortOrder: opt.sortOrder,
          }));
      options = rawOptions.map((opt) => ({
        ...opt,
        selected: studentSelected.includes(opt.id),
        isCorrect: correctOptionIds.includes(opt.id),
      }));
    }

    let correctValue: number | undefined = undefined;
    let correctRange: { min: number; max: number } | null = null;
    if (typeCode === "nat") {
      correctRange = natAcceptedRange(snapshot);
      const nas = getNumericAnswers(snapshot);
      if (nas.length > 0) correctValue = nas[0].value;
    }

    questions.push({
      questionId: poolEntry.questionId,
      questionVersionId: poolEntry.questionVersionId,
      questionNumber: poolEntry.questionNumber,
      sequence: poolEntry.sequence,
      questionType: typeCode,
      body,
      gateYear,
      subjectName,
      topicId,
      topicName,
      marks,
      difficulty,
      attempted,
      correct: isCorrect,
      marksAwarded,
      negativeMarksApplied,
      markedForReview: state.__markedForReview === true,
      explanation,
      timeTakenSeconds: attempted ? (attempt?.timeTakenSeconds ?? 0) : 0,
      studentAnswer: {
        selectedAnswers: studentSelected,
        numericAnswer: state.numericAnswer ?? null,
      },
      ...(options ? { options } : {}),
      ...(correctValue !== undefined ? { correctValue } : {}),
      ...(typeCode === "nat" ? { correctRange } : {}),
    });
  }

  const totalQuestions = frozenPool.length;
  const unansweredCount = Math.max(0, totalQuestions - attemptedCount);

  const per_topic: PublicResultDTO["per_topic"] = [...perTopicMap.entries()]
    .map(([topic_id, vals]) => ({ topic_id, ...vals }))
    .sort((a, b) => {
      if (a.topic_id === null) return 1;
      if (b.topic_id === null) return -1;
      return a.topic_id.localeCompare(b.topic_id);
    });

  const mode = parsedConfig.mode && parsedConfig.mode !== "default" ? parsedConfig.mode : "topic";
  const net = Number(totalMarksAwarded.toDecimalPlaces(3));
  const neg = Number(totalNegativeMarks.toDecimalPlaces(3));

  return {
    session_id: session.id,
    mode,
    timed: session.timed,
    status: session.status,
    started_at: session.startedAt.toISOString(),
    ended_at: session.endedAt ? session.endedAt.toISOString() : null,
    score: {
      total_marks: net,
      max_marks: Number(maxPossibleMarks),
      negative_marks: neg,
      gross_marks: Number(totalMarksAwarded.plus(totalNegativeMarks).toDecimalPlaces(3)),
    },
    summary: {
      attempted: attemptedCount,
      correct: correctCount,
      incorrect: incorrectCount,
      skipped: unansweredCount,
    },
    per_topic,
    mistakes,
    explanations,
    questions,
  };
}

export interface HistoryItemDTO {
  id: string;
  mode: string;
  timed: boolean;
  total_questions: number;
  status: string;
  started_at: string;
  ended_at: string | null;
  expires_at: string | null;
  score: {
    total_marks: number;
    max_marks: number;
    negative_marks: number;
    gross_marks: number;
  } | null;
  summary: { attempted: number; correct: number; incorrect: number; skipped: number } | null;
}

export async function listPracticeSessions(
  userId: string,
  query: { page: number; pageSize: number; status?: string; mode?: string },
): Promise<{ items: HistoryItemDTO[]; total: number }> {
  const { rows, total } = await listSessionsForUser(userId, query);
  if (rows.length === 0) return { items: [], total };

  // Lazy-finalize any expired timed sessions on this page before computing summaries.
  const refreshedRows = await Promise.all(
    rows.map(async (row) => {
      if (row.status === STATUS.IN_PROGRESS && row.timed) {
        const finalized = await finalizeExpiredSession(
          row as unknown as PracticeSession,
          userId,
        ).catch(() => null);
        // finalizeExpiredSession reloads without the `mode` include — preserve
        // the relation already fetched by listSessionsForUser.
        return finalized ? ({ ...finalized, mode: row.mode } as unknown as typeof row) : row;
      }
      return row;
    }),
  );

  // If lazy finalisation failed transiently for an expired row matched under
  // ?status=completed, do not leak an in_progress row into a completed filter.
  const visibleRows = query.status
    ? refreshedRows.filter((row) => row.status === query.status)
    : refreshedRows;
  const adjustedTotal = Math.max(0, total - (rows.length - visibleRows.length));
  if (visibleRows.length === 0) return { items: [], total: adjustedTotal };

  const sessionIds = visibleRows.map((r) => r.id);
  const allAttempts = await listAttemptsForSessions(sessionIds);
  const attemptsBySession = new Map<string, typeof allAttempts>();
  for (const a of allAttempts) {
    if (readAttemptState(a.selectedAnswers).__draft === true) continue;
    const arr = attemptsBySession.get(a.sessionId) ?? [];
    arr.push(a);
    attemptsBySession.set(a.sessionId, arr);
  }

  const versionIdsBySession = new Map<string, string[]>();
  const allVersionIds: string[] = [];
  for (const row of visibleRows) {
    let ids: string[] = [];
    try {
      const cfg = await parseSessionConfig(row.config);
      const snap = cfg.frozenPoolSnapshot as Array<{ questionVersionId: string }> | undefined;
      if (Array.isArray(snap)) ids = snap.map((e) => String(e.questionVersionId)).filter(Boolean);
    } catch {
      ids = [];
    }
    versionIdsBySession.set(row.id, ids);
    allVersionIds.push(...ids);
  }
  const snapshots = await getQuestionVersionSnapshotsBulk([...new Set(allVersionIds)]);
  const snapshotMap = new Map<string, number>();
  for (const v of snapshots) {
    const snap = v.snapshot as unknown as Record<string, unknown>;
    snapshotMap.set(v.id, Number(snap?.marks ?? 0));
  }

  const items: HistoryItemDTO[] = [];
  for (const row of visibleRows) {
    let mode = row.mode?.code ?? "topic";
    try {
      const cfg = await parseSessionConfig(row.config);
      if (cfg.mode && cfg.mode !== "default") mode = cfg.mode;
    } catch {
      // keep db mode
    }
    const deadline = await getDeadlineForSession(row as unknown as PracticeSession);
    const expires_at = deadline ? deadline.toISOString() : null;
    const started_at = row.startedAt.toISOString();
    const ended_at = row.endedAt ? new Date(row.endedAt).toISOString() : null;

    const isCompleted = row.status === STATUS.COMPLETED || row.status === STATUS.SUBMITTED;
    if (!isCompleted) {
      items.push({
        id: row.id,
        mode,
        timed: row.timed,
        total_questions: row.totalQuestions,
        status: row.status,
        started_at,
        ended_at,
        expires_at,
        score: null,
        summary: null,
      });
      continue;
    }

    const attempts = attemptsBySession.get(row.id) ?? [];
    const attempted = attempts.length;
    const correct = attempts.filter((a) => a.isCorrect).length;
    const incorrect = attempted - correct;
    const skipped = Math.max(0, row.totalQuestions - attempted);

    let totalMarks = new Prisma.Decimal(0);
    let negativeMarks = new Prisma.Decimal(0);
    for (const a of attempts) {
      totalMarks = totalMarks.plus(new Prisma.Decimal(a.marks ?? 0));
      negativeMarks = negativeMarks.plus(
        new Prisma.Decimal(readAttemptState(a.selectedAnswers).__negativeMarksApplied ?? 0),
      );
    }
    let maxMarks = 0;
    for (const vid of versionIdsBySession.get(row.id) ?? []) {
      maxMarks += snapshotMap.get(vid) ?? 0;
    }

    items.push({
      id: row.id,
      mode,
      timed: row.timed,
      total_questions: row.totalQuestions,
      status: row.status,
      started_at,
      ended_at,
      expires_at,
      score: {
        total_marks: Number(totalMarks.toDecimalPlaces(3)),
        max_marks: maxMarks,
        negative_marks: Number(negativeMarks.toDecimalPlaces(3)),
        gross_marks: Number(totalMarks.plus(negativeMarks).toDecimalPlaces(3)),
      },
      summary: { attempted, correct, incorrect, skipped },
    });
  }

  return { items, total: adjustedTotal };
}

// Compatibility aliases for routes
export const startSession = activatePracticeSession;
export const recordAttempt = recordAttemptRoute;
export const getSessionState = getPracticeSession;
export const createSession = createSessionRoute;
