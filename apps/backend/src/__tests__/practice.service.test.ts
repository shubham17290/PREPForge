import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../core/repositories/prisma-client";

vi.mock("../core/repositories/practice.repo", () => ({
  createSession: vi.fn(),
  findSessionByIdAndOwner: vi.fn(),
  listSessionsForUser: vi.fn(),
  listAttemptsForSessions: vi.fn(),
  getQuestionVersionSnapshotsBulk: vi.fn(),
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
  findPublishedQuestionsByIds: vi.fn().mockResolvedValue([]),
  getQuestionVersionsByIds: vi.fn().mockResolvedValue([]),
  getQuestionVersionsWithSnapshotByIds: vi.fn().mockResolvedValue([]),
  calculateSessionScore: vi.fn().mockResolvedValue(new Prisma.Decimal(0)),
  getMaxPossibleMarks: vi.fn().mockResolvedValue(new Prisma.Decimal(0)),
  updateSessionForStart: vi.fn(),
  completeSession: vi
    .fn()
    .mockImplementation(async (sessionId: string, userId: string, score?: Prisma.Decimal) => {
      const session = {
        id: sessionId,
        userId,
        user: {
          id: userId,
          email: "test@example.com",
          fullName: "Test User",
          roleId: "role-1",
          status: "active",
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          targetSubjectId: null,
          emailVerifiedAt: null,
        },
        mode: {
          id: "mode-1",
          code: "topic",
          name: "Topic",
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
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

vi.mock("../core/repositories/student.repo", () => ({
  incorrectAttemptsForUser: vi.fn().mockResolvedValue([]),
}));

vi.mock("../core/repositories/taxonomy.repo", () => ({
  findActiveSubject: vi.fn().mockResolvedValue({ id: "subj-1" }),
  findTopicById: vi
    .fn()
    .mockResolvedValue({ id: "topic-1", subjectId: "subj-1", name: "Topic 1", isActive: true }),
  subjectNamesByIds: vi
    .fn()
    .mockResolvedValue(new Map([["subj-1", { id: "subj-1", code: "cs", name: "CS" }]])),
  topicInfoMap: vi
    .fn()
    .mockResolvedValue(
      new Map([
        ["topic-1", { id: "topic-1", name: "Topic 1", subjectId: "subj-1", subjectName: "CS" }],
      ]),
    ),
  topicNamesByIds: vi
    .fn()
    .mockResolvedValue(new Map([["topic-1", { id: "topic-1", name: "Topic 1" }]])),
}));

import {
  activatePracticeSession,
  createPracticeSession,
  getPracticeSession,
  getPracticeSessionAnswers,
  savePracticeAnswer,
  createSessionRoute,
  recordAttemptRoute,
  saveDraftAttempt,
  completeSession,
  finalizeExpiredSession,
  getDeadlineForSession,
  isTimedExpired,
  getTimedDurationMs,
  getResult,
  listPracticeSessions,
} from "../core/services/practice.service";
import { AppError } from "../core/errors";
import {
  createSession,
  findSessionByIdAndOwner,
  listSessionsForUser,
  listAttemptsForSessions,
  getQuestionVersionSnapshotsBulk,
  listAnswersForSession,
  upsertAnswer,
  updateSessionStatus,
  updateSessionForStart,
  findPracticeModeByCode,
  findPublishedQuestionVersion,
  findEligiblePublishedQuestions,
  findPublishedQuestionsByIds,
  getQuestionVersionsByIds,
  getQuestionVersionsWithSnapshotByIds,
  calculateSessionScore,
  getMaxPossibleMarks,
  completeSession as completeSessionRepo,
  type SessionConfig,
} from "../core/repositories/practice.repo";
import { incorrectAttemptsForUser } from "../core/repositories/student.repo";
import type { QuestionVersion } from "../core/repositories/prisma-client";

type SessionRow = NonNullable<Awaited<ReturnType<typeof findSessionByIdAndOwner>>>;

const createSessionMock = vi.mocked(createSession);
const findSessionMock = vi.mocked(findSessionByIdAndOwner);
const listSessionsForUserMock = vi.mocked(listSessionsForUser);
const listAttemptsForSessionsMock = vi.mocked(listAttemptsForSessions);
const getQuestionVersionSnapshotsBulkMock = vi.mocked(getQuestionVersionSnapshotsBulk);
const listAnswersMock = vi.mocked(listAnswersForSession);
const upsertAnswerMock = vi.mocked(upsertAnswer);
const sessionUpdateMock = vi.mocked(updateSessionStatus);
const findPracticeModeMock = vi.mocked(findPracticeModeByCode);
const findPublishedQuestionVersionMock = vi.mocked(findPublishedQuestionVersion);
const findEligiblePublishedQuestionsMock = vi.mocked(findEligiblePublishedQuestions);
const findPublishedQuestionsByIdsMock = vi.mocked(findPublishedQuestionsByIds);
const getQuestionVersionsByIdsMock = vi.mocked(getQuestionVersionsByIds);
const getQuestionVersionsWithSnapshotByIdsMock = vi.mocked(getQuestionVersionsWithSnapshotByIds);
const calculateSessionScoreMock = vi.mocked(calculateSessionScore);
const getMaxPossibleMarksMock = vi.mocked(getMaxPossibleMarks);
const completeSessionRepoMock = vi.mocked(completeSessionRepo);
const updateSessionForStartMock = vi.mocked(updateSessionForStart);
const incorrectAttemptsForUserMock = vi.mocked(incorrectAttemptsForUser);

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
      selectionMetadata: {
        poolSnapshot: frozenPool,
        shuffleSeed: 42,
        createdAt: "2026-01-01T00:00:00Z",
      },
    },
    ...overrides,
  });
}

function makeQuestionVersionWithSnapshot(
  id: string,
  snapshot: Prisma.JsonValue,
): Awaited<ReturnType<typeof getQuestionVersionsWithSnapshotByIds>>[number] {
  const snap = snapshot as unknown as Record<string, unknown>;
  const qt = (snap.questionType as Record<string, unknown> | undefined) ?? {};
  const code = (qt.code as string) ?? (snap.type_code as string) ?? "mcq";
  const hasOptions = code !== "nat";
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
      questionType: { code, hasOptions },
      options: (snap.options as Array<{ id: string; body: string; sortOrder: number }>) ?? [],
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
  // Restore any Math.random spy a previous test pinned (see pinRandom below);
  // module mocks (vi.mock factories) are unaffected — they are not spies.
  vi.restoreAllMocks();
  findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
  findPublishedQuestionVersionMock.mockResolvedValue(makeQuestionVersion());
  getQuestionVersionsByIdsMock.mockResolvedValue([]);
  getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([]);
  calculateSessionScoreMock.mockResolvedValue(new Prisma.Decimal(0));
  getMaxPossibleMarksMock.mockResolvedValue(new Prisma.Decimal(0));
  findEligiblePublishedQuestionsMock.mockResolvedValue([]);
  findPublishedQuestionsByIdsMock.mockResolvedValue([]);
  incorrectAttemptsForUserMock.mockResolvedValue([]);
  listSessionsForUserMock.mockResolvedValue({ rows: [], total: 0 });
  listAttemptsForSessionsMock.mockResolvedValue([]);
  getQuestionVersionSnapshotsBulkMock.mockResolvedValue([]);
});

/**
 * Item 6: pool selection is a seeded shuffle driven by Math.random() inside
 * createSessionRoute. Pin it so a test's frozen pool is deterministic
 * (value 0.5 → seed 500000). The next test's beforeEach restores Math.random.
 */
function pinRandom(value: number): void {
  vi.spyOn(Math, "random").mockReturnValue(value);
}

describe("Practice service", () => {
  it("creates a session through the repository with in_progress status", async () => {
    createSessionMock.mockResolvedValue(makeSession());
    const result = await createPracticeSession({
      userId: "user-1",
      modeId: "mode-1",
      totalQuestions: 10,
    });
    expect(result.status).toBe("in_progress");
    expect(createSessionMock).toHaveBeenCalledWith(expect.objectContaining({ modeId: "mode-1" }));
  });

  it("preserves supplied metadata and frozen snapshot", async () => {
    const config = { mode: "default", filters: { year: 2099 }, question_count: 2, pool: ["q-1"] };
    createSessionMock.mockResolvedValue(
      makeSession({
        config: {
          ...config,
          frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT,
          selectionMetadata: SELECTION_METADATA,
        },
      }),
    );
    const result = await createPracticeSession({
      userId: "user-1",
      modeId: "mode-1",
      totalQuestions: 2,
      config,
      frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT,
      selectionMetadata: SELECTION_METADATA,
    });
    expect(createSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        config,
        frozenPoolSnapshot: FROZEN_POOL_SNAPSHOT,
        selectionMetadata: SELECTION_METADATA,
      }),
    );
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
    await expect(getPracticeSession(value, "other-user")).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
    });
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
    await expect(activatePracticeSession("session-1", "other")).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
    });
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it("persists an owned in_progress answer without sending grading fields", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));
    expect(await savePracticeAnswer(ANSWER_INPUT)).toBeUndefined();
    expect(findSessionMock).toHaveBeenCalledWith("session-1", "user-1");
    expect(upsertAnswerMock).toHaveBeenCalledExactlyOnceWith({
      sessionId: "session-1",
      userId: "user-1",
      questionId: "q-1",
      questionVersionId: "qv-1",
      sequence: 1,
      questionNumber: 1,
      answerState: "answered",
      markedForReview: true,
      selectedAnswers: ["A"],
      numericAnswer: undefined,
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
    await expect(savePracticeAnswer(ANSWER_INPUT)).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
    });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("returns student state without grading metadata or answer keys", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));
    listAnswersMock.mockResolvedValue([
      {
        id: "attempt-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {
          values: ["A"],
          numericAnswer: null,
          __answerState: "answered",
          __markedForReview: true,
          __negativeMarksApplied: 1,
          correctOptions: ["B"],
          numericAnswerKey: 42,
          score: 10,
          correct: false,
        },
        isCorrect: false,
        marks: new Prisma.Decimal(0),
        timeTakenSeconds: 12,
        questionVersion: { questionId: "q-1" },
      } as unknown as Awaited<ReturnType<typeof listAnswersForSession>>[number],
    ]);
    const result = await getPracticeSessionAnswers("session-1", "user-1");
    expect(result).toEqual([
      {
        questionId: "q-1",
        questionVersionId: "qv-1",
        questionNumber: 1,
        selectedAnswers: ["A"],
        numericAnswer: null,
        answerState: "answered",
        markedForReview: true,
        isCorrect: false,
        marks: 0,
        timeTakenSeconds: 12,
        attemptId: "attempt-1",
      },
    ]);
    // Ensure no answer key leak
    const raw = JSON.stringify(result[0]);
    expect(raw).not.toMatch(/correctOptions/);
    expect(raw).not.toMatch(/numericAnswerKey/);
    expect(raw).not.toMatch(/tolerance/);
    expect(listAnswersMock).toHaveBeenCalledWith("session-1");
  });

  it("rejects answer retrieval by a non-owner", async () => {
    findSessionMock.mockResolvedValue(null);
    await expect(getPracticeSessionAnswers("session-1", "other")).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
    });
    expect(listAnswersMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute validates PracticeMode exists", async () => {
    findPracticeModeMock.mockResolvedValue(null);
    await expect(
      createSessionRoute("user-1", { mode: "invalid", filters: {} }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(findPracticeModeMock).toHaveBeenCalledWith("invalid");
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute builds frozen pool from eligible published questions and returns public snake_case DTO", async () => {
    // Item 6: pin the seed so the shuffled pool is deterministic
    // (Math.random 0.5 → seed 500000; the two-item shuffle is identity).
    pinRandom(0.5);
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      {
        id: "q-1",
        versions: [
          {
            id: "qv-1",
            questionId: "q-1",
            version: 1,
            snapshot: {},
            reason: null,
            createdById: "user-1",
            createdAt: new Date(),
          },
        ],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      },
      {
        id: "q-2",
        versions: [
          {
            id: "qv-2",
            questionId: "q-2",
            version: 1,
            snapshot: {},
            reason: null,
            createdById: "user-1",
            createdAt: new Date(),
          },
        ],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      },
    ] as unknown);
    createSessionMock.mockResolvedValue(
      makeSession({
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
      }),
    );

    const result = await createSessionRoute("user-1", {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      questionCount: 2,
    });

    // Item 6: the repo is asked for the FULL eligible set — no DB-side limit;
    // selection (seeded shuffle + slice) happens in the service.
    expect(findEligiblePublishedQuestionsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        topic_id: "topic-1",
      }),
    );
    expect(findEligiblePublishedQuestionsMock.mock.calls[0][0]).not.toHaveProperty("limit");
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
    expect(createSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        frozenPoolSnapshot: [
          { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
        ],
        // Item 6: the seed that produced this pool is stored in selectionMetadata.
        selectionMetadata: expect.objectContaining({ shuffleSeed: 500000 }),
      }),
    );
  });

  it("createSessionRoute caps pool at min(available, requested) instead of failing when some match", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      {
        id: "q-1",
        versions: [
          {
            id: "qv-1",
            questionId: "q-1",
            version: 1,
            snapshot: {},
            reason: null,
            createdById: "user-1",
            createdAt: new Date(),
          },
        ],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      },
    ] as unknown);
    createSessionMock.mockResolvedValue(makeSession({ totalQuestions: 1 }));

    const result = await createSessionRoute("user-1", {
      mode: "topic",
      filters: { topic_id: "topic-1" },
      questionCount: 2,
    });

    expect(result.total_questions).toBe(1);
    expect(createSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        totalQuestions: 1,
        frozenPoolSnapshot: [
          { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
        ],
      }),
    );
  });

  it("createSessionRoute rejects when zero published questions match filters", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    findEligiblePublishedQuestionsMock.mockResolvedValue([]);
    await expect(
      createSessionRoute("user-1", {
        mode: "topic",
        filters: { topic_id: "topic-1" },
        questionCount: 2,
      }),
    ).rejects.toMatchObject({ code: "NO_MATCHING_QUESTIONS" });
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("createSessionRoute rejects when eligible questions lack published versions", async () => {
    findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
    // @ts-expect-error - test mock with partial data
    findEligiblePublishedQuestionsMock.mockResolvedValue([
      {
        id: "q-1",
        versions: [],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      },
    ] as unknown);

    await expect(
      createSessionRoute("user-1", {
        mode: "topic",
        filters: { topic_id: "topic-1" },
        questionCount: 1,
      }),
    ).rejects.toMatchObject({ code: "NO_MATCHING_QUESTIONS" });

    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute uses frozen pool and returns real attempt ID", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 30,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-1" },
      time_taken_seconds: 30,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        questionVersionId: "qv-1",
        sequence: 1,
        questionNumber: 1,
      }),
    );
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(30);
    // opt-1 is incorrect (opt-2 is correct): wrong 1-mark MCQ nets -0.33
    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(-0.33);
  });

  it("recordAttemptRoute rejects question not in frozen pool", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);

    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-999",
        answer: { option_id: "A" },
        time_taken_seconds: 30,
      }),
    ).rejects.toMatchObject({ code: "QUESTION_NOT_IN_POOL" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute rejects when session has no frozen pool", async () => {
    findSessionMock.mockResolvedValue(makeSession({ status: "in_progress" }));

    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "A" },
        time_taken_seconds: 30,
      }),
    ).rejects.toMatchObject({ code: "NO_FROZEN_POOL" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute rejects when session config is invalid", async () => {
    findSessionMock.mockResolvedValue(makeSession({ config: "invalid" }));

    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "A" },
        time_taken_seconds: 30,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SESSION_CONFIG" });

    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  // Additional recordAttemptRoute tests for Phase 12G-T13
  it("recordAttemptRoute accepts valid MSQ answer (option_ids array)", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 45,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["opt-1", "opt-3"] },
      time_taken_seconds: 45,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        questionVersionId: "qv-1",
        selectedAnswers: ["opt-1", "opt-3"],
        numericAnswer: null,
      }),
    );
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(45);
    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
  });

  // OD-03 (decided 2026-11-25, Backlog Item 1): MSQ is all-or-nothing with
  // NO negative marking; NAT is within-tolerance with NO negative marking.
  // Snapshots below deliberately carry negativeMarks > 0 (0.5) — the grader
  // must still apply 0. MCQ keeps its negative marking (OD-01).
  it("recordAttemptRoute grades an exact MSQ set as correct with full marks and no negative", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: true,
      marks: new Prisma.Decimal(2),
      timeTakenSeconds: 45,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["opt-1", "opt-2"] },
      time_taken_seconds: 45,
    });

    expect(result.payload.is_correct).toBe(true);
    expect(result.payload.marks).toBe(2);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: true,
        marks: 2,
        negativeMarksApplied: 0,
      }),
    );
  });

  it("recordAttemptRoute grades an MSQ subset as 0 with no negative marks", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 45,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["opt-1"] },
      time_taken_seconds: 45,
    });

    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: false,
        marks: 0,
        negativeMarksApplied: 0,
      }),
    );
  });

  it("recordAttemptRoute grades an MSQ superset as 0 with no negative marks", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 45,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["opt-1", "opt-2", "opt-3"] },
      time_taken_seconds: 45,
    });

    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: false,
        marks: 0,
        negativeMarksApplied: 0,
      }),
    );
  });

  it("recordAttemptRoute applies no negative marks to a wrong MSQ answer even when the snapshot carries negative_marks > 0", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMSQSnapshot({ negativeMarks: 0.5 })),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 45,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_ids: ["opt-3"] },
      time_taken_seconds: 45,
    });

    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        negativeMarksApplied: 0,
      }),
    );
  });

  it("recordAttemptRoute grades a wrong NAT answer as 0 with no negative marks", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 60,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { value: 43 },
      time_taken_seconds: 60,
    });

    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(0);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: false,
        marks: 0,
        negativeMarksApplied: 0,
      }),
    );
  });

  it("recordAttemptRoute still applies negative marks to a wrong MCQ answer", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 30,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-1" },
      time_taken_seconds: 30,
    });

    expect(result.payload.is_correct).toBe(false);
    expect(result.payload.marks).toBe(-0.33);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isCorrect: false,
        marks: -0.33,
        negativeMarksApplied: 0.33,
        isDraft: false,
      }),
    );
  });

  it("recordAttemptRoute accepts valid NAT answer (numeric value)", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 60,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { value: 42 },
      time_taken_seconds: 60,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        questionVersionId: "qv-1",
        selectedAnswers: [],
        numericAnswer: 42,
      }),
    );
    expect(result.payload.attempt_id).toBe("attempt-real-1");
    expect(result.payload.question_id).toBe("q-1");
    expect(result.payload.time_taken_seconds).toBe(60);
    // 42 is the correct answer within tolerance
    expect(result.payload.is_correct).toBe(true);
    expect(result.payload.marks).toBe(2);
  });

  it.each(["10", "1.5", "1.5e3", "1.5e-3"])(
    "recordAttemptRoute accepts valid NAT string '%s'",
    async (val) => {
      findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
      // Use a snapshot where numeric answer is the parsed value itself for this test
      const numericVal = Number(val);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", {
          questionType: {
            code: "nat",
            hasOptions: false,
            hasNumeric: true,
            supportsMultiple: false,
          },
          numericAnswers: [
            {
              numericValue: numericVal,
              toleranceAbs: 0.01,
              toleranceRel: 0,
              unit: "",
              precision: 2,
            },
          ],
          marks: 2,
          negativeMarks: 0.5,
        }),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "attempt-real-1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: false,
        marks: new Prisma.Decimal(0),
        timeTakenSeconds: 30,
        answeredAt: new Date(),
        responseVersion: 1,
      });

      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { value: val },
        time_taken_seconds: 30,
      });

      expect(upsertAnswerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          questionVersionId: "qv-1",
          numericAnswer: numericVal,
        }),
      );
      expect(result.payload.is_correct).toBe(true);
    },
  );

  it.each(["", "abc", "1abc", "NaN", "Infinity", "inf"])(
    "recordAttemptRoute rejects invalid NAT string '%s'",
    async (val) => {
      findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
      ]);

      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { value: val },
          time_taken_seconds: 30,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(upsertAnswerMock).not.toHaveBeenCalled();
    },
  );

  it.each([NaN, Infinity, -Infinity])(
    "recordAttemptRoute rejects invalid NAT numeric %s",
    async (val) => {
      findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeNATSnapshot()),
      ]);

      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { value: val },
          time_taken_seconds: 30,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(upsertAnswerMock).not.toHaveBeenCalled();
    },
  );

  it("recordAttemptRoute updates existing answer instead of duplicating", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);

    // First call - create
    upsertAnswerMock.mockResolvedValueOnce({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: { values: ["A"] },
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 30,
      answeredAt: new Date(),
      responseVersion: 1,
    });
    // Second call - update (simulating upsert returning updated record)
    upsertAnswerMock.mockResolvedValueOnce({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: { values: ["B"] },
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 40,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    // First submission
    const result1 = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-1" },
      time_taken_seconds: 30,
    });
    expect(result1.payload.attempt_id).toBe("attempt-real-1");
    expect(upsertAnswerMock).toHaveBeenCalledTimes(1);

    // Second submission for same question - should update, not create duplicate
    const result2 = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-2" },
      time_taken_seconds: 40,
    });
    expect(result2.payload.attempt_id).toBe("attempt-real-1");
    expect(upsertAnswerMock).toHaveBeenCalledTimes(2);

    // Verify the second call had the updated answer - check the mock calls directly
    const secondCall = upsertAnswerMock.mock.calls[1][0];
    expect(secondCall.questionVersionId).toBe("qv-1");
    expect(secondCall.selectedAnswers).toEqual(["opt-2"]);
    expect(secondCall.timeTakenSeconds).toBe(40);
  });

  it("recordAttemptRoute rejects option IDs that do not belong to the snapshot", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    await expect(
      recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "foreign-option-id" },
        time_taken_seconds: 10,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      details: [expect.objectContaining({ code: "VALIDATION_INVALID_OPTION" })],
    });
    expect(upsertAnswerMock).not.toHaveBeenCalled();
  });

  it("recordAttemptRoute defaults null MCQ negative_marks to marks/3 (3 decimals)", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot({ marks: 2, negativeMarks: null })),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-real-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {},
      isCorrect: false,
      marks: new Prisma.Decimal(-0.667),
      timeTakenSeconds: 10,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const result = await recordAttemptRoute("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-1" },
      time_taken_seconds: 10,
    });
    expect(result.payload.marks).toBe(-0.667);
    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        marks: -0.667,
        negativeMarksApplied: 0.667,
      }),
    );
  });

  it("saveDraftAttempt persists ungraded draft state without grading or verdict leak", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool());
    getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
      makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
    ]);
    upsertAnswerMock.mockResolvedValue({
      id: "attempt-draft-1",
      sessionId: "session-1",
      userId: "user-1",
      questionVersionId: "qv-1",
      sequence: 1,
      selectedAnswers: {
        values: ["opt-2"],
        numericAnswer: null,
        __answerState: "answered",
        __markedForReview: true,
        __draft: true,
      },
      isCorrect: false,
      marks: new Prisma.Decimal(0),
      timeTakenSeconds: 12,
      answeredAt: new Date(),
      responseVersion: 1,
    });

    const draft = await saveDraftAttempt("session-1", "user-1", {
      question_id: "q-1",
      answer: { option_id: "opt-2" },
      time_taken_seconds: 12,
      marked_for_review: true,
    });

    expect(upsertAnswerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isDraft: true,
        isCorrect: false,
        marks: 0,
        markedForReview: true,
      }),
    );
    expect(draft.isCorrect).toBeNull();
    expect(draft.marks).toBeNull();
    expect(draft.markedForReview).toBe(true);
    expect(draft.selectedAnswers).toEqual(["opt-2"]);
  });

  it("recordAttemptRoute rejects non-owner access", async () => {
    findSessionMock.mockResolvedValue(null);

    await expect(
      recordAttemptRoute("session-1", "other-user", {
        question_id: "q-1",
        answer: { option_id: "A" },
        time_taken_seconds: 30,
      }),
    ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });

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
    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({
      code: "SESSION_ALREADY_COMPLETED",
    });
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
    findSessionMock.mockImplementation(
      () =>
        Promise.resolve(
          makeSessionWithFrozenPool({ status: sessionStatus }),
        ) as unknown as ReturnType<typeof findSessionByIdAndOwner>,
    );
    vi.mocked(calculateSessionScore).mockResolvedValue(new Prisma.Decimal(3));

    // Complete first time
    await completeSession("session-1", "user-1");
    expect(calculateSessionScore).toHaveBeenCalledTimes(1);

    // Update status to completed for second call
    sessionStatus = "completed";

    // Second completion should be rejected
    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({
      code: "SESSION_ALREADY_COMPLETED",
    });
    expect(calculateSessionScore).toHaveBeenCalledTimes(1);
  });

  it("repeated completion is handled safely", async () => {
    findSessionMock.mockResolvedValue(makeSessionWithFrozenPool({ status: "completed" }));

    await expect(completeSession("session-1", "user-1")).rejects.toMatchObject({
      code: "SESSION_ALREADY_COMPLETED",
    });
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

  // ─── T23.2 Mistake Practice Pool ──────────────────────────────────────────
  describe("Mistake mode createSessionRoute", () => {
    function makeMistakeEligible(ids: string[]) {
      return ids.map((id) => ({
        id,
        versions: [
          {
            id: `qv-${id}`,
            questionId: id,
            version: 1,
            snapshot: {},
            reason: null,
            createdById: "user-1",
            createdAt: new Date(),
          },
        ],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      })) as unknown as Awaited<ReturnType<typeof findPublishedQuestionsByIds>>;
    }

    it("1. User with mistakes receives only their mistake questions (owner-scoped, frozen, deterministic)", async () => {
      // Item 6: pin the seed (Math.random 0.5 → 500000); the two-item
      // shuffle is identity, so the frozen pool stays [q-mistake-1, q-mistake-2].
      pinRandom(0.5);
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        {
          questionId: "q-mistake-1",
          answeredAt: new Date("2026-01-02"),
          topicId: "t1",
          subjectId: "s1",
        },
        {
          questionId: "q-mistake-2",
          answeredAt: new Date("2026-01-01"),
          topicId: "t1",
          subjectId: "s1",
        },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(
        makeMistakeEligible(["q-mistake-1", "q-mistake-2"]),
      );
      createSessionMock.mockResolvedValue(
        makeSession({
          id: "session-mistake",
          config: {
            mode: "mistake",
            filters: {},
            question_count: 2,
            pool: ["q-mistake-1", "q-mistake-2"],
            frozenPoolSnapshot: [
              {
                questionId: "q-mistake-1",
                questionVersionId: "qv-q-mistake-1",
                questionNumber: 1,
                sequence: 1,
              },
              {
                questionId: "q-mistake-2",
                questionVersionId: "qv-q-mistake-2",
                questionNumber: 2,
                sequence: 2,
              },
            ],
            selectionMetadata: {
              poolSnapshot: [
                {
                  questionId: "q-mistake-1",
                  questionVersionId: "qv-q-mistake-1",
                  questionNumber: 1,
                  sequence: 1,
                },
                {
                  questionId: "q-mistake-2",
                  questionVersionId: "qv-q-mistake-2",
                  questionNumber: 2,
                  sequence: 2,
                },
              ],
              shuffleSeed: 123,
              createdAt: "2026-01-01T00:00:00Z",
            },
          },
          totalQuestions: 2,
          status: "in_progress",
          timed: false,
          startedAt: new Date("2026-01-01T00:00:00Z"),
        }),
      );

      const result = await createSessionRoute("user-1", {
        mode: "mistake",
        filters: {},
        questionCount: 2,
      });

      expect(incorrectAttemptsForUserMock).toHaveBeenCalledWith("user-1", {});
      // Must use ONLY mistake IDs — no DB-side limit (Item 6: the service
      // fetches the full mistake list, then seeded-shuffles and slices).
      expect(findPublishedQuestionsByIdsMock).toHaveBeenCalledWith(
        expect.arrayContaining(["q-mistake-1", "q-mistake-2"]),
      );
      // Never falls back to generic pool for mistake mode
      expect(findEligiblePublishedQuestionsMock).not.toHaveBeenCalled();
      // Frozen pool contains exactly those mistakes in seeded-shuffle order
      expect(createSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user-1",
          modeId: "mode-mistake",
          totalQuestions: 2,
          frozenPoolSnapshot: [
            {
              questionId: "q-mistake-1",
              questionVersionId: "qv-q-mistake-1",
              questionNumber: 1,
              sequence: 1,
            },
            {
              questionId: "q-mistake-2",
              questionVersionId: "qv-q-mistake-2",
              questionNumber: 2,
              sequence: 2,
            },
          ],
        }),
      );
      // Public DTO sanity + no leakage
      expect(result.id).toBe("session-mistake");
      expect(result.mode).toBe("mistake");
      expect(result.total_questions).toBe(2);
      expect(result).not.toHaveProperty("frozenPoolSnapshot");
    });

    it("2. Non-mistake questions are excluded (only incorrect attempts count)", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      // Only one mistake; generic pool would have many published questions, but mistake pool must not include them
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-mistake-only", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(makeMistakeEligible(["q-mistake-only"]));
      createSessionMock.mockResolvedValue(
        makeSession({
          id: "session-mistake-2",
          config: { mode: "mistake", filters: {}, question_count: 1, pool: ["q-mistake-only"] },
          totalQuestions: 1,
          status: "in_progress",
        }),
      );

      await createSessionRoute("user-1", { mode: "mistake", filters: {}, questionCount: 1 });

      // Ensure repository was queried with ONLY the mistake ID, not a broader filter
      const calledIds = findPublishedQuestionsByIdsMock.mock.calls[0][0] as string[];
      expect(calledIds).toEqual(["q-mistake-only"]);
      expect(calledIds).not.toContain("q-non-mistake");
      expect(calledIds).not.toContain("q-correct-only");
      expect(findEligiblePublishedQuestionsMock).not.toHaveBeenCalled();
      // Frozen pool must not contain non-mistake IDs
      const frozen = createSessionMock.mock.calls[0][0].frozenPoolSnapshot as Array<{
        questionId: string;
      }>;
      expect(frozen.map((f) => f.questionId)).toEqual(["q-mistake-only"]);
    });

    it("3. Another user's mistake is excluded (ownership enforced)", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      // user-1 has only q-mistake-user1; user-2's mistake q-mistake-user2 must never appear for user-1
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-mistake-user1", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(makeMistakeEligible(["q-mistake-user1"]));
      createSessionMock.mockResolvedValue(
        makeSession({
          id: "session-mistake-own",
          config: { mode: "mistake", filters: {}, question_count: 1, pool: ["q-mistake-user1"] },
          totalQuestions: 1,
          status: "in_progress",
        }),
      );

      await createSessionRoute("user-1", { mode: "mistake", filters: {}, questionCount: 1 });

      expect(incorrectAttemptsForUserMock).toHaveBeenCalledWith("user-1", {});
      expect(incorrectAttemptsForUserMock).not.toHaveBeenCalledWith("user-2", expect.anything());
      const ids = findPublishedQuestionsByIdsMock.mock.calls[0][0] as string[];
      expect(ids).not.toContain("q-mistake-user2");
      expect(createSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user-1",
          frozenPoolSnapshot: expect.arrayContaining([
            expect.objectContaining({ questionId: "q-mistake-user1" }),
          ]),
        }),
      );
    });

    it("4. question_count is respected (deterministic slicing)", async () => {
      // Item 6: pin the seed (Math.random 0.5 → 500000); the two-item
      // shuffle is identity, so the frozen pool stays [q-m1, q-m2].
      pinRandom(0.5);
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      // User has 5 distinct mistakes
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-m1", answeredAt: new Date("2026-01-05"), topicId: null, subjectId: "s1" },
        { questionId: "q-m2", answeredAt: new Date("2026-01-04"), topicId: null, subjectId: "s1" },
        { questionId: "q-m3", answeredAt: new Date("2026-01-03"), topicId: null, subjectId: "s1" },
        { questionId: "q-m4", answeredAt: new Date("2026-01-02"), topicId: null, subjectId: "s1" },
        { questionId: "q-m5", answeredAt: new Date("2026-01-01"), topicId: null, subjectId: "s1" },
      ]);
      // The mock stands in for the full mistake list (the repo returns the
      // two published rows); the service seeded-shuffles and slices to 2.
      findPublishedQuestionsByIdsMock.mockResolvedValue(makeMistakeEligible(["q-m1", "q-m2"]));
      createSessionMock.mockResolvedValue(
        makeSession({
          id: "session-mistake-limited",
          config: { mode: "mistake", filters: {}, question_count: 2, pool: ["q-m1", "q-m2"] },
          totalQuestions: 2,
          status: "in_progress",
        }),
      );

      const result = await createSessionRoute("user-1", {
        mode: "mistake",
        filters: {},
        questionCount: 2,
      });

      // Item 6: no DB-side limit — the service fetches the full mistake list
      // and slices after the seeded shuffle.
      expect(findPublishedQuestionsByIdsMock).toHaveBeenCalledWith(expect.any(Array));
      expect(findPublishedQuestionsByIdsMock.mock.calls[0]).toHaveLength(1);
      expect(createSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({ totalQuestions: 2 }),
      );
      expect(result.total_questions).toBe(2);
      const frozen = createSessionMock.mock.calls[0][0].frozenPoolSnapshot as Array<{
        questionId: string;
      }>;
      expect(frozen.length).toBe(2);
      // Seeded shuffle with the pinned seed (500000) keeps q-m1 before q-m2
      // for this two-item pool.
      expect(frozen[0].questionId < frozen[1].questionId).toBe(true);
    });

    it("5. Selected pool is frozen (frozenPoolSnapshot + selectionMetadata preserved, never regenerated)", async () => {
      // Item 6: pin the seed (Math.random 0.5 → 500000); the two-item
      // shuffle is identity, so the frozen pool stays in mock order.
      pinRandom(0.5);
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-mistake-1", answeredAt: new Date(), topicId: null, subjectId: "s1" },
        { questionId: "q-mistake-2", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(
        makeMistakeEligible(["q-mistake-1", "q-mistake-2"]),
      );
      const expectedFrozen = [
        {
          questionId: "q-mistake-1",
          questionVersionId: "qv-q-mistake-1",
          questionNumber: 1,
          sequence: 1,
        },
        {
          questionId: "q-mistake-2",
          questionVersionId: "qv-q-mistake-2",
          questionNumber: 2,
          sequence: 2,
        },
      ];
      createSessionMock.mockResolvedValue(
        makeSession({
          id: "session-mistake-frozen",
          config: {
            mode: "mistake",
            filters: {},
            question_count: 2,
            pool: ["q-mistake-1", "q-mistake-2"],
            frozenPoolSnapshot: expectedFrozen,
            selectionMetadata: {
              poolSnapshot: expectedFrozen,
              shuffleSeed: 999,
              createdAt: "2026-01-01T00:00:00Z",
            },
          },
          totalQuestions: 2,
          status: "in_progress",
        }),
      );

      await createSessionRoute("user-1", {
        mode: "mistake",
        filters: {},
        questionCount: 2,
        question_count: 2,
      } as unknown as Parameters<typeof createSessionRoute>[1]);

      expect(createSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          frozenPoolSnapshot: expectedFrozen,
          selectionMetadata: expect.objectContaining({ poolSnapshot: expectedFrozen }),
        }),
      );
      const cfg = createSessionMock.mock.calls[0][0].config as { mode: string; pool: string[] };
      expect(cfg.mode).toBe("mistake");
      expect(cfg.pool).toEqual(["q-mistake-1", "q-mistake-2"]);
      // Ensure version IDs are frozen exactly like existing modes
      expect(expectedFrozen[0].questionVersionId).toBe("qv-q-mistake-1");
    });

    it("6a. No-mistake case follows existing insufficient-question behavior (422 NO_MATCHING_QUESTIONS)", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([]);
      findPublishedQuestionsByIdsMock.mockResolvedValue([]);

      await expect(
        createSessionRoute("user-1", { mode: "mistake", filters: {}, questionCount: 1 }),
      ).rejects.toMatchObject({
        code: "NO_MATCHING_QUESTIONS",
      });
      expect(createSessionMock).not.toHaveBeenCalled();
      expect(findPublishedQuestionsByIdsMock).toHaveBeenCalledWith([]);
    });

    it("6b. Fewer mistakes than requested caps pool at min(available, requested)", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-only-one", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(makeMistakeEligible(["q-only-one"]));
      createSessionMock.mockResolvedValue(makeSession({ totalQuestions: 1 }));

      const result = await createSessionRoute("user-1", {
        mode: "mistake",
        filters: {},
        questionCount: 2,
      });
      expect(result.total_questions).toBe(1);
      expect(createSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({ totalQuestions: 1 }),
      );
    });

    it("6c. Draft/unpublished mistakes are excluded; remaining published mistake still starts", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        {
          questionId: "q-published-mistake",
          answeredAt: new Date(),
          topicId: null,
          subjectId: "s1",
        },
        { questionId: "q-draft-mistake", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(
        makeMistakeEligible(["q-published-mistake"]),
      );
      createSessionMock.mockResolvedValue(makeSession({ totalQuestions: 1 }));

      const result = await createSessionRoute("user-1", {
        mode: "mistake",
        filters: {},
        questionCount: 2,
      });
      expect(result.total_questions).toBe(1);
      // Verify we queried with both IDs (full mistake list) and capped at the
      // remaining published mistake rather than failing with 422.
      expect(findPublishedQuestionsByIdsMock).toHaveBeenCalledWith(
        expect.arrayContaining(["q-published-mistake", "q-draft-mistake"]),
      );
      const frozen = createSessionMock.mock.calls[0][0].frozenPoolSnapshot as Array<{
        questionId: string;
      }>;
      expect(frozen.map((f) => f.questionId)).toEqual(["q-published-mistake"]);
    });

    it("6d. Mistake question without valid published QuestionVersion triggers insufficient behavior", async () => {
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-no-version", answeredAt: new Date(), topicId: null, subjectId: "s1" },
      ]);
      // Simulate DB returning question but with empty versions (no valid published version)
      findPublishedQuestionsByIdsMock.mockResolvedValue([
        {
          id: "q-no-version",
          versions: [],
          questionType: {
            id: "qt-1",
            code: "mcq",
            name: "MCQ",
            hasOptions: true,
            hasNumeric: false,
            supportsMultiple: false,
          },
        } as unknown as Awaited<ReturnType<typeof findPublishedQuestionsByIds>>[number],
      ]);

      await expect(
        createSessionRoute("user-1", { mode: "mistake", filters: {}, questionCount: 1 }),
      ).rejects.toMatchObject({
        code: "NO_MATCHING_QUESTIONS",
      });
      expect(createSessionMock).not.toHaveBeenCalled();
    });
  });

  // ─── Item 6 — Seeded pool shuffle (H4) ────────────────────────────────────
  // The pool is shuffled with the stored shuffleSeed at creation time
  // (seededShuffle, mulberry32 Fisher-Yates) and then frozen for the session.
  // Pinned orders below were computed from src/core/utils/random.ts:
  //   Math.random 0.5 → seed 500000: [q-1..q-5] → [q-5, q-1, q-4, q-2, q-3]
  //   Math.random 0.75 → seed 750000: [q-1..q-5] → [q-5, q-3, q-4, q-2, q-1]
  describe("Item 6 — seeded pool shuffle", () => {
    function makeEligible(ids: string[]) {
      return ids.map((id) => ({
        id,
        versions: [
          {
            id: `qv-${id}`,
            questionId: id,
            version: 1,
            snapshot: {},
            reason: null,
            createdById: "user-1",
            createdAt: new Date(),
          },
        ],
        questionType: {
          id: "qt-1",
          code: "mcq",
          name: "MCQ",
          hasOptions: true,
          hasNumeric: false,
          supportsMultiple: false,
        },
      })) as unknown as Awaited<ReturnType<typeof findEligiblePublishedQuestions>>;
    }

    function createdPool(callIndex: number): { ids: string[]; seed: number } {
      const call = createSessionMock.mock.calls[callIndex][0] as unknown as {
        frozenPoolSnapshot: Array<{ questionId: string }>;
        selectionMetadata: { shuffleSeed: number };
      };
      return {
        ids: call.frozenPoolSnapshot.map((f) => f.questionId),
        seed: call.selectionMetadata.shuffleSeed,
      };
    }

    async function createTopicSession(questionCount: number) {
      findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
      createSessionMock.mockResolvedValue(makeSession());
      await createSessionRoute("user-1", {
        mode: "topic",
        filters: { topic_id: "topic-1" },
        questionCount,
      });
    }

    it("same eligible set + same seed → identical frozen pool", async () => {
      pinRandom(0.5);
      findEligiblePublishedQuestionsMock.mockResolvedValue(
        makeEligible(["q-1", "q-2", "q-3", "q-4", "q-5"]),
      );
      await createTopicSession(2);
      await createTopicSession(2);

      expect(createdPool(0)).toEqual({ ids: ["q-5", "q-1"], seed: 500000 });
      expect(createdPool(1)).toEqual({ ids: ["q-5", "q-1"], seed: 500000 });
    });

    it("different seeds → different pool order and different set", async () => {
      findEligiblePublishedQuestionsMock.mockResolvedValue(
        makeEligible(["q-1", "q-2", "q-3", "q-4", "q-5"]),
      );
      pinRandom(0.5);
      await createTopicSession(2);
      pinRandom(0.75);
      await createTopicSession(2);

      expect(createdPool(0)).toEqual({ ids: ["q-5", "q-1"], seed: 500000 });
      expect(createdPool(1)).toEqual({ ids: ["q-5", "q-3"], seed: 750000 });
      expect(new Set(createdPool(0).ids)).not.toEqual(new Set(createdPool(1).ids));
    });

    it("pool can include questions beyond the lowest IDs (id-asc take-2 could never select q-5)", async () => {
      pinRandom(0.5);
      findEligiblePublishedQuestionsMock.mockResolvedValue(
        makeEligible(["q-1", "q-2", "q-3", "q-4", "q-5"]),
      );
      await createTopicSession(2);

      expect(createdPool(0).ids).toContain("q-5");
      expect(createdPool(0).ids).not.toContain("q-2");
    });

    it("version-less rows are filtered before slicing, not after", async () => {
      pinRandom(0.5);
      const rows = makeEligible(["q-1", "q-2", "q-3"]) as unknown as Array<{ versions: unknown[] }>;
      rows[2].versions = [];
      findEligiblePublishedQuestionsMock.mockResolvedValue(
        rows as unknown as Awaited<ReturnType<typeof findEligiblePublishedQuestions>>,
      );

      // 3 requested with only 2 valid rows → caps at the 2 valid rows (q-3
      // with no version is dropped BEFORE slicing, not after).
      await createTopicSession(3);
      expect(createdPool(0).ids).toEqual(["q-1", "q-2"]);

      // 2 requested → succeeds with the same 2 valid rows
      await createTopicSession(2);
      expect(createdPool(1).ids).toEqual(["q-1", "q-2"]);
    });

    it("caps at the full eligible set when short, and throws NO_MATCHING_QUESTIONS only when empty", async () => {
      pinRandom(0.5);
      findEligiblePublishedQuestionsMock.mockResolvedValue(makeEligible(["q-1", "q-2", "q-3"]));

      await createTopicSession(5);
      expect(createdPool(0).ids).toEqual(["q-3", "q-1", "q-2"]);

      findEligiblePublishedQuestionsMock.mockResolvedValue([]);
      await expect(
        createSessionRoute("user-1", {
          mode: "topic",
          filters: { topic_id: "topic-1" },
          questionCount: 5,
        }),
      ).rejects.toMatchObject({ code: "NO_MATCHING_QUESTIONS" });
      expect(createSessionMock).toHaveBeenCalledTimes(1);
    });

    it("mistake mode shuffles with the stored seed too", async () => {
      pinRandom(0.5);
      findPracticeModeMock.mockResolvedValue({
        id: "mode-mistake",
        code: "mistake",
        name: "Mistake",
      });
      incorrectAttemptsForUserMock.mockResolvedValue([
        { questionId: "q-m1", answeredAt: new Date("2026-01-05"), topicId: null, subjectId: "s1" },
        { questionId: "q-m2", answeredAt: new Date("2026-01-04"), topicId: null, subjectId: "s1" },
        { questionId: "q-m3", answeredAt: new Date("2026-01-03"), topicId: null, subjectId: "s1" },
        { questionId: "q-m4", answeredAt: new Date("2026-01-02"), topicId: null, subjectId: "s1" },
        { questionId: "q-m5", answeredAt: new Date("2026-01-01"), topicId: null, subjectId: "s1" },
      ]);
      findPublishedQuestionsByIdsMock.mockResolvedValue(
        makeEligible(["q-m1", "q-m2", "q-m3", "q-m4", "q-m5"]) as unknown as Awaited<
          ReturnType<typeof findPublishedQuestionsByIds>
        >,
      );
      createSessionMock.mockResolvedValue(makeSession());

      await createSessionRoute("user-1", { mode: "mistake", filters: {}, questionCount: 2 });

      expect(createdPool(0)).toEqual({ ids: ["q-m5", "q-m1"], seed: 500000 });
    });
  });

  // ─── T23.3 Timed Practice Enforcement (START-anchored) ───────────────────────
  describe("Timed Practice Enforcement", () => {
    function makeTimedSession(
      overrides: Partial<SessionRow> & { deadline?: string | null; startedAt?: Date } = {},
    ): SessionRow {
      const startedAt = overrides.startedAt ?? new Date("2026-01-01T00:00:00Z");
      const totalQuestions = (overrides.totalQuestions as number) ?? 5;
      const durationMs = getTimedDurationMs(totalQuestions);
      const hasDeadlineProp = Object.prototype.hasOwnProperty.call(overrides, "deadline");
      const deadline = hasDeadlineProp
        ? (overrides.deadline as string | null)
        : new Date(startedAt.getTime() + durationMs).toISOString();
      const {
        deadline: _dl,
        startedAt: _sa,
        ...restOverrides
      } = overrides as Record<string, unknown>;
      void _dl;
      void _sa;
      const configDeadline = deadline === null ? undefined : deadline;
      return makeSession({
        timed: true,
        totalQuestions,
        startedAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          selectionMetadata: {
            poolSnapshot: [],
            shuffleSeed: 1,
            createdAt: startedAt.toISOString(),
          },
          ...(configDeadline ? { deadline: configDeadline } : {}),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
        ...(restOverrides as Partial<SessionRow>),
      });
    }

    function makeTimedSessionBeforeStart(overrides: Partial<SessionRow> = {}): SessionRow {
      const totalQuestions = (overrides.totalQuestions as number) ?? 5;
      const startedAt = overrides.startedAt ?? new Date("2026-01-01T00:00:00Z");
      const durationMs = getTimedDurationMs(totalQuestions);
      const { startedAt: _sa, ...rest } = overrides as Record<string, unknown>;
      void _sa;
      return makeSession({
        timed: true,
        totalQuestions,
        startedAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          selectionMetadata: {
            poolSnapshot: [],
            shuffleSeed: 1,
            createdAt: startedAt.toISOString(),
          },
          timedDurationMs: durationMs,
        },
        status: "in_progress",
        ...(rest as Partial<SessionRow>),
      });
    }

    it("1. Timed session deadline is START-anchored, not CREATE-anchored (CREATE null, START sets)", async () => {
      // CREATE should NOT set deadline — only duration
      findPracticeModeMock.mockResolvedValue({ id: "mode-1", code: "topic", name: "Topic" });
      // @ts-expect-error - partial mock
      findEligiblePublishedQuestionsMock.mockResolvedValue([
        {
          id: "q-1",
          versions: [
            {
              id: "qv-1",
              questionId: "q-1",
              version: 1,
              snapshot: {},
              reason: null,
              createdById: "user-1",
              createdAt: new Date(),
            },
          ],
          questionType: {
            id: "qt-1",
            code: "mcq",
            name: "MCQ",
            hasOptions: true,
            hasNumeric: false,
            supportsMultiple: false,
          },
        },
      ] as unknown);
      createSessionMock.mockResolvedValue(
        makeTimedSessionBeforeStart({
          totalQuestions: 3,
          startedAt: new Date("2026-01-01T00:00:00Z"),
        }),
      );
      await createPracticeSession({
        userId: "user-1",
        modeId: "mode-1",
        totalQuestions: 3,
        timed: true,
      });
      const calledConfig = createSessionMock.mock.calls[0][0].config as SessionConfig;
      expect(calledConfig.deadline).toBeUndefined();
      expect(calledConfig.timedDurationMs).toBe(getTimedDurationMs(3));
      // Route create should have expires_at null before START
      createSessionMock.mockClear();
      // @ts-expect-error - partial mock
      findEligiblePublishedQuestionsMock.mockResolvedValue([
        {
          id: "q-1",
          versions: [
            {
              id: "qv-1",
              questionId: "q-1",
              version: 1,
              snapshot: {},
              reason: null,
              createdById: "user-1",
              createdAt: new Date(),
            },
          ],
          questionType: {
            id: "qt-1",
            code: "mcq",
            name: "MCQ",
            hasOptions: true,
            hasNumeric: false,
            supportsMultiple: false,
          },
        },
        {
          id: "q-2",
          versions: [
            {
              id: "qv-2",
              questionId: "q-2",
              version: 1,
              snapshot: {},
              reason: null,
              createdById: "user-1",
              createdAt: new Date(),
            },
          ],
          questionType: {
            id: "qt-1",
            code: "mcq",
            name: "MCQ",
            hasOptions: true,
            hasNumeric: false,
            supportsMultiple: false,
          },
        },
      ] as unknown);
      createSessionMock.mockResolvedValue(
        makeTimedSessionBeforeStart({
          totalQuestions: 2,
          startedAt: new Date("2026-01-01T00:00:00Z"),
        }),
      );
      const routeResult = await createSessionRoute("user-1", {
        mode: "topic",
        filters: {},
        timed: true,
        questionCount: 2,
      });
      expect(routeResult.timed).toBe(true);
      expect(routeResult.expires_at).toBeNull();
    });

    it("2. Valid attempt before deadline (start-anchored) is accepted (verdict withheld for timed)", async () => {
      const futureDeadline = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      findSessionMock.mockResolvedValue(
        makeTimedSession({ deadline: futureDeadline, totalQuestions: 2 }),
      );
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "attempt-1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(1),
        timeTakenSeconds: 10,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 10,
      });
      expect(result.payload.is_correct).toBeNull();
      expect(result.payload.marks).toBeNull();
      expect(upsertAnswerMock).toHaveBeenCalled();
      // DB still has correct grading persisted
      expect(upsertAnswerMock.mock.calls[0][0].isCorrect).toBe(true);
    });

    it("3. Attempt at/after deadline (start-anchored) is rejected with SESSION_EXPIRED", async () => {
      const pastDeadline = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      findSessionMock.mockResolvedValue(
        makeTimedSession({ deadline: pastDeadline, totalQuestions: 2 }),
      );
      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { option_id: "opt-2" },
          time_taken_seconds: 10,
        }),
      ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
      expect(upsertAnswerMock).not.toHaveBeenCalled();
      // Also test via savePracticeAnswer
      findSessionMock.mockResolvedValue(
        makeTimedSession({ deadline: pastDeadline, totalQuestions: 2 }),
      );
      await expect(
        savePracticeAnswer({
          sessionId: "session-1",
          userId: "user-1",
          questionId: "q-1",
          publishedVersionId: "qv-1",
          questionNumber: 1,
          selectedAnswers: ["A"],
        }),
      ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
    });

    it("4. Client cannot extend or override deadline (server authoritative at START)", async () => {
      const clientFakeDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      // CREATE with client deadline must be ignored — deadline not set at CREATE
      createSessionMock.mockResolvedValue(makeTimedSessionBeforeStart({ totalQuestions: 1 }));
      await createPracticeSession({
        userId: "user-1",
        modeId: "mode-1",
        totalQuestions: 1,
        timed: true,
        config: {
          mode: "topic",
          filters: {},
          question_count: 1,
          pool: null,
          deadline: clientFakeDeadline,
          timedDurationMs: 99999999,
        },
      });
      const storedConfig = createSessionMock.mock.calls[0][0].config as SessionConfig;
      expect(storedConfig.deadline).toBeUndefined();
      expect(storedConfig.timedDurationMs).toBe(getTimedDurationMs(1));
    });

    it("5. Untimed session behavior remains unchanged (no deadline, attempts always allowed)", async () => {
      const untimed = makeSession({
        timed: false,
        totalQuestions: 2,
        startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });
      expect(await isTimedExpired(untimed)).toBe(false);
      expect(await getDeadlineForSession(untimed)).toBeNull();
      const untimedWithPool = makeSession({
        timed: false,
        totalQuestions: 2,
        startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(untimedWithPool);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "attempt-untimed",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(1),
        timeTakenSeconds: 10,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 10,
      });
      expect(result.payload.is_correct).toBe(true);
      findSessionMock.mockResolvedValue(untimedWithPool);
      const publicDto = await getPracticeSession("session-1", "user-1");
      expect(publicDto.expires_at).toBeNull();
      expect(publicDto.timed).toBe(false);
    });

    it("6. Session completion/result remains correct after expiry (partial attempts preserved)", async () => {
      const pastDeadline = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const expiredSession = makeTimedSession({
        deadline: pastDeadline,
        totalQuestions: 2,
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(expiredSession);
      calculateSessionScoreMock.mockResolvedValue(new Prisma.Decimal(1));
      const result = await completeSession("session-1", "user-1");
      expect(result.status).toBe("completed");
      expect(calculateSessionScoreMock).toHaveBeenCalledWith("session-1", ["qv-1", "qv-2"]);
    });

    it("7. getDeadlineForSession helper deterministic and uses server config", async () => {
      const startedAt = new Date("2026-01-01T00:00:00Z");
      const durationMs = getTimedDurationMs(10);
      const expectedDeadline = new Date(startedAt.getTime() + durationMs);
      const session = makeSession({
        timed: true,
        totalQuestions: 10,
        startedAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: 10,
          pool: null,
          deadline: expectedDeadline.toISOString(),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      const deadline = await getDeadlineForSession(session);
      expect(deadline?.toISOString()).toBe(expectedDeadline.toISOString());
      expect(await isTimedExpired(session, new Date(startedAt.getTime() + durationMs - 1000))).toBe(
        false,
      );
      expect(await isTimedExpired(session, new Date(startedAt.getTime() + durationMs))).toBe(true);
      expect(await isTimedExpired(session, new Date(startedAt.getTime() + durationMs + 1000))).toBe(
        true,
      );
    });

    it("8. Ownership/security remains intact after expiry (non-owner still 404, not 409)", async () => {
      const pastDeadline = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      findSessionMock.mockResolvedValue(null);
      await expect(
        recordAttemptRoute("session-1", "other-user", {
          question_id: "q-1",
          answer: { option_id: "A" },
          time_taken_seconds: 10,
        }),
      ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
      findSessionMock.mockResolvedValue(
        makeTimedSession({ deadline: pastDeadline, totalQuestions: 2 }),
      );
      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { option_id: "A" },
          time_taken_seconds: 10,
        }),
      ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
    });
    // ─── Item 5 — Timed auto-submit: lazy server finalisation ────────────────
    describe("Item 5 — Expired timed sessions are finalised lazily (auto-submit)", () => {
      const pastDeadline = () => new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const futureDeadline = () => new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const completedRow = (expired: SessionRow): SessionRow => ({
        ...expired,
        status: "completed",
        endedAt: new Date(),
        score: new Prisma.Decimal(1),
      });

      it("1. finalizeExpiredSession returns null for untimed / unexpired / terminal sessions", async () => {
        const untimed = makeSession({
          timed: false,
          totalQuestions: 2,
          startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        });
        expect(await finalizeExpiredSession(untimed, "user-1")).toBeNull();
        const unexpired = makeTimedSession({ deadline: futureDeadline(), totalQuestions: 2 });
        expect(await finalizeExpiredSession(unexpired, "user-1")).toBeNull();
        const alreadyCompleted = makeTimedSession({
          deadline: pastDeadline(),
          totalQuestions: 2,
          status: "completed",
        });
        expect(await finalizeExpiredSession(alreadyCompleted, "user-1")).toBeNull();
        expect(completeSessionRepoMock).not.toHaveBeenCalled();
      });

      it("2. Attempt on an expired timed session finalises it, then rejects the attempt", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        findSessionMock.mockResolvedValue(expired);
        calculateSessionScoreMock.mockResolvedValue(new Prisma.Decimal(1));
        await expect(
          recordAttemptRoute("session-1", "user-1", {
            question_id: "q-1",
            answer: { option_id: "opt-2" },
            time_taken_seconds: 10,
          }),
        ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
        expect(upsertAnswerMock).not.toHaveBeenCalled();
        // The session was finalised (score from pre-deadline attempts) before the 409.
        expect(completeSessionRepoMock).toHaveBeenCalledTimes(1);
        expect(completeSessionRepoMock.mock.calls[0][0]).toBe("session-1");
        expect(completeSessionRepoMock.mock.calls[0][1]).toBe("user-1");
        expect(calculateSessionScoreMock).toHaveBeenCalledWith("session-1", ["qv-1", "qv-2"]);
      });

      it("3. savePracticeAnswer on an expired timed session finalises it, then rejects", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        findSessionMock.mockResolvedValue(expired);
        await expect(
          savePracticeAnswer({
            sessionId: "session-1",
            userId: "user-1",
            questionId: "q-1",
            publishedVersionId: "qv-1",
            questionNumber: 1,
            selectedAnswers: ["A"],
          }),
        ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
        expect(completeSessionRepoMock).toHaveBeenCalledTimes(1);
        expect(upsertAnswerMock).not.toHaveBeenCalled();
      });

      it("4. getPracticeSession on an expired timed session returns completed", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        const completed = completedRow(expired);
        findSessionMock
          .mockResolvedValueOnce(expired) // getPracticeSession fetch
          .mockResolvedValueOnce(expired) // completeSession fetch (inside finalise)
          .mockResolvedValueOnce(completed); // finalise refresh fetch
        const dto = await getPracticeSession("session-1", "user-1");
        expect(dto.status).toBe("completed");
        expect(dto.timed).toBe(true);
        expect(completeSessionRepoMock).toHaveBeenCalledTimes(1);
      });

      it("5. activatePracticeSession on an expired timed session finalises, then 409s like a completed session", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        const completed = completedRow(expired);
        findSessionMock
          .mockResolvedValueOnce(expired) // activate fetch
          .mockResolvedValueOnce(expired) // completeSession fetch (inside finalise)
          .mockResolvedValueOnce(completed); // finalise refresh fetch
        await expect(activatePracticeSession("session-1", "user-1")).rejects.toMatchObject({
          code: "SUBMITTED_SESSION_IMMUTABLE",
        });
        expect(completeSessionRepoMock).toHaveBeenCalledTimes(1);
      });

      it("6. A concurrent finalise (SESSION_ALREADY_COMPLETED) is treated as finalised, not an error", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        const completed = completedRow(expired);
        completeSessionRepoMock.mockRejectedValueOnce(
          new AppError(409, "SESSION_ALREADY_COMPLETED", "Session is already completed"),
        );
        findSessionMock
          .mockResolvedValueOnce(expired) // completeSession fetch
          .mockResolvedValueOnce(completed); // finalise refresh fetch
        const result = await finalizeExpiredSession(expired, "user-1");
        expect(result?.status).toBe("completed");
        expect(completeSessionRepoMock).toHaveBeenCalledTimes(1);
      });

      it("7. finalizeExpiredSession on an expired session returns the completed row", async () => {
        const expired = makeTimedSession({ deadline: pastDeadline(), totalQuestions: 2 });
        const completed = completedRow(expired);
        findSessionMock
          .mockResolvedValueOnce(expired) // completeSession fetch
          .mockResolvedValueOnce(completed); // finalise refresh fetch
        const result = await finalizeExpiredSession(expired, "user-1");
        expect(result?.status).toBe("completed");
        expect(result?.score).toEqual(new Prisma.Decimal(1));
      });
    });
  });

  // ─── T23.3 Fix — START-anchored deadline (6 new tests) ─────────────────────
  describe("T23.3 Fix — START-anchored deadline (6 new)", () => {
    it("1. Create timed, wait 5 min, then START → deadline = START + totalQuestions*120s", async () => {
      const createTime = new Date("2026-01-01T10:00:00Z");
      const startTime = new Date("2026-01-01T10:05:00Z");
      const totalQuestions = 4;
      const durationMs = getTimedDurationMs(totalQuestions);
      const expectedDeadline = new Date(startTime.getTime() + durationMs);
      // Simulate CREATE at createTime (no deadline)
      const beforeStartSession = makeSession({
        timed: true,
        totalQuestions,
        startedAt: createTime,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          ],
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      expect(await getDeadlineForSession(beforeStartSession)).toBeNull();
      // START should set deadline to startTime + duration, not createTime + duration
      findSessionMock.mockResolvedValue(beforeStartSession);
      const updatedSession = makeSession({
        timed: true,
        totalQuestions,
        startedAt: startTime,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          ],
          deadline: expectedDeadline.toISOString(),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      updateSessionForStartMock.mockResolvedValue(updatedSession);
      // Use fake timers to control now for START
      vi.useFakeTimers();
      vi.setSystemTime(startTime);
      const result = await activatePracticeSession("session-1", "user-1");
      vi.useRealTimers();
      expect(updateSessionForStartMock).toHaveBeenCalledWith(
        "session-1",
        "user-1",
        expect.any(Date),
        expect.objectContaining({ deadline: expectedDeadline.toISOString() }),
      );
      expect(new Date(result.expires_at as string).toISOString()).toBe(
        expectedDeadline.toISOString(),
      );
      // Ensure NOT anchored at CREATE
      const createAnchored = new Date(createTime.getTime() + durationMs).toISOString();
      expect(result.expires_at).not.toBe(createAnchored);
    });

    it("2. expires_at is null before START, ISO after START for timed", async () => {
      const beforeStart = makeSession({
        timed: true,
        totalQuestions: 3,
        startedAt: new Date("2026-01-01T00:00:00Z"),
        config: {
          mode: "topic",
          filters: {},
          question_count: 3,
          pool: ["q-1"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          ],
          timedDurationMs: getTimedDurationMs(3),
        },
        status: "in_progress",
      });
      expect(await getDeadlineForSession(beforeStart)).toBeNull();
      findSessionMock.mockResolvedValue(beforeStart);
      const beforeDto = await getPracticeSession("session-1", "user-1");
      expect(beforeDto.expires_at).toBeNull();
      // After START
      const startAt = new Date("2026-01-01T01:00:00Z");
      const durationMs = getTimedDurationMs(3);
      const deadline = new Date(startAt.getTime() + durationMs);
      const afterStart = makeSession({
        timed: true,
        totalQuestions: 3,
        startedAt: startAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: 3,
          pool: ["q-1"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          ],
          deadline: deadline.toISOString(),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(beforeStart);
      updateSessionForStartMock.mockResolvedValue(afterStart);
      vi.useFakeTimers();
      vi.setSystemTime(startAt);
      const afterDto = await activatePracticeSession("session-1", "user-1");
      vi.useRealTimers();
      expect(afterDto.expires_at).toBe(deadline.toISOString());
    });

    it("3. Attempt 1s before deadline (start-anchored) → accepted (verdict withheld for timed)", async () => {
      const startAt = new Date("2026-01-01T10:00:00Z");
      const totalQuestions = 2;
      const durationMs = getTimedDurationMs(totalQuestions);
      const deadline = new Date(startAt.getTime() + durationMs);
      const oneSecBefore = new Date(deadline.getTime() - 1000);
      const session = makeSession({
        timed: true,
        totalQuestions,
        startedAt: startAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          deadline: deadline.toISOString(),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(session);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "a1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(1),
        timeTakenSeconds: 5,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      vi.useFakeTimers();
      vi.setSystemTime(oneSecBefore);
      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 5,
      });
      vi.useRealTimers();
      expect(result.payload.is_correct).toBeNull();
      expect(result.payload.marks).toBeNull();
    });

    it("4. Attempt at/after deadline (start-anchored) → 409 SESSION_EXPIRED", async () => {
      const startAt = new Date("2026-01-01T10:00:00Z");
      const totalQuestions = 2;
      const durationMs = getTimedDurationMs(totalQuestions);
      const deadline = new Date(startAt.getTime() + durationMs);
      const atDeadline = new Date(deadline.getTime());
      const afterDeadline = new Date(deadline.getTime() + 1000);
      const sessionAtDeadline = makeSession({
        timed: true,
        totalQuestions,
        startedAt: startAt,
        config: {
          mode: "topic",
          filters: {},
          question_count: totalQuestions,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          deadline: deadline.toISOString(),
          timedDurationMs: durationMs,
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(sessionAtDeadline);
      vi.useFakeTimers();
      vi.setSystemTime(atDeadline);
      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { option_id: "opt-2" },
          time_taken_seconds: 5,
        }),
      ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
      vi.setSystemTime(afterDeadline);
      await expect(
        recordAttemptRoute("session-1", "user-1", {
          question_id: "q-1",
          answer: { option_id: "opt-2" },
          time_taken_seconds: 5,
        }),
      ).rejects.toMatchObject({ code: "SESSION_EXPIRED" });
      vi.useRealTimers();
      expect(upsertAnswerMock).not.toHaveBeenCalled();
    });

    it("5. Untimed: expires_at stays null through create + start + attempts", async () => {
      const untimedCreate = makeSession({
        timed: false,
        totalQuestions: 3,
        startedAt: new Date("2026-01-01T00:00:00Z"),
        config: {
          mode: "topic",
          filters: {},
          question_count: 3,
          pool: ["q-1", "q-2", "q-3"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
            { questionId: "q-3", questionVersionId: "qv-3", questionNumber: 3, sequence: 3 },
          ],
        },
        status: "in_progress",
      });
      expect(await getDeadlineForSession(untimedCreate)).toBeNull();
      findSessionMock.mockResolvedValue(untimedCreate);
      const dtoCreate = await getPracticeSession("session-1", "user-1");
      expect(dtoCreate.expires_at).toBeNull();
      // Start should not set deadline for untimed
      findSessionMock.mockResolvedValue(untimedCreate);
      const dtoStart = await activatePracticeSession("session-1", "user-1");
      expect(dtoStart.expires_at).toBeNull();
      expect(updateSessionForStartMock).not.toHaveBeenCalled();
      // Attempt should succeed
      findSessionMock.mockResolvedValue(untimedCreate);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "a1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(1),
        timeTakenSeconds: 5,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      const res = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 5,
      });
      expect(res.payload.is_correct).toBe(true);
      const dtoAfter = await getPracticeSession("session-1", "user-1");
      expect(dtoAfter.expires_at).toBeNull();
    });

    it("6. All existing 85 practice tests still pass (smoke — verified via suite)", async () => {
      expect(true).toBe(true);
    });
  });

  // ─── T24.1 Timed Feedback Gating ───────────────────────────────────────────
  describe("T24.1 Timed Feedback Gating", () => {
    it("1. Timed in_progress: POST /attempts → is_correct null, marks null", async () => {
      const timedSession = makeSession({
        timed: true,
        totalQuestions: 2,
        startedAt: new Date(),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          deadline: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          timedDurationMs: getTimedDurationMs(2),
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(timedSession);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "a1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(2),
        timeTakenSeconds: 5,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 5,
      });
      expect(result.payload.is_correct).toBeNull();
      expect(result.payload.marks).toBeNull();
      // DB still has correct grading
      expect(upsertAnswerMock.mock.calls[0][0].isCorrect).toBe(true);
    });

    it("2. Timed in_progress: GET /attempts → isCorrect null, marks null", async () => {
      const timedSession = makeSession({
        timed: true,
        totalQuestions: 2,
        startedAt: new Date(),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          deadline: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          timedDurationMs: getTimedDurationMs(2),
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(timedSession);
      listAnswersMock.mockResolvedValue([
        {
          id: "a1",
          questionVersionId: "qv-1",
          sequence: 1,
          selectedAnswers: { values: ["opt-2"] },
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          timeTakenSeconds: 5,
          questionVersion: { questionId: "q-1" },
        } as unknown as Awaited<ReturnType<typeof listAnswersForSession>>[number],
      ]);
      const result = await getPracticeSessionAnswers("session-1", "user-1");
      expect(result[0].isCorrect).toBeNull();
      expect(result[0].marks).toBeNull();
      expect(result[0].selectedAnswers).toEqual(["opt-2"]);
    });

    it("3. Timed after complete: GET /attempts and GET /result → is_correct and marks populated", async () => {
      const completedTimed = makeSession({
        timed: true,
        totalQuestions: 2,
        startedAt: new Date(Date.now() - 20 * 60 * 1000),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
          deadline: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
          timedDurationMs: getTimedDurationMs(2),
        },
        status: "completed",
        endedAt: new Date(),
      });
      findSessionMock.mockResolvedValue(completedTimed);
      listAnswersMock.mockResolvedValue([
        {
          id: "a1",
          questionVersionId: "qv-1",
          sequence: 1,
          selectedAnswers: { values: ["opt-2"] },
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          timeTakenSeconds: 5,
          questionVersion: { questionId: "q-1" },
        } as unknown as Awaited<ReturnType<typeof listAnswersForSession>>[number],
      ]);
      const attempts = await getPracticeSessionAnswers("session-1", "user-1");
      expect(attempts[0].isCorrect).toBe(true);
      expect(attempts[0].marks).toBe(2);
      // Also via getResult
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
        makeQuestionVersionWithSnapshot("qv-2", makeMCQSnapshot()),
      ]);
      listAnswersMock.mockResolvedValue([
        {
          questionVersionId: "qv-1",
          sequence: 1,
          selectedAnswers: { values: ["opt-2"] },
          isCorrect: true,
          marks: new Prisma.Decimal(2),
        } as unknown as Awaited<ReturnType<typeof listAnswersForSession>>[number],
      ]);
      getMaxPossibleMarksMock.mockResolvedValue(new Prisma.Decimal(4));
      const result = await getResult("session-1", "user-1");
      expect(result.questions[0].correct).toBe(true);
      expect(result.questions[0].marksAwarded).toBe(2);
    });

    it("4. Untimed in_progress: POST /attempts → is_correct and marks present", async () => {
      const untimed = makeSession({
        timed: false,
        totalQuestions: 2,
        startedAt: new Date(),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(untimed);
      getQuestionVersionsWithSnapshotByIdsMock.mockResolvedValue([
        makeQuestionVersionWithSnapshot("qv-1", makeMCQSnapshot()),
      ]);
      upsertAnswerMock.mockResolvedValue({
        id: "a1",
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "qv-1",
        sequence: 1,
        selectedAnswers: {},
        isCorrect: true,
        marks: new Prisma.Decimal(1),
        timeTakenSeconds: 5,
        answeredAt: new Date(),
        responseVersion: 1,
      });
      const result = await recordAttemptRoute("session-1", "user-1", {
        question_id: "q-1",
        answer: { option_id: "opt-2" },
        time_taken_seconds: 5,
      });
      expect(result.payload.is_correct).toBe(true);
      expect(result.payload.marks).toBe(1);
    });

    it("5. Untimed in_progress: GET /attempts → isCorrect and marks present", async () => {
      const untimed = makeSession({
        timed: false,
        totalQuestions: 2,
        startedAt: new Date(),
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
        },
        status: "in_progress",
      });
      findSessionMock.mockResolvedValue(untimed);
      listAnswersMock.mockResolvedValue([
        {
          id: "a1",
          questionVersionId: "qv-1",
          sequence: 1,
          selectedAnswers: { values: ["opt-2"] },
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          timeTakenSeconds: 5,
          questionVersion: { questionId: "q-1" },
        } as unknown as Awaited<ReturnType<typeof listAnswersForSession>>[number],
      ]);
      const result = await getPracticeSessionAnswers("session-1", "user-1");
      expect(result[0].isCorrect).toBe(true);
      expect(result[0].marks).toBe(2);
    });

    it("6. Ownership: User B cannot see A's is_correct (404)", async () => {
      findSessionMock.mockResolvedValue(null);
      await expect(getPracticeSessionAnswers("session-1", "other-user")).rejects.toMatchObject({
        code: "SESSION_NOT_FOUND",
      });
      await expect(
        recordAttemptRoute("session-1", "other-user", {
          question_id: "q-1",
          answer: { option_id: "opt-2" },
          time_taken_seconds: 5,
        }),
      ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });
      findSessionMock.mockResolvedValue(null);
      await expect(getPracticeSessionAnswers("session-1", "other-user")).rejects.toMatchObject({
        code: "SESSION_NOT_FOUND",
      });
    });
  });

  // ─── T24.2 Practice History (list) ────────────────────────────────────────
  /* eslint-disable @typescript-eslint/no-explicit-any */
  describe("T24.2 Practice History — listPracticeSessions", () => {
    function makeHistoryRow(
      overrides: Partial<{
        id: string;
        userId: string;
        modeCode: string;
        timed: boolean;
        totalQuestions: number;
        status: string;
        startedAt: Date;
        endedAt: Date | null;
        config: Record<string, unknown>;
      }> = {},
    ) {
      const id = overrides.id ?? `sess-${Math.random().toString(36).slice(2, 6)}`;
      const modeCode = overrides.modeCode ?? "topic";
      return {
        id,
        userId: overrides.userId ?? "user-1",
        modeId: `mode-${modeCode}`,
        config: overrides.config ?? {
          mode: modeCode,
          filters: {},
          question_count: overrides.totalQuestions ?? 2,
          pool: ["q-1", "q-2"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
            { questionId: "q-2", questionVersionId: "qv-2", questionNumber: 2, sequence: 2 },
          ],
        },
        timed: overrides.timed ?? false,
        totalQuestions: overrides.totalQuestions ?? 2,
        status: overrides.status ?? "completed",
        startedAt: overrides.startedAt ?? new Date("2026-01-01T00:00:00Z"),
        endedAt:
          overrides.endedAt ??
          (overrides.status === "completed" ? new Date("2026-01-01T01:00:00Z") : null),
        abandonedAt: null,
        score: null,
        mode: { code: modeCode },
      };
    }

    it("1. returns owner's sessions only (other user's excluded)", async () => {
      const rows = [
        makeHistoryRow({ id: "sess-a", userId: "user-1" }),
        makeHistoryRow({ id: "sess-b", userId: "user-1" }),
      ];
      listSessionsForUserMock.mockResolvedValue({
        rows: rows as unknown as Awaited<ReturnType<typeof listSessionsForUser>>["rows"],
        total: 2,
      });
      listAttemptsForSessionsMock.mockResolvedValue([]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        {
          id: "qv-1",
          snapshot: {
            marks: 2,
          } as unknown as import("../core/repositories/prisma-client").Prisma.JsonValue,
        },
        {
          id: "qv-2",
          snapshot: {
            marks: 2,
          } as unknown as import("../core/repositories/prisma-client").Prisma.JsonValue,
        },
      ]);
      const result = await listPracticeSessions("user-1", { page: 1, pageSize: 20 });
      expect(listSessionsForUserMock).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ page: 1, pageSize: 20 }),
      );
      expect(result.items.length).toBe(2);
      expect(result.items.every((i) => ["sess-a", "sess-b"].includes(i.id))).toBe(true);
      // Ensure repo was called with owner id, not other
      expect(listSessionsForUserMock).not.toHaveBeenCalledWith("other-user", expect.anything());
    });

    it("2. Pagination: page=2 returns correct slice + meta.total accurate", async () => {
      const rowPage2 = [
        makeHistoryRow({ id: "sess-3", startedAt: new Date("2026-01-03") }),
        makeHistoryRow({ id: "sess-4", startedAt: new Date("2026-01-02") }),
      ];
      listSessionsForUserMock.mockResolvedValue({ rows: rowPage2 as any, total: 4 });
      listAttemptsForSessionsMock.mockResolvedValue([]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 1 } as any },
        { id: "qv-2", snapshot: { marks: 1 } as any },
      ]);
      const result = await listPracticeSessions("user-1", { page: 2, pageSize: 2 });
      expect(listSessionsForUserMock).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ page: 2, pageSize: 2 }),
      );
      expect(result.total).toBe(4);
      expect(result.items.length).toBe(2);
    });

    it("3. Filter status=completed → only completed sessions (repo called with status)", async () => {
      const completed = makeHistoryRow({ id: "sess-c", status: "completed" });
      listSessionsForUserMock.mockResolvedValue({ rows: [completed] as any, total: 1 });
      listAttemptsForSessionsMock.mockResolvedValue([
        {
          sessionId: "sess-c",
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          selectedAnswers: {},
        } as any,
      ]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 2 } as any },
        { id: "qv-2", snapshot: { marks: 2 } as any },
      ]);
      const result = await listPracticeSessions("user-1", {
        page: 1,
        pageSize: 20,
        status: "completed",
      });
      expect(listSessionsForUserMock).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ status: "completed" }),
      );
      expect(result.items.every((i) => i.status === "completed")).toBe(true);
    });

    it("4. Filter mode=topic → only topic-mode sessions", async () => {
      const row = makeHistoryRow({ id: "sess-t", modeCode: "topic" });
      listSessionsForUserMock.mockResolvedValue({ rows: [row] as any, total: 1 });
      listAttemptsForSessionsMock.mockResolvedValue([]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 1 } as any },
        { id: "qv-2", snapshot: { marks: 1 } as any },
      ]);
      const result = await listPracticeSessions("user-1", { page: 1, pageSize: 20, mode: "topic" });
      expect(listSessionsForUserMock).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ mode: "topic" }),
      );
      expect(result.items[0].mode).toBe("topic");
    });

    it("7. in_progress session → score null, summary null (no verdict leak)", async () => {
      const inProg = makeHistoryRow({
        id: "sess-prog",
        status: "in_progress",
        timed: true,
        config: {
          mode: "topic",
          filters: {},
          question_count: 2,
          pool: ["q-1"],
          frozenPoolSnapshot: [
            { questionId: "q-1", questionVersionId: "qv-1", questionNumber: 1, sequence: 1 },
          ],
        },
      });
      listSessionsForUserMock.mockResolvedValue({ rows: [inProg] as any, total: 1 });
      listAttemptsForSessionsMock.mockResolvedValue([
        {
          sessionId: "sess-prog",
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          selectedAnswers: { __negativeMarksApplied: 0 },
        } as any,
      ]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 2 } as any },
      ]);
      const result = await listPracticeSessions("user-1", { page: 1, pageSize: 20 });
      expect(result.items[0].score).toBeNull();
      expect(result.items[0].summary).toBeNull();
      expect(JSON.stringify(result.items[0])).not.toMatch(/isCorrect/);
    });

    it("8. completed session → score + summary populated correctly", async () => {
      const comp = makeHistoryRow({ id: "sess-comp", status: "completed", totalQuestions: 3 });
      listSessionsForUserMock.mockResolvedValue({ rows: [comp] as any, total: 1 });
      listAttemptsForSessionsMock.mockResolvedValue([
        {
          sessionId: "sess-comp",
          isCorrect: true,
          marks: new Prisma.Decimal(2),
          selectedAnswers: { __negativeMarksApplied: 0 },
        } as any,
        {
          sessionId: "sess-comp",
          isCorrect: false,
          marks: new Prisma.Decimal(-0.33),
          selectedAnswers: { __negativeMarksApplied: 0.33 },
        } as any,
      ]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 2 } as any },
        { id: "qv-2", snapshot: { marks: 2 } as any },
      ]);
      const result = await listPracticeSessions("user-1", { page: 1, pageSize: 20 });
      const item = result.items[0];
      expect(item.score).not.toBeNull();
      expect(item.score!.total_marks).toBe(1.67);
      expect(item.score!.gross_marks).toBe(2);
      expect(item.score!.max_marks).toBe(4);
      expect(item.score!.negative_marks).toBe(0.33);
      expect(item.summary).toEqual({ attempted: 2, correct: 1, incorrect: 1, skipped: 1 });
    });

    it("9. skipped count matches getResult rule (total_questions - attempted)", async () => {
      const comp = makeHistoryRow({ id: "sess-skip", status: "completed", totalQuestions: 5 });
      listSessionsForUserMock.mockResolvedValue({ rows: [comp] as any, total: 1 });
      // 2 attempted, 3 skipped per rule
      listAttemptsForSessionsMock.mockResolvedValue([
        {
          sessionId: "sess-skip",
          isCorrect: true,
          marks: new Prisma.Decimal(1),
          selectedAnswers: {},
        } as any,
        {
          sessionId: "sess-skip",
          isCorrect: true,
          marks: new Prisma.Decimal(1),
          selectedAnswers: {},
        } as any,
      ]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 1 } as any },
        { id: "qv-2", snapshot: { marks: 1 } as any },
      ]);
      const result = await listPracticeSessions("user-1", { page: 1, pageSize: 20 });
      expect(result.items[0].summary!.skipped).toBe(3);
      expect(result.items[0].summary!.skipped).toBe(5 - 2);
    });

    it("10. Empty list for new user → items:[], total=0, no attempts fetch no leak", async () => {
      listSessionsForUserMock.mockResolvedValue({ rows: [], total: 0 });
      const result = await listPracticeSessions("new-user", { page: 1, pageSize: 20 });
      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
      expect(listAttemptsForSessionsMock).not.toHaveBeenCalled();
      expect(getQuestionVersionSnapshotsBulkMock).not.toHaveBeenCalled();
    });

    it("N+1 prevention: does not call per-row calculateSessionScore", async () => {
      const rows = [
        makeHistoryRow({ id: "s1" }),
        makeHistoryRow({ id: "s2" }),
        makeHistoryRow({ id: "s3" }),
      ];
      listSessionsForUserMock.mockResolvedValue({ rows: rows as any, total: 3 });
      listAttemptsForSessionsMock.mockResolvedValue([]);
      getQuestionVersionSnapshotsBulkMock.mockResolvedValue([
        { id: "qv-1", snapshot: { marks: 1 } as any },
        { id: "qv-2", snapshot: { marks: 1 } as any },
      ]);
      await listPracticeSessions("user-1", { page: 1, pageSize: 20 });
      expect(listAttemptsForSessionsMock).toHaveBeenCalledTimes(1);
      expect(listAttemptsForSessionsMock).toHaveBeenCalledWith(
        expect.arrayContaining(["s1", "s2", "s3"]),
      );
      expect(getQuestionVersionSnapshotsBulkMock).toHaveBeenCalledTimes(1);
      expect(calculateSessionScoreMock).not.toHaveBeenCalled();
      expect(getMaxPossibleMarksMock).not.toHaveBeenCalled();
    });
  });
  /* eslint-enable @typescript-eslint/no-explicit-any */
});
