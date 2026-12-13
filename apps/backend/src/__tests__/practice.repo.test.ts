import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../core/repositories/prisma-client";

const db = vi.hoisted(() => ({
  practiceSession: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  attempt: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
  },
  question: { findMany: vi.fn() },
  questionVersion: { findMany: vi.fn() },
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
}));
vi.mock("../core/repositories/prisma", () => ({ prisma: db }));
import {
  createSession,
  findSessionByIdAndOwner,
  updateSessionStatus,
  upsertAnswer,
  listAnswersForSession,
  parseSessionConfig,
  getQuestionVersionsByIds,
  getMaxPossibleMarks,
  findEligiblePublishedQuestions,
  findPublishedQuestionsByIds,
  listPriorAttemptFactsForQuestion,
  listPriorAttemptFactsForQuestions,
} from "../core/repositories/practice.repo";

const input = {
  sessionId: "session-1",
  userId: "user-1",
  questionId: "question-1",
  questionVersionId: "version-1",
  sequence: 1,
  selectedAnswers: ["A"],
  answerState: "answered",
  markedForReview: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (callback: (tx: typeof db) => Promise<unknown>) =>
    callback(db),
  );
  db.practiceSession.findFirst.mockResolvedValue({ status: "in_progress" });
  db.$queryRaw.mockResolvedValue([{ status: "in_progress" }]);
});

describe("Practice repository compatibility", () => {
  it("creates a session with supplied status and metadata", async () => {
    const config = {
      mode: "default",
      filters: { year: 2099 },
      question_count: 1,
      pool: ["question-1"],
    };
    const frozenPoolSnapshot = { questionVersionIds: ["version-1"] };
    const selectionMetadata = { paperNumber: 1 };
    db.practiceSession.create.mockResolvedValue({ id: "session-1" });
    expect(
      await createSession({
        userId: "user-1",
        modeId: "mode-1",
        config,
        timed: false,
        totalQuestions: 1,
        status: "pending",
        frozenPoolSnapshot,
        selectionMetadata,
      }),
    ).toEqual({ id: "session-1" });
    expect(db.practiceSession.create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        modeId: "mode-1",
        config: { ...config, frozenPoolSnapshot, selectionMetadata },
        timed: false,
        totalQuestions: 1,
        status: "pending",
      },
    });
  });

  it("looks up sessions with both id and owner", async () => {
    db.practiceSession.findFirst.mockResolvedValue(null);
    expect(await findSessionByIdAndOwner("session-1", "other-user")).toBeNull();
    expect(db.practiceSession.findFirst).toHaveBeenCalledWith({
      where: { id: "session-1", userId: "other-user" },
    });
  });

  it("updates status without dropping the owner filter", async () => {
    await updateSessionStatus("session-1", "active", "user-1");
    expect(db.practiceSession.update).toHaveBeenCalledWith({
      where: { id: "session-1", userId: "user-1" },
      data: { status: "active" },
    });
  });

  it("creates an answer bound to the supplied version inside a transaction", async () => {
    db.attempt.findUnique.mockResolvedValue(null);
    db.attempt.upsert.mockResolvedValue({ id: "answer-1" });
    expect(await upsertAnswer(input)).toEqual({ id: "answer-1" });
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function));
    // Status is re-read under a FOR SHARE row lock, scoped to id + owner.
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    const [sqlParts, ...params] = db.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(sqlParts.join("?")).toMatch(/FOR SHARE/);
    expect(params).toEqual(["session-1", "user-1"]);
    expect(db.attempt.upsert).toHaveBeenCalledWith({
      where: {
        sessionId_questionVersionId: { sessionId: "session-1", questionVersionId: "version-1" },
      },
      update: {
        sequence: 1,
        selectedAnswers: {
          values: ["A"],
          __answerState: "answered",
          __markedForReview: true,
          __draft: false,
        },
        answeredAt: expect.any(Date),
      },
      create: {
        sessionId: "session-1",
        userId: "user-1",
        questionVersionId: "version-1",
        sequence: 1,
        selectedAnswers: {
          values: ["A"],
          __answerState: "answered",
          __markedForReview: true,
          __draft: false,
        },
        isCorrect: false,
        marks: 0,
        timeTakenSeconds: 0,
      },
    });
  });

  it("rejects attempt writes when the session is no longer in_progress inside the transaction", async () => {
    db.$queryRaw.mockResolvedValue([{ status: "completed" }]);
    await expect(upsertAnswer(input)).rejects.toMatchObject({
      code: "SUBMITTED_SESSION_IMMUTABLE",
    });
    expect(db.attempt.upsert).not.toHaveBeenCalled();
  });

  it("updates an existing pair atomically via compound unique upsert", async () => {
    db.attempt.findUnique.mockResolvedValue({
      id: "answer-1",
      selectedAnswers: {
        values: ["B"],
        __negativeMarksApplied: 0.5,
      },
    });
    await upsertAnswer(input);
    expect(db.attempt.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sessionId_questionVersionId: { sessionId: "session-1", questionVersionId: "version-1" },
        },
        update: {
          sequence: 1,
          selectedAnswers: {
            values: ["A"],
            __negativeMarksApplied: 0.5,
            __answerState: "answered",
            __markedForReview: true,
            __draft: false,
          },
          answeredAt: expect.any(Date),
        },
      }),
    );
  });

  it("preserves legacy answer arrays on review-only updates", async () => {
    db.attempt.findUnique.mockResolvedValue({ id: "answer-1", selectedAnswers: ["B"] });
    await upsertAnswer({ ...input, selectedAnswers: undefined, markedForReview: false });
    expect(db.attempt.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {
          sequence: 1,
          selectedAnswers: {
            values: ["B"],
            __answerState: "answered",
            __markedForReview: false,
            __draft: false,
          },
          answeredAt: expect.any(Date),
        },
      }),
    );
  });

  it("propagates transaction conflicts without pretending persistence succeeded", async () => {
    const conflict = new Error("serialization conflict");
    db.$transaction.mockRejectedValue(conflict);
    await expect(upsertAnswer(input)).rejects.toBe(conflict);
    expect(db.attempt.create).not.toHaveBeenCalled();
  });

  it("lists only persisted student fields, ordered by sequence", async () => {
    db.attempt.findMany.mockResolvedValue([]);
    expect(await listAnswersForSession("session-1")).toEqual([]);
    expect(db.attempt.findMany).toHaveBeenCalledWith({
      where: { sessionId: "session-1" },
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
  });

  it("parses configuration without discarding selection metadata", () => {
    expect(parseSessionConfig({ selectionMetadata: { shift: 2 } })).toEqual({
      mode: "default",
      filters: {},
      question_count: 0,
      pool: null,
      selectionMetadata: { shift: 2 },
    });
    expect(() => parseSessionConfig(null)).toThrow("Invalid session config");
  });

  it("getQuestionVersionsByIds returns all options ordered by sortOrder without filtering correct answers (F1)", async () => {
    db.questionVersion.findMany.mockResolvedValue([]);
    expect(await getQuestionVersionsByIds(["qv-1", "qv-2"])).toEqual([]);
    expect(db.questionVersion.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["qv-1", "qv-2"] } },
      include: {
        question: {
          include: {
            options: { orderBy: { sortOrder: "asc" } },
            numericAnswers: false,
            questionType: true,
          },
        },
      },
    });
  });

  it("getMaxPossibleMarks sums frozen snapshot marks not live Question.marks (F2)", async () => {
    db.questionVersion.findMany.mockResolvedValue([
      { snapshot: { marks: 2 } },
      { snapshot: { marks: 1.5 } },
      { snapshot: { marks: 1 } },
    ] as unknown as never);
    const result = await getMaxPossibleMarks(["qv-1", "qv-2", "qv-3"]);
    expect(result.equals(new Prisma.Decimal(4.5))).toBe(true);
    expect(db.questionVersion.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["qv-1", "qv-2", "qv-3"] } },
      select: { snapshot: true },
    });
  });

  it("findPublishedQuestionsByIds hydrates only published questions in canonical id order", async () => {
    db.question.findMany.mockResolvedValue([]);
    expect(await findPublishedQuestionsByIds(["q-2", "q-1"], 2)).toEqual([]);
    expect(db.question.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["q-2", "q-1"] }, status: "published" },
      include: {
        versions: {
          where: { question: { status: "published" } },
          orderBy: { version: "desc" },
          take: 1,
        },
        questionType: true,
      },
      orderBy: { id: "asc" },
      take: 2,
    });
  });

  it("findPublishedQuestionsByIds returns empty array for empty input without DB call", async () => {
    db.question.findMany.mockClear();
    expect(await findPublishedQuestionsByIds([], 5)).toEqual([]);
    expect(db.question.findMany).not.toHaveBeenCalled();
  });

  // Item 6: limit is optional — without it the repo returns the FULL eligible
  // set (the service shuffles and slices); with it, the DB-side take applies.
  it("findEligiblePublishedQuestions without limit fetches the full eligible set (no take)", async () => {
    db.question.findMany.mockResolvedValue([]);
    expect(await findEligiblePublishedQuestions({ topic_id: "topic-1" })).toEqual([]);
    expect(db.question.findMany).toHaveBeenCalledWith({
      where: { status: "published", topicId: "topic-1" },
      include: {
        versions: {
          where: { question: { status: "published" } },
          orderBy: { version: "desc" },
          take: 1,
        },
        questionType: true,
      },
      orderBy: { id: "asc" },
    });
    // The take key is omitted entirely (conditional spread), not take: undefined.
    expect(db.question.findMany.mock.calls[0][0]).not.toHaveProperty("take");
  });

  it("findEligiblePublishedQuestions with limit still applies the DB-side take", async () => {
    db.question.findMany.mockResolvedValue([]);
    expect(await findEligiblePublishedQuestions({ topic_id: "topic-1", limit: 2 })).toEqual([]);
    expect(db.question.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2 }));
  });

  it("findPublishedQuestionsByIds without limit fetches the full mistake list (no take)", async () => {
    db.question.findMany.mockResolvedValue([]);
    expect(await findPublishedQuestionsByIds(["q-2", "q-1"])).toEqual([]);
    expect(db.question.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["q-2", "q-1"] }, status: "published" },
        orderBy: { id: "asc" },
      }),
    );
    expect(db.question.findMany.mock.calls[0][0]).not.toHaveProperty("take");
  });

  it("graded update refreshes answeredAt; draft autosave leaves it untouched", async () => {
    db.attempt.findUnique.mockResolvedValue({
      id: "answer-1",
      selectedAnswers: { values: ["B"], __draft: true },
    });
    db.attempt.upsert.mockResolvedValue({ id: "answer-1" });
    const before = Date.now();
    await upsertAnswer({ ...input, isDraft: false, isCorrect: true, marks: 1 });
    const graded = db.attempt.upsert.mock.calls[0][0] as {
      update: { answeredAt: Date };
      create: Record<string, unknown>;
    };
    expect(graded.update.answeredAt).toBeInstanceOf(Date);
    expect(graded.update.answeredAt.getTime()).toBeGreaterThanOrEqual(before);
    // Create still uses the schema default.
    expect(graded.create).not.toHaveProperty("answeredAt");

    db.attempt.upsert.mockClear();
    await upsertAnswer({ ...input, isDraft: true });
    const draft = db.attempt.upsert.mock.calls[0][0] as { update: Record<string, unknown> };
    expect(draft.update).not.toHaveProperty("answeredAt");
  });

  it("prior XP history excludes draft attempts (single question)", async () => {
    const t = new Date("2026-01-01T00:00:00Z");
    db.attempt.findMany.mockResolvedValue([
      { id: "draft-1", isCorrect: false, answeredAt: t, selectedAnswers: { __draft: true } },
      { id: "graded-1", isCorrect: true, answeredAt: t, selectedAnswers: { __draft: false } },
      { id: "legacy-1", isCorrect: false, answeredAt: t, selectedAnswers: ["A"] },
    ]);
    const facts = await listPriorAttemptFactsForQuestion("user-1", "q-1");
    expect(facts.map((f) => f.attemptId)).toEqual(["graded-1", "legacy-1"]);
    expect(db.attempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ selectedAnswers: true }),
      }),
    );
  });

  it("prior XP history excludes draft attempts (batch)", async () => {
    const t = new Date("2026-01-01T00:00:00Z");
    db.attempt.findMany.mockResolvedValue([
      {
        id: "draft-1",
        isCorrect: false,
        answeredAt: t,
        selectedAnswers: { __draft: true },
        questionVersion: { questionId: "q-1" },
      },
      {
        id: "graded-1",
        isCorrect: true,
        answeredAt: t,
        selectedAnswers: { __draft: false },
        questionVersion: { questionId: "q-1" },
      },
      {
        id: "draft-2",
        isCorrect: false,
        answeredAt: t,
        selectedAnswers: { __draft: true },
        questionVersion: { questionId: "q-2" },
      },
    ]);
    const facts = await listPriorAttemptFactsForQuestions("user-1", ["q-1", "q-2"]);
    expect(facts.get("q-1")?.map((f) => f.attemptId)).toEqual(["graded-1"]);
    expect(facts.has("q-2")).toBe(false);
  });
});
