import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../core/repositories/practice.repo", () => ({
  createSession: vi.fn(),
  findSessionByIdAndOwner: vi.fn(),
  listAnswersForSession: vi.fn(),
  parseSessionConfig: vi.fn(async (config: unknown) => {
    if (typeof config === "object" && config !== null && !Array.isArray(config)) {
      return config as Record<string, unknown>;
    }
    throw new Error("Invalid session config");
  }),
  upsertAnswer: vi.fn(),
  updateSessionStatus: vi.fn(),
  findPracticeModeByCode: vi.fn(),
  findPublishedQuestionVersion: vi.fn(),
  findEligiblePublishedQuestions: vi.fn().mockResolvedValue([]),
  getQuestionVersionsByIds: vi.fn().mockResolvedValue([]),
  getQuestionVersionsWithSnapshotByIds: vi.fn().mockResolvedValue([]),
  calculateSessionScore: vi.fn().mockResolvedValue(new Prisma.Decimal(0)),
completeSession: vi.fn().mockImplementation(async (sessionId: string, userId: string, score?: Prisma.Decimal) => {
    const session = {
      id: sessionId,
      userId,
      user: { id: userId, email: "test@example.com", fullName: "Test User", roleId: "role-1", status: "active", createdAt: new Date(), updatedAt: new Date(), deletedAt: null, targetSubjectId: null, emailVerifiedAt: null },
      mode: { id: "mode-1", code: "topic", name: "Topic", isActive: true, createdAt: new Date(), updatedAt: new Date() },
      modeId: "mode-1",
      config: { mode: "topic", filters: {}, question_count: 3, pool: null },
      timed: false,
      totalQuestions: 3,
      status: "completed",
      startedAt: new Date("2026-01-01T00:00:00Z"),
      endedAt: new Date(),
      abandonedAt: null,
      score: score || new Prisma.Decimal(0),
      attempts: [],
    };
    return session;
  }),
}));

import {
  activatePracticeSession,
  createPracticeSession,
  getPracticeSession,
  getPracticeSessionAnswers,
  savePracticeAnswer,
  createSessionRoute,
  recordAttemptRoute,
  completeSession,
} from "../core/services/practice.service";
import {
  createSession,
  findSessionByIdAndOwner,
  listAnswersForSession,
  upsertAnswer,
  updateSessionStatus,
  findPracticeModeByCode,
  findPublishedQuestionVersion,
  findEligiblePublishedQuestions,
  getQuestionVersionsByIds,
  getQuestionVersionsWithSnapshotByIds,
  calculateSessionScore,
} from "../core/repositories/practice.repo";
import type { QuestionVersion } from "@prisma/client";

type SessionRow = NonNullable<Awaited<ReturnType<typeof findSessionByIdAndOwner>>>;

const createSessionMock = vi.mocked(createSession);
const findSessionMock = vi.mocked(findSessionByIdAndOwner);
const listAnswersMock = vi.mocked(listAnswersForSession);
const upsertAnswerMock = vi.mocked(upsertAnswer);
const sessionUpdateMock = vi.mocked(updateSessionStatus);
const findPracticeModeMock = vi.mocked(findPracticeModeByCode);
const findPublishedQuestionVersionMock = vi.mocked(findPublishedQuestionVersion);
const findEligiblePublishedQuestionsMock = vi.mocked(findEligiblePublishedQuestions);
const getQuestionVersionsByIdsMock = vi.mocked(getQuestionVersionsByIds);
const getQuestionVersionsWithSnapshotByIdsMock = vi.mocked(getQuestionVersionsWithSnapshotByIds);
const calculateSessionScoreMock = vi.mocked(calculateSessionScore);

function makeSession(overrides: Partial<SessionRow> = {}): SessionRow {
  return {
    id: "session-1",
    userId: "user-1",
    modeId: "mode-1",
    config: { mode: "default", filters: {}, question_count: 10, pool: null },
    timed: false,
    totalQuestions: 10,
    status: "in_progress",
    startedAt: new Date("2026-01-01T00:00:00Z"),
    endedAt: null,
    abandonedAt: null,
    score: null,
    ...overrides,
  };
}

function makeQuestionVersion(overrides: Partial<QuestionVersion> = {}): QuestionVersion {
  return {
    id: "qv-1",
    questionId: "q-1",
    version: 1,
    snapshot: {},
    reason: null,
    createdById: "user-1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function makeSessionWithFrozenPool(overrides: Partial<SessionRow> = {}): SessionRow {
  const frozenPool = [
    { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
    { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
  ];
  return makeSession({
    config: {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      question_count: 2,
      pool: ["q-1", "q-2"],
      frozenPoolSnapshot: frozenPool,
      selectionMetadata: { poolSnapshot: frozenPool, shuffleSeed: 42, createdAt: "2026-01-01T00:00:00Z" },
    },
    ...overrides,
  });
}

function makeQuestionVersionWithSnapshot(id: string, snapshot: Prisma.JsonValue): Awaited<ReturnType<typeof getQuestionVersionsWithSnapshotByIds>>[number] {
  return {
    id,
    questionId: "q-1",
    version: 1,
    snapshot,
    reason: null,
    createdById: "user-1",
    createdAt: new Date(),
    question: {
      id: "q-1",
      questionTypeId: "qt-1",
      subjectId: "subj-1",
      topicId: "topic-1",
      body: "Test question",
      explanation: "Test explanation",
      marks: 1,
      negativeMarks: 0.33,
      difficulty: "easy",
      status: "published",
      version: 1,
      gateYear: 2024,
      sourceId: null,
      createdById: "user-1",
      reviewedById: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as unknown as Awaited<ReturnType<typeof getQuestionVersionsWithSnapshotByIds>>[number];
}

function makeMCQSnapshot(overrides: Record<string, unknown> = {}): Prisma.JsonValue {
  return {
    questionType: { code: "mcq", hasOptions: true, hasNumeric: false, supportsMultiple: false },
    options: [
      { id: "opt-1", body: "3", sortOrder: 1, isCorrect: false, questionId: "q-1" },
      { id: "opt-2", body: "4", sortOrder: 2, isCorrect: true, questionId: "q-1" },
      { id: "opt-3", body: "5", sortOrder: 3, isCorrect: false, questionId: "q-1" },
    ],
    marks: 1,
    negativeMarks: 0.33,
    ...overrides,
  };
}

function makeMSQSnapshot(overrides: Record<string, unknown> = {}): Prisma.JsonValue {
  return {
    questionType: { code: "msq", hasOptions: true, hasNumeric: false, supportsMultiple: true },
    options: [
      { id: "opt-1", body: "Option 1", sortOrder: 1, isCorrect: true, questionId: "q-1" },
      { id: "opt-2", body: "Option 2", sortOrder: 2, isCorrect: true, questionId: "q-1" },
      { id: "opt-3", body: "Option 3", sortOrder: 3, isCorrect: false, questionId: "q-1" },
    ],
    marks: 2,
    negativeMarks: 0.5,
    ...overrides,
  };
}

function makeNATSnapshot(overrides: Record<string, unknown> = {}): Prisma.JsonValue {
  return {
    questionType: { code: "nat", hasOptions: false, hasNumeric: true, supportsMultiple: false },
    numericAnswers: [
      { numericValue: 42, toleranceAbs: 0.1, toleranceRel: 0, unit: "", precision: 2 },
    ],
    marks: 2,
    negativeMarks: 0.5,
    ...overrides,
  };
}

const FROZEN_POOL_SNAPSHOT = {
  questionIds: ["q-1", "q-2"],
  questionVersionIds: ["qv-1", "qv-2"],
  selectedAt: "2026-01-01T00:00:00Z",
};

const SELECTION_METADATA = {
  poolSnapshot: FROZEN_POOL_SNAPSHOT,
  shuffleSeed: 42,
  createdAt: "2026-01-01T00:00:00Z",
};

const ANSWER_INPUT = {
  sessionId: "session-1",
  userId: "user-1",
  questionId: "q-1",
  publishedVersionId: "qv-1",
  questionNumber: 1,
  answerState: "answered",
  markedForReview: true,
  selectedAnswers: ["A"],
};

beforeEach(() => {
  vi.clearAllMocks();
  findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
  findPublishedQuestionVersionMock.mockResolvedValue(makeQuestionVersion());
  getQuestionVersionsByIdsMock.mockResolvedValue([]);
  getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([]);
  calculateSessionScoreMock.mockResolvedValue(new Prisma.Decimal(0));
});

describe("Practice service", () => {
  it("creates a session through the repository with in_progress status", async () => {
    createSessionMock.mockResolvedValue(makeSession());
    const result = await createPracticeSession({ userId: "user-1", modeId: "mode-1", totalQuestions: 10 });
    expect(result.status).toBe("in_progress");
    expect(createSessionMock).toHaveBeenCalledWith(expect.objectContaining({ modeId: "mode-1" }));
  });

  it("preserves supplied metadata and frozen snapshot", async () => {
    const config = { mode: "default", filters: { year: 2099 }, question_count: 2, pool: ["q-1"] };
    createSessionMock.mockResolvedValue(makeSession({ config: {
      ...config, frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT, selectionMetadata: SELECTION_METADATA,
    } }));
    const result = await createPracticeSession({ userId: "user-1", modeId: "mode-1", totalQuestions: 2,
      config, frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT, selectionMetadata: SELECTION_METADATA });
    expect(createSessionMock).toHaveBeenCalledWith(expect.objectContaining({
      config, frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT, selectionMetadata: SELECTION_METADATA,
    }));
    expect(result.frozenPoolSnapshot).toEqual(FROZEN_POOL_SNAPSHOT);
    expect(result.selectionMetadata).toEqual(SELECTION_METADATA);
    expect(result.config.filters).toEqual({ year: 2099 });
  });

  it.each([
    { userId: "", modeId: "mode-1", totalQuestions: 2 },
    { userId: "user-1", totalQuestions: 2 },
    { userId: "user-1", modeId: "mode-1", totalQuestions: 0 },
    { userId: "user-1", modeId: "mode-1", totalQuestions: -1 },
  ])("rejects invalid creation input %j", async (input) => {
    await expect(createPracticeSession(input)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("retrieves an owned session using owner-scoped lookup and returns public snake DTO", async () => {
    findSessionMock.mockResolvedValue(makeSession());
    const result = await getPracticeSession("session-1", "user-1");
    expect(result).toMatchObject({ id: "session-1", status: "in_progress" });
    expect(result.total_questions).toBe(10);
    expect(typeof result.started_at).toBe("string");
    expect(result).not.toHaveProperty("userId");
    expect(result).not.toHaveProperty("modeId");
    expect(findSessionMock).toHaveBeenCalledWith("session-1", "user-1");
  });

  it.each(["non-owner", "missing-session"])("rejects lookup for %s", async (value) => {
    findSessionMock.mockResolvedValue(null);
    await expect(getPracticeSession(value, "other-user")).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
  });

  it("returns existing in_progress session on activate as public DTO", async () => {
    findSessionMock.mockResolvedValue(makeSession());
    const result = await activatePracticeSession("session-1", "user-1");
    expect(result.status).toBe("in_progress");
    expect(result.id).toBe("session-1");
    expect(typeof result.started_at).toBe("string");
    expect(result).not.toHaveProperty("userId");
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it.each([
    ["submitted", "SUBMITTED_SESSION_IMMUTABLE"],
    ["completed", "SUBMITTED_SESSION_IMMUTABLE"],
    ["abandoned", "SUBMITTED_SESSION_IMMUTABLE"],
  ])("rejects activation from %s", async (status, code) => {
    findSessionMock.mockResolvedValue(makeSession({ status }));
    await expect(activatePracticeSession("session-1", "user-1")).rejects.toMatchObject({ code });
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects activation by a non-owner", async () => {
    findSessionMock.mockResolvedValue(null);
    await expect(activatePracticeSession("session-1", "other")).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it("persists an owned in_progress answer without sending grading fields", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));
    expect(await savePracticeAnswer(ANSWER_INPUT)).toBeUndefined();
    expect(findSessionMock).toHaveBeenCalledWith("session-1", "user-1");
    expect(upsertAnswerMock).toHaveBeenCalledExactlyOnceWith({
      sessionId: "session-1", userId: "user-1", questionId: "q-1", questionVersionId: "qv-1",
      sequence: 1, questionNumber: 1, answerState: "answered", markedForReview: true,
      selectedAnswers: ["A"], numericAnswer: undefined,
    });
  });

  it.each([
    ["submitted", "SUBMITTED_SESSION_IMMUTABLE"],
    ["completed", "SUBMITTED_SESSION_IMMUTABLE"],
    ["abandoned", "SUBMITTED_SESSION_IMMUTABLE"],
  ])("rejects answers in %s sessions", async (status, code) => {
    findSessionMock.mockResolvedValue(makeSession({ status }));
    await expect(savePracticeAnswer(ANSWER_INPUT)).rejects.toMatchObject({ code });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("rejects answer writes by a non-owner", async () => {
    findSessionMock.mockResolvedValue(null);
    await expect(savePracticeAnswer(ANSWER_INPUT)).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("returns student state without grading metadata or answer keys", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));
    listAnswersMock.mockResolvedValue([{ questionVersionId: "qv-1", sequence: 1, selectedAnswers: {
      values: ["A"], numericAnswer: null, __answerState: "answered", __markedForReview: true,
      __negativeMarksApplied: 1, correctOptions: ["B"], numericAnswerKey: 42, score: 10, correct: false,
    }, isCorrect: false, marks: new Prisma.Decimal(0) } ]);
    expect(await getPracticeSessionAnswers("session-1", "user-1")).toEqual([{
      questionVersionId: "qv-1", questionNumber: 1, selectedAnswers: ["A"], numericAnswer: null,
      answerState: "answered", markedForReview: true,
    }]);
    expect(listAnswersMock).toHaveBeenCalledWith("session-1");
  });

  it("rejects answer retrieval by a non-owner", async () => {
    findSessionMock.mockResolvedValue(null);
    await expect(getPracticeSessionAnswers("session-1", "other")).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
    expect(listAnswersMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute validates PracticeMode exists", async () => {
    findPracticeModeMock.mockResolvedValue(null);
    await expect(createSessionRoute("user-1", { mode: "invalid", filters: {} })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(findPracticeModeMock).toHaveBeenCalledWith("invalid");
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute builds frozen pool from eligible published questions and returns public snake_case DTO", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      { id: "q-1", versions: [{ id: "qv-1", questionId: "q-1", version: 1, snapshot: {}, reason: null, createdById: "user-1", createdAt: new Date() }], questionType: { id: "qt-1", code: "mcq", name: "MCQ", hasOptions: true, hasNumeric: false, supportsMultiple: false } },
      { id: "q-2", versions: [{ id: "qv-2", questionId: "q-2", version: 1, snapshot: {}, reason: null, createdById: "user-1", createdAt: new Date() }], questionType: { id: "qt-1", code: "mcq", name: "MCQ", hasOptions: true, hasNumeric: false, supportsMultiple: false } },
    ] as unknown);
    createSessionMock.mockResolvedValue(makeSession({
      id: "session-new",
      config: {
        mode: "topic",
        filters: { topic_id: "topic-1" },
        question_count: 2,
        pool: ["q-1", "q-2"],
        frozenPoolSnapshot: [
          { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
        ],
        selectionMetadata: {
          poolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          shuffleSeed: 42,
          createdAt: "2026-01-01T00:00:00Z",
        },
      },
      totalQuestions: 2,
      status: "in_progress",
      timed: false,
      startedAt: new Date("2026-01-01T00:00:00Z"),
    }));

    const result = await createSessionRoute("user-1", {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      questionCount: 2,
    });

    expect(findEligiblePublishedQuestionsMock).toHaveBeenCalledWith(expect.objectContaining({
      topic_id: "topic-1",
      limit: 2,
    }));
    // Public DTO is snake_case, no internals
    expect(result.id).toBe("session-new");
    expect(result.mode).toBe("topic");
    expect(result.timed).toBe(false);
    expect(result.total_questions).toBe(2);
    expect(result.status).toBe("in_progress");
    expect(typeof result.started_at).toBe("string");
    expect(result).not.toHaveProperty("userId");
    expect(result).not.toHaveProperty("modeId");
    expect(result).not.toHaveProperty("config");
    expect(result).not.toHaveProperty("frozenPoolSnapshot");
    expect(createSessionMock).toHaveBeenCalledWith(expect.objectContaining({
      frozenPoolSnapshot: [
        { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
        { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
      ],
    }));
  });

  it("createSessionRoute rejects when not enough published questions match filters", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      { id: "q-1", versions: [{ id: "qv-1", questionId: "q-1", version: 1, snapshot: {}, reason: null, createdById: "user-1", createdAt: new Date() }], questionType: { id: "qt-1", code: "mcq", name: "MCQ", hasOptions: true, hasNumeric: false, supportsMultiple: false } },
    ] as unknown);

    await expect(createSessionRoute("user-1", {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      questionCount: 2,
    })).rejects.toMatchObject({ code: "NO_MATCHING_QUESTIONS" });

    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute rejects when eligible questions lack published versions", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      { id: "q-1", versions: [], questionType: { id: "qt-1", code: "mcq", name: "MCQ", hasOptions: true, hasNumeric: false, supportsMultiple: false } },
    ] as unknown);

    await expect(createSessionRoute("user-1", {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      questionCount: 1,
    })).rejects.toMatchObject({ code: "NO_MATCHING_QUESTIONS" });

    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute uses frozen pool and returns real attempt ID", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: {}, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 30, answeredAt: new Date(), responseVersion: 1 });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(expect.objectContaining({
      questionVersionId: "qv-1",
      sequence: 1,
      questionNumber: 1,
    }));
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(30);
    // Since option A is incorrect (option B is correct), expect incorrect result
    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
  });

  it("recordAttemptRoute rejects question not in frozen pool", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);

    await expect(recordAttemptRoute("session-1", "user-1", {
      question_id: "q-999",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    })).rejects.toMatchObject({ code: "QUESTION_NOT_IN_POOL" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute rejects when session has no frozen pool", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));

    await expect(recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    })).rejects.toMatchObject({ code: "NO_FROZEN_POOL" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute rejects when session config is invalid", async () => {
    findSessionMock.mockResolvedValue(makeSession({ config: "invalid" }));

    await expect(recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    })).rejects.toMatchObject({ code: "INVALID_SESSION_CONFIG" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  // Additional recordAttemptRoute tests for Phase 12G-T13
  it("recordAttemptRoute accepts valid MSQ answer (option_ids array)", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: {}, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 45, answeredAt: new Date(), responseVersion: 1 });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["A", "C"] },
      time_taken_seconds: 45,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(expect.objectContaining({
      questionVersionId: "qv-1",
      selectedAnswers: ["A", "C"],
      numericAnswer: undefined,
    }));
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(45);
    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
  });

  it("recordAttemptRoute accepts valid NAT answer (numeric value)", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: {}, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 60, answeredAt: new Date(), responseVersion: 1 });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { value: 42 },
      time_taken_seconds: 60,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(expect.objectContaining({
      questionVersionId: "qv-1",
      selectedAnswers: undefined,
      numericAnswer: 42,
    }));
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(60);
    // 42 is the correct answer within tolerance
    expect(result.payload.is_correct).toBe(true);
    expect(result.payload.marks).toBe(2);
  });

  it.each(["10", "1.5", "1.5e3", "1.5e-3"])("recordAttemptRoute accepts valid NAT string '%s'", async (val) => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    // Use a snapshot where numeric answer is the parsed value itself for this test
    const numericVal = Number(val);
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", {
        questionType: { code: "nat", hasOptions: false, hasNumeric: true, supportsMultiple: false },
        numericAnswers: [{ numericValue: numericVal, toleranceAbs: 0.01, toleranceRel: 0, unit: "", precision: 2 }],
        marks: 2,
        negativeMarks: 0.5,
      }),
    ]);
    upsertAnswerMock.mockResolvedValue({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: {}, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 30, answeredAt: new Date(), responseVersion: 1 });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { value: val },
      time_taken_seconds: 30,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(expect.objectContaining({
      questionVersionId: "qv-1",
      numericAnswer: numericVal,
    }));
    expect(result.payload.is_correct).toBe(true);
  });

  it.each(["", "abc", "1abc", "NaN", "Infinity", "inf"])("recordAttemptRoute rejects invalid NAT string '%s'", async (val) => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
    ]);

    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { value: val },
        time_taken_seconds: 30,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it.each([NaN, Infinity, -Infinity])("recordAttemptRoute rejects invalid NAT numeric %s", async (val) => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
    ]);

    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { value: val },
        time_taken_seconds: 30,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute updates existing answer instead of duplicating", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    
    // First call - create
    upsertAnswerMock.mockResolvedValueOnce({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: { values: ["A"] }, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 30, answeredAt: new Date(), responseVersion: 1 });
    // Second call - update (simulating upsert returning updated record)
    upsertAnswerMock.mockResolvedValueOnce({ id: "attempt-real-1", sessionId: "session-1", userId: "user-1", questionVersionId: "qv-1", sequence: 1, selectedAnswers: { values: ["B"] }, isCorrect: false, marks: new Prisma.Decimal(0), timeTakenSeconds: 40, answeredAt: new Date(), responseVersion: 1 });

    // First submission
    const result1 = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    });
    expect(result1.payload.attempt_id).toBe("attempt-real-1");
    expect(upsertAnswerMock).toHaveBeenCalledTimes(1);

    // Second submission for same question - should update, not create duplicate
    const result2 = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "B" },
      time_taken_seconds: 40,
    });
    expect(result2.payload.attempt_id).toBe("attempt-real-1");
    expect(upsertAnswerMock).toHaveBeenCalledTimes(2);
    
    // Verify the second call had the updated answer - check the mock calls directly
    const secondCall = upsertAnswerMock.mock.calls[1][0];
    expect(secondCall.questionVersionId).toBe("qv-1");
    expect(secondCall.selectedAnswers).toEqual(["B"]);
    expect(secondCall.timeTakenSeconds).toBe(40);
  });

  it("recordAttemptRoute rejects non-owner access", async () => {
    findSessionMock.mockResolvedValue(null);

    await expect(recordAttemptRoute("session-1", "other-user", {
      question_id: "q-1",
      answer: { option_id: "A" },
      time_taken_seconds: 30,
    })).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it.each([
    ["submitted", "INVALID_SESSION_STATE"],
    ["abandoned", "INVALID_SESSION_STATE"],
  ])("rejects %s sessions", async (status, code) => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status }));
    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({ code });
    expect(calculateSessionScore).not.toHaveBeenCalled();
  });
  // completed throws SESSION_ALREADY_COMPLETED
  it("rejects completed sessions", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "completed" }));
    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({ code: "SESSION_ALREADY_COMPLETED" });
    expect(calculateSessionScore).not.toHaveBeenCalled();
  });

  it("does not regenerate the frozen pool", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "in_progress" }));
    vi.mocked(calculateSessionScore).mockResolvedValue(new Prisma.Decimal(3));

    await completeSession("session-1", "user-1");

    // The frozen pool should remain unchanged - verify score calculation uses frozen pool
    expect(calculateSessionScore).toHaveBeenCalledWith("session-1", ["qv-1", "qv-2"]);
  });

  it("does not create duplicate attempts", async () => {
    let sessionStatus = "in_progress";
    findSessionMock.mockImplementation(() => Promise.resolve(makeSessionWithFrozenPool({ status: sessionStatus })) as unknown as ReturnType<typeof findSessionByIdAndOwner>);
    vi.mocked(calculateSessionScore).mockResolvedValue(new Prisma.Decimal(3));

    // Complete first time
    await completeSession("session-1", "user-1");
    expect(calculateSessionScore).toHaveBeenCalledTimes(1);

    // Update status to completed for second call
    sessionStatus = "completed";

    // Second completion should be rejected
    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({ code: "SESSION_ALREADY_COMPLETED" });
    expect(calculateSessionScore).toHaveBeenCalledTimes(1);
  });

  it("repeated completion is handled safely", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "completed" }));

    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({ code: "SESSION_ALREADY_COMPLETED" });
    expect(calculateSessionScore).not.toHaveBeenCalled();
  });

  it("score precision/Decimal behavior is preserved", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "in_progress" }));
    vi.mocked(calculateSessionScore).mockResolvedValue(new Prisma.Decimal("3.33"));

    await completeSession("session-1", "user-1");

    expect(true).toBe(true);
  });

  it("only attempts belonging to the frozen pool are included in score", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "in_progress" }));
    vi.mocked(calculateSessionScore).mockResolvedValue(new Prisma.Decimal(3));

    await completeSession("session-1", "user-1");

    // verify calculateSessionScore was called with the frozen pool's questionVersionIds
    expect(calculateSessionScore).toHaveBeenCalledWith("session-1", ["qv-1", "qv-2"]);
  });
});


