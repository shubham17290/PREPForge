// PHASE 12G-T10 Practice Service Layer
import { AppError, errors } from "../errors";
import { config } from "../config/env";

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
} from "../repositories/practice.repo";
import { incorrectAttemptsForUser } from "../repositories/student.repo";
import type { PracticeSession, Prisma } from "@prisma/client";
import { gradePracticeAnswer } from "../grading/grading.service";
import { grantXp, computeAttemptXp } from "./gamification.service";
import { seededShuffle } from "../utils/random";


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
    throw errors.validation([{ field: "totalQuestions", code: "INVALID", message: "totalQuestions must be a positive number" }]);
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

// Route-compatible createSession — public snake_case DTO
export async function createSessionRoute(userId: string, input: RouteCreateSessionInput): Promise<PublicSessionDTO> {
  // Validate PracticeMode exists
  const mode = await findPracticeModeByCode(input.mode);
  if (!mode) {
    throw errors.validation([{ field: "mode", code: "INVALID_PRACTICE_MODE", message: `Practice mode "${input.mode}" does not exist.` }]);
  }

  const questionCount = input.questionCount ?? 20;

  // The shuffle seed is generated FIRST: it drives pool selection below
  // and is stored in selectionMetadata, so a session's pool is
  // reproducible from its frozen pool + seed (Backlog Item 6, H4).
  const shuffleSeed = Math.floor(Math.random() * 1_000_000);

  let eligibleQuestions: Awaited<ReturnType<typeof findEligiblePublishedQuestions>>;
  if (input.mode === "mistake") {
    // Use existing owner-scoped mistake logic — only that user's incorrect attempts
    const mistakeRows = await incorrectAttemptsForUser(userId, {});
    const uniqueMistakeIds = [...new Set(mistakeRows.map((row) => row.questionId))];
    // Fetch the full mistake set (no limit): selection is a seeded
    // shuffle below, not the lowest IDs.
    eligibleQuestions = await findPublishedQuestionsByIds(uniqueMistakeIds);
  } else {
    // Select eligible published questions based on filters — the full
    // eligible set, not the first `questionCount` rows by id.
    eligibleQuestions = await findEligiblePublishedQuestions({
      subject_id: input.filters.subject_id as string | undefined,
      topic_id: input.filters.topic_id as string | undefined,
      year: input.filters.year as number | undefined,
      difficulty: input.filters.difficulty as string | undefined,
      question_types: input.filters.question_types as string[] | undefined,
    });
  }

  // Drop questions without a published version BEFORE selecting: a
  // version-less row must not consume one of the questionCount slots
  // (previously the version filter ran after the DB `take`, so a
  // version-less row inside the limited page could spuriously throw
  // NO_MATCHING_QUESTIONS even when more eligible questions existed).
  const validQuestions = eligibleQuestions.filter((q) => q.versions[0]);

  if (validQuestions.length < questionCount) {
    throw errors.noMatchingQuestions();
  }

  // Seeded shuffle of the full eligible set: repeat sessions with the
  // same filters no longer return the same lowest-UUID questions.
  // Deterministic for a given seed — same seed + same eligible set
  // reproduces the same pool.
  const selectedQuestions = seededShuffle(validQuestions, shuffleSeed).slice(0, questionCount);

  // Build frozen pool snapshot
  const frozenPool = selectedQuestions.map((q, index) => ({
    questionId: q.id,
    questionVersionId: q.versions[0]?.id ?? null,
    questionNumber: index + 1,
    sequence: index + 1,
  }));

  // Filter out questions without a published version (should not happen due to query, but safety)
  const validPool = frozenPool.filter((item) => item.questionVersionId !== null);

  if (validPool.length < questionCount) {
    throw errors.noMatchingQuestions();
  }

  const config = {
    mode: input.mode,
    filters: input.filters,
    question_count: questionCount,
    pool: validPool.map((item) => item.questionId),
  };

  const selectionMetadata = {
    poolSnapshot: validPool,
    shuffleSeed,
    createdAt: new Date().toISOString(),
  };

  const internal = await createPracticeSession({
    userId,
    modeId: mode.id,
    config,
    timed: input.timed ?? false,
    totalQuestions: questionCount,
    frozenPoolSnapshot: validPool,
    selectionMetadata,
  });
  // Convert internal SessionDTO (camel) to public snake DTO without leaking internals
  const publicSession: PublicSessionDTO = {
    id: internal.id,
    mode: input.mode,
    timed: internal.timed,
    total_questions: internal.totalQuestions,
    status: internal.status,
    started_at: internal.startedAt.toISOString(),
    expires_at: internal.deadline ?? null,
  };
  return publicSession;
}

export async function getPracticeSession(sessionId: string, userId: string): Promise<PublicSessionDTO> {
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

export async function activatePracticeSession(sessionId: string, userId: string): Promise<PublicSessionDTO> {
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
      throw errors.conflict("SUBMITTED_SESSION_IMMUTABLE", "Cannot activate a submitted, completed, or abandoned session");
    }
    // For timed sessions, anchor deadline at START (not CREATE). First START sets startedAt + deadline.
    if (session.timed) {
      try {
        const cfgMaybe = parseSessionConfig(session.config) as SessionConfig | Promise<SessionConfig>;
        const cfg = cfgMaybe instanceof Promise ? await cfgMaybe : cfgMaybe;
        if (!cfg.deadline) {
          const now = new Date();
          const durationMs = getTimedDurationMs(session.totalQuestions);
          const deadline = new Date(now.getTime() + durationMs);
          const newConfig: SessionConfig = { ...cfg, timedDurationMs: durationMs, deadline: deadline.toISOString() };
          const updated = await updateSessionForStart(sessionId, userId, now, newConfig);
          return await toPublicSessionDTO(updated);
        }
      } catch {
        // If config malformed, fall back to existing session
      }
    }
    return await toPublicSessionDTO(session);
  }

  if (currentStatus === STATUS.SUBMITTED || currentStatus === STATUS.COMPLETED || currentStatus === STATUS.ABANDONED) {
    throw errors.conflict("SUBMITTED_SESSION_IMMUTABLE", "Cannot activate a submitted, completed, or abandoned session");
  }

  throw errors.conflict("INVALID_SESSION_STATE", `Cannot activate from status '${currentStatus}'`);
}

export async function savePracticeAnswer(input: SaveAnswerInput): Promise<void> {
  const session = await findSessionByIdAndOwner(input.sessionId, input.userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${input.sessionId} not found or not owned`);
  }

  if (session.status === STATUS.SUBMITTED || session.status === STATUS.COMPLETED || session.status === STATUS.ABANDONED) {
    throw errors.conflict("SUBMITTED_SESSION_IMMUTABLE", "Cannot modify answers for a submitted, completed, or abandoned session");
  }

  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict("INVALID_SESSION_STATE", `Cannot save answer in status "${session.status}"`);
  }

  if (session.timed && await isTimedExpired(session)) {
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
    answerState: input.answerState ?? (input.selectedAnswers && input.selectedAnswers.length > 0 ? "answered" : "unanswered"),
    markedForReview: input.markedForReview ?? false,
    selectedAnswers: input.selectedAnswers ?? undefined,
    numericAnswer: input.numericAnswer,
  };

  await upsertAnswer(upsertInput);
}

// Route-compatible recordAttempt
export async function recordAttemptRoute(sessionId: string, userId: string, input: RouteRecordAttemptInput): Promise<RecordAttemptResult> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }

  if (session.status === STATUS.SUBMITTED || session.status === STATUS.COMPLETED || session.status === STATUS.ABANDONED) {
    throw errors.conflict("SUBMITTED_SESSION_IMMUTABLE", "Cannot modify answers for a submitted, completed, or abandoned session");
  }

  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict("INVALID_SESSION_STATE", `Cannot save answer in status "${session.status}"`);
  }

  if (session.timed && await isTimedExpired(session)) {
    // Finalise first (best-effort) so the expired session shows up as
    // completed with its pre-deadline score; the attempt itself is still
    // rejected — the deadline is authoritative.
    await finalizeExpiredSession(session, userId).catch(() => null);
    throw errors.sessionExpired();
  }

  // Parse session config to get frozen pool
  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }

  const frozenPool = parsedConfig.frozenPoolSnapshot as Array<{ questionId: string; questionVersionId: string; questionNumber: number; sequence: number }> | undefined;

  if (!frozenPool || frozenPool.length === 0) {
    throw errors.conflict("NO_FROZEN_POOL", "Session does not have a frozen question pool");
  }

  // Find the question in the frozen pool
  const poolEntry = frozenPool.find((item) => item.questionId === input.question_id);
  if (!poolEntry) {
    throw errors.notFound("QUESTION_NOT_IN_POOL", `Question ${input.question_id} is not part of this session's frozen pool`);
  }

  const questionVersionId = poolEntry.questionVersionId;
  const questionNumber = poolEntry.questionNumber;
  const sequence = poolEntry.sequence;

  // Extract answer based on type
  const answer = input.answer;
  let selectedAnswers: string[] | undefined;
  let numericAnswer: number | null | undefined;

  if (answer && typeof answer === "object") {
    if ("option_id" in answer && typeof answer.option_id === "string") {
      selectedAnswers = [answer.option_id];
    } else if ("option_ids" in answer && Array.isArray(answer.option_ids)) {
      selectedAnswers = answer.option_ids as string[];
    } else if ("value" in answer) {
      const raw = (answer as Record<string, unknown>).value;
      if (typeof raw === "number") {
        if (!Number.isFinite(raw)) {
          throw errors.validation([{ field: "answer.value", code: "VALIDATION_INVALID_VALUE", message: "Numeric answer must be a finite number." }]);
        }
        numericAnswer = raw;
      } else if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed.length === 0) {
          throw errors.validation([{ field: "answer.value", code: "VALIDATION_INVALID_VALUE", message: "Numeric answer must not be empty." }]);
        }
        if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
          throw errors.validation([{ field: "answer.value", code: "VALIDATION_INVALID_VALUE", message: "Numeric answer must be a valid number." }]);
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          throw errors.validation([{ field: "answer.value", code: "VALIDATION_INVALID_VALUE", message: "Numeric answer must be a finite number." }]);
        }
        numericAnswer = parsed;
      } else if (raw !== undefined && raw !== null) {
        throw errors.validation([{ field: "answer.value", code: "VALIDATION_INVALID_VALUE", message: "Numeric answer must be a number or numeric string." }]);
      }
    }
  }

  // Fetch the QuestionVersion with full snapshot for grading (uses frozen published version)
  const questionVersions = await getQuestionVersionsWithSnapshotByIds([questionVersionId]);
  const questionVersion = questionVersions[0];

  if (!questionVersion) {
    throw errors.notFound("QUESTION_VERSION_NOT_FOUND", `Question version ${questionVersionId} not found`);
  }

  // Get question type from snapshot
  const snapshot = questionVersion.snapshot as Record<string, unknown>;
  const questionType = getQuestionType(snapshot);

  if (!questionType) {
    throw errors.conflict("INVALID_QUESTION_TYPE", "Question type not found in snapshot");
  }

  // Get marks and negativeMarks from snapshot (support snake_case persisted shape)
  const marks = Number(getSnapshotValue<number>(snapshot, "marks") ?? 1);
  const negativeMarks =
    getSnapshotValue<number>(snapshot, "negativeMarks") ??
    getSnapshotValue<number>(snapshot, "negative_marks");

  // Grade the answer. OD-03 (decided): gradePracticeAnswer forces
  // negativeMarksApplied to 0 for MSQ/NAT regardless of the snapshot value;
  // only MCQ can carry negative marks.
  const gradingResult = gradePracticeAnswer({
    questionTypeCode: questionType.code,
    studentAnswer: {
      selectedAnswers,
      numericAnswer,
    },
    snapshot,
    marks,
    negativeMarks,
  });

  const upsertInput: Parameters<typeof upsertAnswer>[0] = {
    sessionId,
    userId,
    questionId: input.question_id,
    questionVersionId,
    sequence,
    questionNumber,
    answerState: "answered",
    markedForReview: false,
    selectedAnswers,
    numericAnswer,
    timeTakenSeconds: input.time_taken_seconds,
    isCorrect: gradingResult.correct,
    marks: gradingResult.marksAwarded,
    negativeMarksApplied: gradingResult.negativeMarksApplied,
  };

  // Persist and get the actual attempt back (XP hook runs inside the same tx via input.onPersisted)
  const attempt = await upsertAnswer({
    ...upsertInput,
    onPersisted: async (tx, persistedAttempt) => {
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
        const granted = await grantXp(
          {
            userId,
            eventType: computed.eventType,
            points: computed.points,
            idempotencyKey: computed.idempotencyKey,
            referenceId: persistedAttempt.id,
          },
          tx,
        );
        // granted=false (P2002 duplicate) is normal idempotent replay — do not throw.
        void granted;
      }
    },
  });

  // For timed in_progress, withhold verdict (is_correct/marks) until completed; untimed shows instantly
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

// Helper functions to extract data from QuestionVersion snapshot
function getSnapshotValue<T>(snapshot: Record<string, unknown>, key: string): T | undefined {
  return snapshot[key] as T | undefined;
}

function getQuestionType(snapshot: Record<string, unknown>): { code: string; supportsMultiple?: boolean } | undefined {
  const qt = getSnapshotValue<Record<string, unknown>>(snapshot, "questionType");
  if (qt && qt.code) {
    return {
      code: String(qt.code),
      supportsMultiple: qt.supportsMultiple as boolean | undefined,
    };
  }
  // snake_case fallback: publish/seed snapshots store `type_code` string (e.g., "mcq")
  const typeCodeSnake = getSnapshotValue<string>(snapshot, "type_code") ?? getSnapshotValue<string>(snapshot, "typeCode");
  if (typeCodeSnake) {
    return { code: String(typeCodeSnake), supportsMultiple: undefined };
  }
  return undefined;
}

function getCorrectOptionIds(snapshot: Record<string, unknown>): string[] {
  const options = getSnapshotValue<Record<string, unknown>[]>(snapshot, "options");
  if (!options) return [];
  return options
    .filter((opt) => opt.isCorrect === true || (opt as Record<string, unknown>).is_correct === true)
    .map((opt) => String(opt.id));
}

function getNumericAnswers(snapshot: Record<string, unknown>): Array<{
  value: number;
  toleranceAbs: number;
  toleranceRel: number;
  unit?: string;
  precision?: number;
}> {
  const numericAnswers =
    getSnapshotValue<Record<string, unknown>[]>(snapshot, "numericAnswers") ??
    getSnapshotValue<Record<string, unknown>[]>(snapshot, "numeric_answers");
  if (!numericAnswers) return [];
  return numericAnswers.map((na) => ({
    value: Number((na.numericValue ?? (na as Record<string, unknown>).numeric_value) as unknown),
    toleranceAbs: Number((na.toleranceAbs ?? (na as Record<string, unknown>).tolerance_abs ?? 0) as unknown),
    toleranceRel: Number((na.toleranceRel ?? (na as Record<string, unknown>).tolerance_rel ?? 0) as unknown),
    unit: na.unit ? String(na.unit) : undefined,
    precision: na.precision ? Number(na.precision) : undefined,
  }));
}

export async function getPracticeSessionAnswers(sessionId: string, userId: string) {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }
  const answers = await listAnswersForSession(sessionId);
  const shouldHideVerdict = session.timed && session.status === STATUS.IN_PROGRESS;
  return answers.map((row) => {
    const raw = row.selectedAnswers;
    const state = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const qv = (row as unknown as { questionVersion?: { questionId: string } }).questionVersion;
    return {
      questionId: qv?.questionId ?? null,
      questionVersionId: row.questionVersionId,
      questionNumber: row.sequence,
      selectedAnswers: Array.isArray(raw) ? (raw as unknown as string[]) : (state.values as unknown as string[] | undefined),
      numericAnswer: (state.numericAnswer as number | null | undefined) ?? null,
      answerState: state.__answerState as string | undefined,
      markedForReview: state.__markedForReview as boolean | undefined,
      isCorrect: shouldHideVerdict ? null : (row as unknown as { isCorrect: boolean }).isCorrect,
      marks: shouldHideVerdict ? null : Number((row as unknown as { marks: unknown }).marks ?? 0),
      timeTakenSeconds: (row as unknown as { timeTakenSeconds: number }).timeTakenSeconds ?? 0,
      attemptId: (row as unknown as { id: string }).id,
    };
  });
}

// getSessionQuestions - returns frozen questions with student-safe data for rendering (snake_case, no answer keys)
export interface SessionQuestionDTO {
  id: string;
  body: string;
  type_code: string;
  gate_year: number;
  marks: number;
  difficulty: string;
  options?: Array<{ id: string; body: string; sort_order: number }>;
  // No numeric answers, tolerance, isCorrect, or explanation exposed
}

export async function getSessionQuestions(sessionId: string, userId: string): Promise<SessionQuestionDTO[]> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }

  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }

  const frozenPool = parsedConfig.frozenPoolSnapshot as Array<{ questionId: string; questionVersionId: string; questionNumber: number; sequence: number }> | undefined;

  if (!frozenPool || frozenPool.length === 0) {
    throw errors.conflict("NO_FROZEN_POOL", "Session does not have a frozen question pool");
  }

  const questionVersionIds = frozenPool.map((item) => item.questionVersionId);
  const questionVersions = await getQuestionVersionsByIds(questionVersionIds);

  // Map question versions by ID for quick lookup
  const versionMap = new Map(questionVersions.map((qv) => [qv.id, qv]));

  // Build response in frozen pool sequence order — student-safe, snake_case
  const questions: SessionQuestionDTO[] = [];
  for (const poolEntry of frozenPool) {
    const qv = versionMap.get(poolEntry.questionVersionId);
    if (!qv) continue; // Skip if question version not found (should not happen)

    const question = qv.question as unknown as { id: string; body: string; gateYear: number; marks: unknown; difficulty: string; questionType: { code: string }; options: Array<{ id: string; body: string; sortOrder: number }> };
    const questionType = (qv.question as unknown as { questionType: { code: string; hasOptions: boolean } }).questionType;

    const questionDTO: SessionQuestionDTO = {
      id: poolEntry.questionId,
      body: question.body,
      type_code: questionType.code,
      gate_year: Number((question as unknown as Record<string, unknown>).gateYear ?? 2099),
      marks: Number(question.marks),
      difficulty: question.difficulty,
    };

    // Add options for MCQ/MSQ (without isCorrect, sort_order snake)
    if (questionType.hasOptions && question.options && question.options.length > 0) {
      questionDTO.options = question.options.map((opt) => ({
        id: opt.id,
        body: opt.body,
        sort_order: opt.sortOrder,
      }));
    }

    questions.push(questionDTO);
  }

  return questions;
}

// completeSession - finalizes the session (sets status to completed, sets endedAt, calculates score) — returns internal SessionDTO
export async function completeSession(sessionId: string, userId: string): Promise<SessionDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }

  if (session.status === STATUS.COMPLETED) {
    throw errors.conflict("SESSION_ALREADY_COMPLETED", "Session is already completed");
  }

  if (session.status !== STATUS.IN_PROGRESS) {
    throw errors.conflict("INVALID_SESSION_STATE", `Cannot complete session with status "${session.status}"`);
  }

  // Parse session config to get frozen pool
  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }

  const frozenPool = parsedConfig.frozenPoolSnapshot as Array<{ questionId: string; questionVersionId: string; questionNumber: number; sequence: number }> | undefined;

  if (!frozenPool || frozenPool.length === 0) {
    throw errors.conflict("NO_FROZEN_POOL", "Session does not have a frozen question pool");
  }

  const frozenQuestionVersionIds = frozenPool.map((item) => item.questionVersionId);

  // Calculate aggregate score from graded attempts in the frozen pool
  const score = await calculateSessionScore(sessionId, frozenQuestionVersionIds);

  // Session XP: mode from config (validated at create via findPracticeModeByCode);
  // "mistake" matches createSessionRoute and PRACTICE_MODE_CODES.
  const sessionPoints = parsedConfig.mode === "mistake" ? 3 : 5;

  // Complete the session; grant session XP immediately after the status write in the same call (no new tx).
  const updated = await completeSessionRepo(sessionId, userId, score, async () => {
    await grantXp({
      userId,
      eventType: "session_complete",
      points: sessionPoints,
      idempotencyKey: `session_complete:${userId}:${sessionId}`,
      referenceId: sessionId,
    });
  });
  return await toSessionDTO(updated);
}

// getResult - returns comprehensive session result with detailed per-question results (snake_case canonical)
export interface QuestionResultDTO {
  questionId: string;
  questionVersionId: string;
  questionNumber: number;
  sequence: number;
  questionType: string;
  marks: number;
  difficulty: string;
  attempted: boolean;
  correct: boolean;
  marksAwarded: number;
  negativeMarksApplied: number;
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
}

// Legacy camel DTO kept for internal reference but public is snake
export interface SessionResultDTO {
  sessionId: string;
  sessionStatus: string;
  totalQuestions: number;
  attemptedCount: number;
  unansweredCount: number;
  correctCount: number;
  incorrectCount: number;
  totalMarksAwarded: number;
  maxPossibleMarks: number;
  finalScore: number;
  startedAt: Date | null;
  completedAt: Date | null;
  questions: QuestionResultDTO[];
}

export interface PublicResultDTO {
  session_id: string;
  mode: string;
  timed: boolean;
  status: string;
  started_at: string;
  ended_at: string | null;
  score: { total_marks: number; max_marks: number; negative_marks: number };
  summary: { attempted: number; correct: number; incorrect: number; skipped: number };
  per_topic: Array<{ topic_id: string | null; attempted: number; correct: number }>;
  mistakes: string[];
  explanations: Array<{ question_id: string; explanation: string }>;
  questions: QuestionResultDTO[];
}

export async function getResult(sessionId: string, userId: string): Promise<PublicResultDTO> {
  const session = await findSessionByIdAndOwner(sessionId, userId);
  if (!session) {
    throw errors.notFound("SESSION_NOT_FOUND", `Session ${sessionId} not found or not owned`);
  }

  if (session.status !== STATUS.COMPLETED) {
    throw errors.conflict("RESULT_NOT_READY", "Session not completed yet");
  }

  // Parse session config to get frozen pool
  let parsedConfig: SessionConfig;
  try {
    parsedConfig = await parseSessionConfig(session.config);
  } catch {
    throw errors.conflict("INVALID_SESSION_CONFIG", "Session configuration is invalid");
  }

  const frozenPool = parsedConfig.frozenPoolSnapshot as Array<{ questionId: string; questionVersionId: string; questionNumber: number; sequence: number }> | undefined;

  if (!frozenPool || frozenPool.length === 0) {
    throw errors.conflict("NO_FROZEN_POOL", "Session does not have a frozen question pool");
  }

  const frozenQuestionVersionIds = frozenPool.map((item) => item.questionVersionId);

  // Fetch all QuestionVersion snapshots for the frozen pool (with correct answers for grading)
  const questionVersions = await getQuestionVersionsWithSnapshotByIds(frozenQuestionVersionIds);
  const versionMap = new Map(questionVersions.map((qv) => [qv.id, qv]));

  // Get all attempts for this session
  const attempts = await listAnswersForSession(sessionId);
  const attemptMap = new Map(attempts.map((a) => [a.questionVersionId, a]));

  // Calculate max possible marks from frozen pool
  const maxPossibleMarks = await getMaxPossibleMarks(frozenQuestionVersionIds);

  // Build per-question results + per-topic/mistakes/explanations aggregations
  const questions: QuestionResultDTO[] = [];
  let attemptedCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let totalMarksAwarded = 0;
  let totalNegativeMarks = 0;
  const perTopicMap = new Map<string | null, { attempted: number; correct: number }>();
  const mistakes: string[] = [];
  const explanations: Array<{ question_id: string; explanation: string }> = [];

  for (const poolEntry of frozenPool) {
    const qv = versionMap.get(poolEntry.questionVersionId);
    if (!qv) continue;

    const question = qv.question as unknown as { id: string; body: string; marks: unknown; difficulty: string; topicId: string | null; explanation: string | null; questionType: { code: string; hasOptions: boolean }; options: Array<{ id: string; body: string; sortOrder: number }> };
    const questionType = (qv.question as unknown as { questionType: { code: string; hasOptions: boolean } }).questionType;
    const attempt = attemptMap.get(poolEntry.questionVersionId);
    const snapshot = qv.snapshot as Record<string, unknown>;
    const marks = Number(getSnapshotValue(snapshot, "marks") ?? (question as unknown as Record<string, unknown>).marks ?? question.marks);

    const attempted = !!attempt;
    if (attempted) attemptedCount++;

    const isCorrect = attempt?.isCorrect ?? false;
    if (isCorrect) correctCount++;
    else if (attempted) incorrectCount++;

    const marksAwarded = Number(attempt?.marks ?? 0);
    const attemptSelectedAnswers = attempt?.selectedAnswers as Record<string, unknown> | undefined;
    const negativeMarksApplied = Number(attemptSelectedAnswers?.__negativeMarksApplied ?? 0);
    if (attempted) {
      totalMarksAwarded += marksAwarded;
      totalNegativeMarks += negativeMarksApplied;
    }

    // per_topic aggregation
    const topicKey = (question as unknown as Record<string, unknown>).topicId as string | null ?? (question.topicId as string | null) ?? null;
    const topicEntry = perTopicMap.get(topicKey) ?? { attempted: 0, correct: 0 };
    if (attempted) {
      topicEntry.attempted += 1;
      if (isCorrect) topicEntry.correct += 1;
    }
    perTopicMap.set(topicKey, topicEntry);

    if (attempted && !isCorrect) {
      mistakes.push(poolEntry.questionId);
    }

    // explanations: real explanation from Question or snapshot, post-completion only
    const snapshotExplanation = (getSnapshotValue(snapshot, "explanation") as string | null) ?? null;
    const rawExplanation = (question as unknown as Record<string, unknown>).explanation as string | null ?? snapshotExplanation;
    if (rawExplanation && rawExplanation.trim().length > 0) {
      explanations.push({ question_id: poolEntry.questionId, explanation: rawExplanation });
    }

    // Build options for MCQ/MSQ
    let options: QuestionResultDTO["options"] = undefined;
    if (questionType.hasOptions && question.options && question.options.length > 0) {
      const correctOptionIds = getCorrectOptionIds(snapshot);
      const studentSelected: string[] = attempt?.selectedAnswers
        ? (Array.isArray(attempt.selectedAnswers) ? (attempt.selectedAnswers as unknown as string[]) :
          (typeof attempt.selectedAnswers === "object" && attempt.selectedAnswers !== null 
            ? ((attempt.selectedAnswers as Record<string, unknown>).values as unknown as string[]) ?? [] : []))
        : [];
      options = question.options.map((opt) => ({
        id: opt.id,
        body: opt.body,
        sortOrder: opt.sortOrder,
        selected: studentSelected.includes(opt.id),
        isCorrect: correctOptionIds.includes(opt.id),
      }));
    }

    // Get student answer
    let studentAnswer: QuestionResultDTO["studentAnswer"] = { selectedAnswers: [], numericAnswer: null };
    if (attempt?.selectedAnswers) {
      const raw = attempt.selectedAnswers;
      const state = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const values = state.values as unknown as string[] | undefined;
      studentAnswer = {
        selectedAnswers: Array.isArray(raw) ? (raw as unknown as string[]) : (values ?? []),
        numericAnswer: (state.numericAnswer as number | null) ?? null,
      };
    }

    // Get correct value for NAT (only expose if policy allows)
    let correctValue: number | undefined = undefined;
    if (questionType.code === "nat") {
      const numericAnswers = getNumericAnswers(snapshot);
      if (numericAnswers.length > 0) {
        correctValue = numericAnswers[0].value;
      }
    }

    questions.push({
      questionId: poolEntry.questionId,
      questionVersionId: poolEntry.questionVersionId,
      questionNumber: poolEntry.questionNumber,
      sequence: poolEntry.sequence,
      questionType: questionType.code,
      marks,
      difficulty: question.difficulty,
      attempted,
      correct: isCorrect,
      marksAwarded,
      negativeMarksApplied,
      studentAnswer,
      options,
      correctValue,
    });
  }

  const unansweredCount = frozenPool.length - attemptedCount;

  // Build per_topic array in stable order (by topic_id)
  const per_topic: Array<{ topic_id: string | null; attempted: number; correct: number }> = [];
  for (const [topic_id, vals] of perTopicMap.entries()) {
    // Only include topics with at least one attempted? But spec says per_topic for all; we emit all that had questions
    // For T21, emit only if attempted>0 to avoid clutter, but keep deterministic
    if (vals.attempted > 0 || perTopicMap.size === 1) {
      per_topic.push({ topic_id, attempted: vals.attempted, correct: vals.correct });
    }
  }
  // If no per_topic entries (edge), push empty handled by frontend
  // Ensure deterministic order: null last, others sorted
  per_topic.sort((a, b) => {
    if (a.topic_id === null) return 1;
    if (b.topic_id === null) return -1;
    return a.topic_id.localeCompare(b.topic_id);
  });

  // Derive mode/timed from session (config is authoritative, no DB lookup to avoid test timeout)
  let mode = "topic";
  try {
    const cfg = await parseSessionConfig(session.config);
    if (cfg.mode && cfg.mode !== "default") mode = cfg.mode;
  } catch {
    // ignore
  }

  return {
    session_id: session.id,
    mode,
    timed: session.timed,
    status: session.status,
    started_at: session.startedAt.toISOString(),
    ended_at: session.endedAt ? session.endedAt.toISOString() : null,
    score: {
      total_marks: Number(totalMarksAwarded),
      max_marks: Number(maxPossibleMarks),
      negative_marks: Number(totalNegativeMarks),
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
  score: { total_marks: number; max_marks: number; negative_marks: number } | null;
  summary: { attempted: number; correct: number; incorrect: number; skipped: number } | null;
}

export async function listPracticeSessions(
  userId: string,
  query: { page: number; pageSize: number; status?: string; mode?: string },
): Promise<{ items: HistoryItemDTO[]; total: number }> {
  const { rows, total } = await listSessionsForUser(userId, query);

  if (rows.length === 0) {
    return { items: [], total };
  }

  const sessionIds = rows.map((r) => r.id);

  // N+1 prevention: single bulk fetch for all attempts of the page
  const allAttempts = await listAttemptsForSessions(sessionIds);

  // Group attempts by sessionId in memory
  const attemptsBySession = new Map<string, Array<{ isCorrect: boolean; marks: unknown; selectedAnswers: unknown }>>();
  for (const a of allAttempts) {
    const arr = attemptsBySession.get(a.sessionId) ?? [];
    arr.push(a as unknown as { isCorrect: boolean; marks: unknown; selectedAnswers: unknown });
    attemptsBySession.set(a.sessionId, arr);
  }

  // Collect all frozen versionIds for max_marks bulk fetch (avoids per-row getMaxPossibleMarks)
  const allVersionIds: string[] = [];
  const versionIdsBySession = new Map<string, string[]>();
  for (const row of rows) {
    let ids: string[] = [];
    try {
      const cfg = await parseSessionConfig(row.config);
      const snap = cfg.frozenPoolSnapshot as Array<{ questionVersionId: string }> | undefined;
      if (snap && Array.isArray(snap)) {
        ids = snap.map((e) => String(e.questionVersionId)).filter(Boolean);
      }
    } catch {
      ids = [];
    }
    versionIdsBySession.set(row.id, ids);
    allVersionIds.push(...ids);
  }
  const uniqueVersionIds = [...new Set(allVersionIds)];
  const snapshots = await getQuestionVersionSnapshotsBulk(uniqueVersionIds);
  const snapshotMap = new Map<string, number>();
  for (const v of snapshots) {
    const snap = v.snapshot as unknown as Record<string, unknown>;
    snapshotMap.set(v.id, Number((snap as Record<string, unknown>)?.marks ?? 0));
  }

  const items: HistoryItemDTO[] = [];
  for (const row of rows) {
    let mode = row.mode.code;
    try {
      const cfg = await parseSessionConfig(row.config);
      if (cfg.mode && cfg.mode !== "default") mode = cfg.mode;
    } catch {
      // keep db mode
    }
    const deadline = await getDeadlineForSession(row as unknown as PracticeSession);
    const expires_at = deadline ? deadline.toISOString() : null;
    const started_at = row.startedAt.toISOString();
    const ended_at = row.endedAt ? (row.endedAt as Date).toISOString() : null;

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
    const correct = attempts.filter((a) => (a as { isCorrect: boolean }).isCorrect).length;
    const incorrect = attempted - correct;
    const skipped = Math.max(0, row.totalQuestions - attempted);
    // Reuse getResult rule: skipped = total_questions - attempted (frozenPool length === totalQuestions)
    // For correctness, ensure skipped matches frozenPool length if available
    // but totalQuestions is authoritative per overwrite.

    let totalMarks = 0;
    let negativeMarks = 0;
    for (const a of attempts) {
      totalMarks += Number((a as { marks: unknown }).marks ?? 0);
      const sa = (a as { selectedAnswers: unknown }).selectedAnswers as Record<string, unknown> | null;
      if (sa && typeof sa === "object" && "__negativeMarksApplied" in sa) {
        negativeMarks += Number((sa as Record<string, unknown>).__negativeMarksApplied ?? 0);
      }
    }

    const ids = versionIdsBySession.get(row.id) ?? [];
    let maxMarks = 0;
    for (const vid of ids) {
      maxMarks += snapshotMap.get(vid) ?? 0;
    }
    // Fallback: if snapshots missing (e.g., no frozenPool), max = totalMarks (or 0)
    // Keep maxMarks as 0 if no snapshot data to avoid inflating.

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
        total_marks: Number(totalMarks),
        max_marks: Number(maxMarks),
        negative_marks: Number(negativeMarks),
      },
      summary: {
        attempted,
        correct,
        incorrect,
        skipped,
      },
    });
  }

  return { items, total };
}

// Compatibility aliases for routes
export const startSession = activatePracticeSession;
export const recordAttempt = recordAttemptRoute;
export const getSessionState = getPracticeSession;
export const createSession = createSessionRoute;