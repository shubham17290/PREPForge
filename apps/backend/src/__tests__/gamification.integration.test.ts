// G2 — Attempt & session XP integration (isolated TEST_DATABASE_URL only).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";
import { getTestDatabaseUrl } from "./helpers/test-db";

const testUrl = getTestDatabaseUrl();
const originalDatabaseUrl = process.env.DATABASE_URL;
process.env.DATABASE_URL = testUrl;

vi.mock("../core/repositories/practice.repo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../core/repositories/practice.repo")>();
  return {
    ...actual,
    upsertAnswer: vi.fn((...args: Parameters<typeof actual.upsertAnswer>) =>
      actual.upsertAnswer(...args),
    ),
    completeSession: vi.fn((...args: Parameters<typeof actual.completeSession>) =>
      actual.completeSession(...args),
    ),
  };
});

vi.mock("../core/services/gamification.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../core/services/gamification.service")>();
  return {
    ...actual,
    grantXp: vi.fn((...args: Parameters<typeof actual.grantXp>) => actual.grantXp(...args)),
  };
});

const RUN = Date.now().toString(36).slice(-6);
const USER_A = `g2-user-a-${RUN}`;
const USER_B = `g2-user-b-${RUN}`;
const EMAIL_A = `g2-a-${RUN}@test.local`;
const EMAIL_B = `g2-b-${RUN}@test.local`;

let db: PrismaClient;
let roleId = "";
let subjectId = "";
let topicId = "";
let questionTypeId = "";
let modeTopicId = "";
let modeMistakeId = "";
let practiceService: typeof import("../core/services/practice.service");
let gamificationService: typeof import("../core/services/gamification.service");
let practiceRepoMock: typeof import("../core/repositories/practice.repo");
let grantXpMock: ReturnType<typeof vi.fn>;

const createdQuestionIds: string[] = [];

interface IsolatedQuestion {
  questionId: string;
  versionId1: string;
  versionId2: string;
}

let qCounter = 0;

async function ensureUser(id: string, email: string): Promise<void> {
  await db.user.upsert({
    where: { id },
    update: {},
    create: {
      id,
      email,
      passwordHash: "x",
      fullName: `G2 ${id}`,
      roleId,
      status: "active",
    },
  });
}

async function createIsolatedQuestion(): Promise<IsolatedQuestion> {
  qCounter += 1;
  const q = await db.question.create({
    data: {
      questionTypeId,
      subjectId,
      topicId,
      body: `G2 XP q${qCounter}-${RUN}`,
      marks: 1,
      negativeMarks: 0,
      difficulty: "easy",
      status: "published",
      version: 1,
      gateYear: 2099,
      createdById: USER_A,
      reviewedById: USER_B,
    },
  });
  createdQuestionIds.push(q.id);

  const optC = await db.questionOption.create({
    data: { questionId: q.id, body: "Correct", isCorrect: true, sortOrder: 0 },
  });
  const optW = await db.questionOption.create({
    data: { questionId: q.id, body: "Wrong", isCorrect: false, sortOrder: 1 },
  });

  const snapshot = {
    question_id: q.id,
    type_code: "mcq",
    body: q.body,
    marks: 1,
    negative_marks: 0,
    difficulty: "easy",
    options: [
      { id: optC.id, body: optC.body, is_correct: true },
      { id: optW.id, body: optW.body, is_correct: false },
    ],
    numeric_answers: [],
  };

  const v1 = await db.questionVersion.create({
    data: {
      questionId: q.id,
      version: 1,
      snapshot: snapshot as never,
      createdById: USER_A,
      reason: "G2 v1",
    },
  });
  const v2 = await db.questionVersion.create({
    data: {
      questionId: q.id,
      version: 2,
      snapshot: snapshot as never,
      createdById: USER_A,
      reason: "G2 v2",
    },
  });

  return { questionId: q.id, versionId1: v1.id, versionId2: v2.id };
}

async function optionId(questionId: string, correct: boolean): Promise<string> {
  const opt = await db.questionOption.findFirstOrThrow({
    where: { questionId, isCorrect: correct },
  });
  return opt.id;
}

async function createInProgressSession(
  userId: string,
  modeId: string,
  modeCode: string,
  questionId: string,
  versionId: string,
  opts: { timed?: boolean } = {},
): Promise<string> {
  const entry = {
    questionId,
    questionVersionId: versionId,
    questionNumber: 1,
    sequence: 1,
  };
  const session = await db.practiceSession.create({
    data: {
      userId,
      modeId,
      config: {
        mode: modeCode,
        filters: {},
        question_count: 1,
        pool: [questionId],
        frozenPoolSnapshot: [entry],
        selectionMetadata: {
          poolSnapshot: [entry],
          shuffleSeed: 1,
          createdAt: new Date().toISOString(),
        },
        ...(opts.timed ? { deadline: new Date(Date.now() + 10 * 60 * 1000).toISOString() } : {}),
      },
      timed: opts.timed ?? false,
      totalQuestions: 1,
      status: "in_progress",
    },
  });
  return session.id;
}

async function submitAttempt(
  sessionId: string,
  userId: string,
  questionId: string,
  option: string,
) {
  return practiceService.recordAttemptRoute(sessionId, userId, {
    question_id: questionId,
    answer: { option_id: option },
    time_taken_seconds: 5,
  });
}

beforeAll(async () => {
  db = createPrismaClient(testUrl);
  await db.$connect();

  const role = await db.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  roleId = role.id;

  await ensureUser(USER_A, EMAIL_A);
  await ensureUser(USER_B, EMAIL_B);

  const subject = await db.subject.create({
    data: { code: `g2_subj_${RUN}`, name: `G2 Subj ${RUN}`, sortOrder: 900 },
  });
  subjectId = subject.id;
  const topic = await db.topic.create({
    data: { subjectId, name: `G2 Topic ${RUN}`, sortOrder: 900 },
  });
  topicId = topic.id;

  const qtype = await db.questionType.upsert({
    where: { code: "mcq" },
    update: {},
    create: {
      code: "mcq",
      name: "MCQ",
      hasOptions: true,
      hasNumeric: false,
      supportsMultiple: false,
    },
  });
  questionTypeId = qtype.id;

  const modeTopic = await db.practiceMode.upsert({
    where: { code: "topic" },
    update: {},
    create: { code: "topic", name: "Topic" },
  });
  modeTopicId = modeTopic.id;
  const modeMistake = await db.practiceMode.upsert({
    where: { code: "mistake" },
    update: {},
    create: { code: "mistake", name: "Mistake" },
  });
  modeMistakeId = modeMistake.id;

  practiceService = await import("../core/services/practice.service");
  gamificationService = await import("../core/services/gamification.service");
  practiceRepoMock = await import("../core/repositories/practice.repo");
  grantXpMock = vi.mocked(gamificationService.grantXp);
}, 120_000);

beforeEach(async () => {
  const actualRepo = await vi.importActual<typeof import("../core/repositories/practice.repo")>(
    "../core/repositories/practice.repo",
  );
  vi.mocked(practiceRepoMock.upsertAnswer).mockImplementation(((
    ...args: Parameters<typeof actualRepo.upsertAnswer>
  ) => actualRepo.upsertAnswer(...args)) as typeof practiceRepoMock.upsertAnswer);
  vi.mocked(practiceRepoMock.completeSession).mockImplementation(((
    ...args: Parameters<typeof actualRepo.completeSession>
  ) => actualRepo.completeSession(...args)) as typeof practiceRepoMock.completeSession);

  const actualGam = await vi.importActual<typeof import("../core/services/gamification.service")>(
    "../core/services/gamification.service",
  );
  vi.mocked(gamificationService.grantXp).mockImplementation(((
    ...args: Parameters<typeof actualGam.grantXp>
  ) => actualGam.grantXp(...args)) as typeof gamificationService.grantXp);
});

afterEach(() => {
  vi.clearAllMocks();
});

afterAll(async () => {
  if (!db) return;
  for (const id of createdQuestionIds) {
    await db.questionVersion.deleteMany({ where: { questionId: id } }).catch(() => {});
    await db.questionOption.deleteMany({ where: { questionId: id } }).catch(() => {});
    await db.question.deleteMany({ where: { id } }).catch(() => {});
  }
  await db.xpEvent.deleteMany({ where: { userId: { in: [USER_A, USER_B] } } }).catch(() => {});
  await db.attempt.deleteMany({ where: { userId: { in: [USER_A, USER_B] } } }).catch(() => {});
  await db.practiceSession
    .deleteMany({ where: { userId: { in: [USER_A, USER_B] } } })
    .catch(() => {});
  if (topicId) await db.topic.deleteMany({ where: { id: topicId } }).catch(() => {});
  if (subjectId) await db.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
  await db.user.deleteMany({ where: { id: { in: [USER_A, USER_B] } } }).catch(() => {});
  await db.$disconnect();
  if (originalDatabaseUrl !== undefined) {
    process.env.DATABASE_URL = originalDatabaseUrl;
  } else {
    delete (process.env as Record<string, string | undefined>).DATABASE_URL;
  }
});

describe("G2 gamification integration — attempt & session XP", () => {
  it("1. First correct → +2 first_correct:{userId}:{questionId}", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sessionId, USER_A, q.questionId, correct);

    const key = `first_correct:${USER_A}:${q.questionId}`;
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: "first_correct",
      points: 2,
      userId: USER_A,
      referenceId: expect.any(String),
    });
  });

  it("2. Same question correct again → +0, no new first_correct event", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const key = `first_correct:${USER_A}:${q.questionId}`;

    const s1 = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(s1, USER_A, q.questionId, correct);
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);

    const s2 = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(s2, USER_A, q.questionId, correct);
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("3. Repeat the same grant call → idempotent, still one event", async () => {
    const q = await createIsolatedQuestion();
    const key = `first_correct:${USER_A}:${q.questionId}`;

    const first = await gamificationService.grantXp({
      userId: USER_A,
      eventType: "first_correct",
      points: 2,
      idempotencyKey: key,
    });
    expect(first.granted).toBe(true);

    const second = await gamificationService.grantXp({
      userId: USER_A,
      eventType: "first_correct",
      points: 2,
      idempotencyKey: key,
    });
    expect(second.granted).toBe(false);
    expect(second.reason).toBe("DUPLICATE_IDEMPOTENCY_KEY");
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("4. Wrong → +0, no event", async () => {
    const q = await createIsolatedQuestion();
    const wrong = await optionId(q.questionId, false);
    const before = await db.xpEvent.count({ where: { userId: USER_A } });

    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sessionId, USER_A, q.questionId, wrong);

    expect(await db.xpEvent.count({ where: { userId: USER_A } })).toBe(before);
    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: `first_correct:${USER_A}:${q.questionId}` },
      }),
    ).toBeNull();
    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: { startsWith: `recovery_correct:${USER_A}:${q.questionId}:` } },
      }),
    ).toBeNull();
  });

  it("5. Wrong does NOT create first_correct key", async () => {
    const q = await createIsolatedQuestion();
    const wrong = await optionId(q.questionId, false);

    const sessionId = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sessionId, USER_B, q.questionId, wrong);

    expect(
      await db.xpEvent.findMany({
        where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
      }),
    ).toHaveLength(0);
  });

  it("6. Wrong → Correct → +4 recovery with that wrong attemptId as cycleId", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const wrong = await optionId(q.questionId, false);

    const wrongSession = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(wrongSession, USER_B, q.questionId, wrong);
    const wrongAttempt = await db.attempt.findFirstOrThrow({ where: { sessionId: wrongSession } });

    const correctSession = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(correctSession, USER_B, q.questionId, correct);

    const expectedKey = `recovery_correct:${USER_B}:${q.questionId}:${wrongAttempt.id}`;
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: expectedKey } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: "recovery_correct",
      points: 4,
      userId: USER_B,
    });
  });

  it("7. Recovery correct does NOT also grant first_correct", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const wrong = await optionId(q.questionId, false);

    const wrongSession = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(wrongSession, USER_B, q.questionId, wrong);
    const correctSession = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(correctSession, USER_B, q.questionId, correct);

    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
      }),
    ).toBeNull();
    expect(
      await db.xpEvent.count({
        where: { idempotencyKey: { startsWith: `recovery_correct:${USER_B}:${q.questionId}:` } },
      }),
    ).toBe(1);
  });

  it("8. Wrong → Correct → Correct again → no additional recovery", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const wrong = await optionId(q.questionId, false);

    const w = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(w, USER_B, q.questionId, wrong);
    const c1 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(c1, USER_B, q.questionId, correct);

    const recoveryPrefix = `recovery_correct:${USER_B}:${q.questionId}:`;
    expect(
      await db.xpEvent.count({ where: { idempotencyKey: { startsWith: recoveryPrefix } } }),
    ).toBe(1);

    const c2 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(c2, USER_B, q.questionId, correct);

    expect(
      await db.xpEvent.count({ where: { idempotencyKey: { startsWith: recoveryPrefix } } }),
    ).toBe(1);
    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
      }),
    ).toBeNull();
  });

  it("9. Wrong → Correct → Wrong → Correct → second +4 with NEW cycleId", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const wrong = await optionId(q.questionId, false);

    const w1 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(w1, USER_B, q.questionId, wrong);
    const w1Attempt = await db.attempt.findFirstOrThrow({ where: { sessionId: w1 } });

    const c1 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(c1, USER_B, q.questionId, correct);

    const w2 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(w2, USER_B, q.questionId, wrong);
    const w2Attempt = await db.attempt.findFirstOrThrow({ where: { sessionId: w2 } });

    const recoveryPrefix = `recovery_correct:${USER_B}:${q.questionId}:`;
    expect(
      await db.xpEvent.count({ where: { idempotencyKey: { startsWith: recoveryPrefix } } }),
    ).toBe(1);

    const c2 = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(c2, USER_B, q.questionId, correct);

    expect(w1Attempt.id).not.toBe(w2Attempt.id);
    const e1 = await db.xpEvent.findMany({
      where: { idempotencyKey: `recovery_correct:${USER_B}:${q.questionId}:${w1Attempt.id}` },
    });
    const e2 = await db.xpEvent.findMany({
      where: { idempotencyKey: `recovery_correct:${USER_B}:${q.questionId}:${w2Attempt.id}` },
    });
    expect(e1).toHaveLength(1);
    expect(e2).toHaveLength(1);
    expect(e2[0].points).toBe(4);
    expect(
      await db.xpEvent.count({ where: { idempotencyKey: { startsWith: recoveryPrefix } } }),
    ).toBe(2);
  });

  it("10. Same questionId across QuestionVersions: wrong on v1 → correct on v2 → +4 recovery", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const wrong = await optionId(q.questionId, false);

    const wrongSession = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(wrongSession, USER_A, q.questionId, wrong);
    const wrongAttempt = await db.attempt.findFirstOrThrow({ where: { sessionId: wrongSession } });
    expect(wrongAttempt.questionVersionId).toBe(q.versionId1);

    const correctSession = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId2,
    );
    await submitAttempt(correctSession, USER_A, q.questionId, correct);
    const correctAttempt = await db.attempt.findFirstOrThrow({
      where: { sessionId: correctSession },
    });
    expect(correctAttempt.questionVersionId).toBe(q.versionId2);

    const key = `recovery_correct:${USER_A}:${q.questionId}:${wrongAttempt.id}`;
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: "recovery_correct", points: 4 });

    const qv1 = await db.questionVersion.findUniqueOrThrow({ where: { id: q.versionId1 } });
    const qv2 = await db.questionVersion.findUniqueOrThrow({ where: { id: q.versionId2 } });
    expect(qv1.questionId).toBe(qv2.questionId);
    expect(qv1.questionId).toBe(q.questionId);
  });

  it("11. Different users isolated: user B has no event for user A's key", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);

    const sA = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sA, USER_A, q.questionId, correct);

    const aKey = `first_correct:${USER_A}:${q.questionId}`;
    const aEvent = await db.xpEvent.findUnique({ where: { idempotencyKey: aKey } });
    expect(aEvent).not.toBeNull();
    expect(aEvent?.userId).toBe(USER_A);

    expect(
      await db.xpEvent.findFirst({ where: { userId: USER_B, idempotencyKey: aKey } }),
    ).toBeNull();
  });

  it("12. Normal completed session → session_complete +5", async () => {
    const q = await createIsolatedQuestion();
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await practiceService.completeSession(sessionId, USER_A);

    const key = `session_complete:${USER_A}:${sessionId}`;
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: "session_complete",
      points: 5,
      userId: USER_A,
      referenceId: sessionId,
    });
  });

  it("13. Mistake-mode completed session → session_complete +3", async () => {
    const q = await createIsolatedQuestion();
    const sessionId = await createInProgressSession(
      USER_A,
      modeMistakeId,
      "mistake",
      q.questionId,
      q.versionId1,
    );
    await practiceService.completeSession(sessionId, USER_A);

    const key = `session_complete:${USER_A}:${sessionId}`;
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(events).toHaveLength(1);
    expect(events[0].points).toBe(3);
  });

  it("14. Second completeSession on same session → no duplicate session event", async () => {
    const q = await createIsolatedQuestion();
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await practiceService.completeSession(sessionId, USER_A);
    const key = `session_complete:${USER_A}:${sessionId}`;
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);

    await expect(practiceService.completeSession(sessionId, USER_A)).rejects.toMatchObject({
      code: "SESSION_ALREADY_COMPLETED",
    });
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("15. Abandoned/incomplete session → no session event", async () => {
    const q = await createIsolatedQuestion();
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await db.practiceSession.update({
      where: { id: sessionId },
      data: { status: "abandoned", abandonedAt: new Date() },
    });

    await expect(practiceService.completeSession(sessionId, USER_A)).rejects.toMatchObject({
      code: "INVALID_SESSION_STATE",
    });

    expect(
      await db.xpEvent.findMany({
        where: { idempotencyKey: `session_complete:${USER_A}:${sessionId}` },
      }),
    ).toHaveLength(0);
  });

  it("16. Attempt persist + XP both succeed together (single tx path)", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const eventsBefore = await db.xpEvent.count({ where: { userId: USER_B } });

    const sessionId = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sessionId, USER_B, q.questionId, correct);

    const attempt = await db.attempt.findFirstOrThrow({ where: { sessionId } });
    expect(attempt.isCorrect).toBe(true);

    expect(await db.xpEvent.count({ where: { userId: USER_B } })).toBe(eventsBefore + 1);

    const event = await db.xpEvent.findFirst({
      where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
    });
    expect(event).not.toBeNull();
    expect(event?.points).toBe(2);
    expect(event?.referenceId).toBe(attempt.id);
  });

  it("17. Force upsertAnswer to fail → no xp_events row", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const keyBefore = await db.xpEvent.count({ where: { userId: USER_B } });

    vi.mocked(practiceRepoMock.upsertAnswer).mockRejectedValueOnce(
      new Error("forced upsert failure"),
    );

    const sessionId = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await expect(submitAttempt(sessionId, USER_B, q.questionId, correct)).rejects.toThrow(
      "forced upsert failure",
    );

    expect(await db.xpEvent.count({ where: { userId: USER_B } })).toBe(keyBefore);
    expect(await db.attempt.findFirst({ where: { sessionId } })).toBeNull();
    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
      }),
    ).toBeNull();
  });

  it("18. Force grantXp non-P2002 failure → attempt tx rolls back", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const eventsBefore = await db.xpEvent.count({ where: { userId: USER_B } });

    grantXpMock.mockRejectedValueOnce(new Error("forced grant failure"));

    const sessionId = await createInProgressSession(
      USER_B,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await expect(submitAttempt(sessionId, USER_B, q.questionId, correct)).rejects.toThrow(
      "forced grant failure",
    );

    expect(await db.attempt.findFirst({ where: { sessionId } })).toBeNull();
    expect(await db.xpEvent.count({ where: { userId: USER_B } })).toBe(eventsBefore);
    expect(
      await db.xpEvent.findFirst({
        where: { idempotencyKey: `first_correct:${USER_B}:${q.questionId}` },
      }),
    ).toBeNull();
  });

  it("19. Parallel same-key grants → exactly one first_correct row", async () => {
    const raceKey = `first_correct:${USER_B}:${RUN}-race`;

    const results = await Promise.allSettled([
      gamificationService.grantXp({
        userId: USER_B,
        eventType: "first_correct",
        points: 2,
        idempotencyKey: raceKey,
      }),
      gamificationService.grantXp({
        userId: USER_B,
        eventType: "first_correct",
        points: 2,
        idempotencyKey: raceKey,
      }),
    ]);
    const granted = results.filter((r) => r.status === "fulfilled" && r.value.granted === true);
    expect(granted).toHaveLength(1);
    expect(await db.xpEvent.count({ where: { idempotencyKey: raceKey } })).toBe(1);
  });

  it("20. Duplicate XP grant inside $transaction commits without 25P02 abort", async () => {
    const key = `session_complete:${USER_B}:${RUN}-tx-dup`;
    const outcome = await db.$transaction(async (tx) => {
      const first = await gamificationService.grantXp(
        { userId: USER_B, eventType: "session_complete", points: 5, idempotencyKey: key },
        tx,
      );
      const second = await gamificationService.grantXp(
        { userId: USER_B, eventType: "session_complete", points: 5, idempotencyKey: key },
        tx,
      );
      return { first, second };
    });
    expect(outcome.first.granted).toBe(true);
    expect(outcome.second.granted).toBe(false);
    expect(outcome.second.reason).toBe("DUPLICATE_IDEMPOTENCY_KEY");
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it("21. Timed in-progress session: correct attempt grants NO XP until submit (no verdict side channel)", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
      { timed: true },
    );
    const result = await submitAttempt(sessionId, USER_A, q.questionId, correct);
    expect(result.payload.is_correct).toBeNull();

    const key = `first_correct:${USER_A}:${q.questionId}`;
    expect(await db.xpEvent.count({ where: { idempotencyKey: key } })).toBe(0);

    await practiceService.completeSession(sessionId, USER_A);
    const events = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: "first_correct", points: 2, userId: USER_A });
    expect(
      await db.xpEvent.count({
        where: { idempotencyKey: `session_complete:${USER_A}:${sessionId}` },
      }),
    ).toBe(1);
  });

  it("22. Timed session: wrong earlier + correct in timed session → deferred recovery XP at submit", async () => {
    const q = await createIsolatedQuestion();
    const wrong = await optionId(q.questionId, false);
    const correct = await optionId(q.questionId, true);
    const untimed = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    const wrongResult = await submitAttempt(untimed, USER_A, q.questionId, wrong);
    const timed = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
      { timed: true },
    );
    await submitAttempt(timed, USER_A, q.questionId, correct);
    const recoveryKey = `recovery_correct:${USER_A}:${q.questionId}:${wrongResult.payload.attempt_id}`;
    expect(await db.xpEvent.count({ where: { idempotencyKey: recoveryKey } })).toBe(0);

    await practiceService.completeSession(timed, USER_A);
    expect(await db.xpEvent.count({ where: { idempotencyKey: recoveryKey } })).toBe(1);
    expect(
      await db.xpEvent.count({
        where: { idempotencyKey: `first_correct:${USER_A}:${q.questionId}` },
      }),
    ).toBe(0);
  });

  it("23. Completion score is recomputed inside the completion lock", async () => {
    const q = await createIsolatedQuestion();
    const correct = await optionId(q.questionId, true);
    const sessionId = await createInProgressSession(
      USER_A,
      modeTopicId,
      "topic",
      q.questionId,
      q.versionId1,
    );
    await submitAttempt(sessionId, USER_A, q.questionId, correct);
    const completed = await practiceService.completeSession(sessionId, USER_A);
    const row = await db.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(Number(row.score)).toBeGreaterThan(0);
    expect(completed.status).toBe("completed");
  });
});
