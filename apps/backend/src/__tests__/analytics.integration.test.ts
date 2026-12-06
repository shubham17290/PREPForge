// T24.3 — Analytics integration (real Express → Service → Repo → isolated PG)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";

const _testUrlEarly = getTestDatabaseUrl();
const _originalDatabaseUrl = process.env.DATABASE_URL;
process.env.DATABASE_URL = _testUrlEarly;

let app: import("express").Express;
let testPrisma: PrismaClient;

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `[T24-3-INT-${RUN}]`;
const TEST_SUBJECT_CODE = `t24_ana_${RUN}`;
const TEST_SUBJECT_NAME = `T24 Ana ${RUN}`;
const TEST_TOPIC_NAME = `T24 Topic ${RUN}`;
const EMAIL_A = `t24-ana-a-${RUN}@test.local`;
const EMAIL_B = `t24-ana-b-${RUN}@test.local`;
const PASSWORD = `T24test123${RUN}`;

let userAId = "";
let userBId = "";
let cookieA = "";
let cookieB = "";
let subjectId = "";
let topicId = "";
let qEasyId = "";
let qHardId = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

describe("Analytics integration — T24.3 difficulty/types/trend", () => {
  beforeAll(async () => {
    const mod = await import("../index");
    app = (mod as unknown as { default: import("express").Express }).default;
    testPrisma = createPrismaClient(_testUrlEarly);
    await testPrisma.$connect();

    await testPrisma.practiceMode.upsert({
      where: { code: "topic" },
      update: {},
      create: { code: "topic", name: "Topic" },
    });
    const mcqType = await testPrisma.questionType.upsert({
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
    const natType = await testPrisma.questionType.upsert({
      where: { code: "nat" },
      update: {},
      create: {
        code: "nat",
        name: "NAT",
        hasOptions: false,
        hasNumeric: true,
        supportsMultiple: false,
      },
    });

    const subject = await testPrisma.subject.create({
      data: { code: TEST_SUBJECT_CODE, name: TEST_SUBJECT_NAME, sortOrder: 999 },
    });
    subjectId = subject.id;
    const topic = await testPrisma.topic.create({
      data: { subjectId, name: TEST_TOPIC_NAME, sortOrder: 999 },
    });
    topicId = topic.id;

    // Register A and B
    const regA = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: EMAIL_A, password: PASSWORD, full_name: `T24 A ${RUN}` });
    expect(regA.status).toBe(201);
    userAId = regA.body.data.id as string;
    const loginA = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: EMAIL_A, password: PASSWORD });
    cookieA = extractCookie(loginA);
    expect(cookieA).toContain("gate_pyq_session=");

    const regB = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: EMAIL_B, password: PASSWORD, full_name: `T24 B ${RUN}` });
    expect(regB.status).toBe(201);
    userBId = regB.body.data.id as string;
    const loginB = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: EMAIL_B, password: PASSWORD });
    cookieB = extractCookie(loginB);

    // Create questions with different difficulty and type
    // Easy MCQ
    const qEasy = await testPrisma.question.create({
      data: {
        questionTypeId: mcqType.id,
        subjectId,
        topicId,
        body: `${PREFIX} Easy MCQ`,
        marks: 1,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: userAId,
        reviewedById: userAId,
      },
    });
    qEasyId = qEasy.id;
    const optE = await testPrisma.questionOption.create({
      data: { questionId: qEasyId, body: "A", isCorrect: true, sortOrder: 0 },
    });
    await testPrisma.questionVersion.create({
      data: {
        questionId: qEasyId,
        version: 1,
        snapshot: {
          question_id: qEasyId,
          type_code: "mcq",
          marks: 1,
          difficulty: "easy",
          options: [{ id: optE.id, is_correct: true }],
        } as never,
        createdById: userAId,
      },
    });

    // Hard NAT
    const qHard = await testPrisma.question.create({
      data: {
        questionTypeId: natType.id,
        subjectId,
        topicId,
        body: `${PREFIX} Hard NAT`,
        marks: 2,
        difficulty: "hard",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: userAId,
        reviewedById: userAId,
      },
    });
    qHardId = qHard.id;
    await testPrisma.questionVersion.create({
      data: {
        questionId: qHardId,
        version: 1,
        snapshot: {
          question_id: qHardId,
          type_code: "nat",
          marks: 2,
          difficulty: "hard",
          numeric_answers: [{ numeric_value: 42 }],
        } as never,
        createdById: userAId,
      },
    });

    // For type test: mcq vs nat already have (qEasyId/qHardId)

    // Create attempts for user A: 2 easy correct, 1 hard incorrect, across 2 weeks
    const vEasy = await testPrisma.questionVersion.findFirstOrThrow({
      where: { questionId: qEasyId },
    });
    const vHard = await testPrisma.questionVersion.findFirstOrThrow({
      where: { questionId: qHardId },
    });

    // Use a dummy session for attempts (need PracticeSession row even if not used for analytics? analytics only cares about userId, not session status)
    const mode = await testPrisma.practiceMode.findFirstOrThrow({ where: { code: "topic" } });
    const sessA = await testPrisma.practiceSession.create({
      data: {
        userId: userAId,
        modeId: mode.id,
        config: {},
        timed: false,
        totalQuestions: 2,
        status: "completed",
        startedAt: new Date("2026-01-05T10:00:00Z"),
      },
    });

    const sessA2 = await testPrisma.practiceSession.create({
      data: {
        userId: userAId,
        modeId: mode.id,
        config: {},
        timed: false,
        totalQuestions: 2,
        status: "completed",
        startedAt: new Date("2026-01-12T10:00:00Z"),
      },
    });

    await testPrisma.attempt.createMany({
      data: [
        {
          sessionId: sessA.id,
          userId: userAId,
          questionVersionId: vEasy.id,
          sequence: 1,
          selectedAnswers: {},
          isCorrect: true,
          marks: 1,
          timeTakenSeconds: 30,
          answeredAt: new Date("2026-01-05T10:00:00Z"),
        },
        {
          sessionId: sessA2.id,
          userId: userAId,
          questionVersionId: vEasy.id,
          sequence: 1,
          selectedAnswers: {},
          isCorrect: true,
          marks: 1,
          timeTakenSeconds: 40,
          answeredAt: new Date("2026-01-12T10:00:00Z"),
        },
        {
          sessionId: sessA2.id,
          userId: userAId,
          questionVersionId: vHard.id,
          sequence: 2,
          selectedAnswers: {},
          isCorrect: false,
          marks: 0,
          timeTakenSeconds: 60,
          answeredAt: new Date("2026-01-12T11:00:00Z"),
        },
      ],
    });

    // User B: 1 easy incorrect (to test IDOR)
    const sessB = await testPrisma.practiceSession.create({
      data: {
        userId: userBId,
        modeId: mode.id,
        config: {},
        timed: false,
        totalQuestions: 1,
        status: "completed",
        startedAt: new Date(),
      },
    });
    await testPrisma.attempt.create({
      data: {
        sessionId: sessB.id,
        userId: userBId,
        questionVersionId: vEasy.id,
        sequence: 1,
        selectedAnswers: {},
        isCorrect: false,
        marks: 0,
        timeTakenSeconds: 50,
        answeredAt: new Date(),
      },
    });
  }, 120_000);

  afterAll(async () => {
    let prisma: PrismaClient;
    if (testPrisma) prisma = testPrisma;
    else {
      prisma = createPrismaClient(_testUrlEarly);
    }
    try {
      if (userAId) {
        await prisma.attempt.deleteMany({ where: { userId: userAId } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: userAId } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: userAId } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: userAId } }).catch(() => {});
      }
      if (userBId) {
        await prisma.attempt.deleteMany({ where: { userId: userBId } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: userBId } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: userBId } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: userBId } }).catch(() => {});
      }
      if (qEasyId) {
        await prisma.questionVersion.deleteMany({ where: { questionId: qEasyId } }).catch(() => {});
        await prisma.questionOption.deleteMany({ where: { questionId: qEasyId } }).catch(() => {});
        await prisma.question.deleteMany({ where: { id: qEasyId } }).catch(() => {});
      }
      if (qHardId) {
        await prisma.questionVersion.deleteMany({ where: { questionId: qHardId } }).catch(() => {});
        await prisma.question.deleteMany({ where: { id: qHardId } }).catch(() => {});
      }
      if (topicId) await prisma.topic.deleteMany({ where: { id: topicId } }).catch(() => {});
      if (subjectId) await prisma.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
      if (userAId) await prisma.user.deleteMany({ where: { id: userAId } }).catch(() => {});
      if (userBId) await prisma.user.deleteMany({ where: { id: userBId } }).catch(() => {});
    } finally {
      await prisma.$disconnect().catch(() => {});
      if (_originalDatabaseUrl !== undefined) process.env.DATABASE_URL = _originalDatabaseUrl;
      else delete (process.env as unknown as Record<string, string | undefined>).DATABASE_URL;
    }
  }, 120_000);

  it("11. GET /performance/difficulty unauthenticated → 401", async () => {
    const res = await request(app).get("/api/v1/performance/difficulty");
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it("12. GET /performance/difficulty authenticated → envelope + snake_case shape", async () => {
    const res = await request(app).get("/api/v1/performance/difficulty").set("Cookie", cookieA);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty("items");
    expect(res.body.data).toHaveProperty("meta");
    const items = res.body.data.items as Array<Record<string, unknown>>;
    const first = items[0];
    if (first) {
      expect(first).toHaveProperty("difficulty");
      expect(first).toHaveProperty("attempts");
      expect(first).toHaveProperty("correct");
      expect(first).toHaveProperty("accuracy");
      expect(first).toHaveProperty("avg_time_s");
      expect(first).not.toHaveProperty("avgTimeS");
    }
    expect(res.body.data.meta.page).toBe(1);
  });

  it("13. GET /performance/types authenticated → shape", async () => {
    const res = await request(app).get("/api/v1/performance/types").set("Cookie", cookieA);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const items = res.body.data.items as Array<Record<string, unknown>>;
    if (items[0]) {
      expect(items[0]).toHaveProperty("type_code");
      expect(items[0]).toHaveProperty("attempts");
      expect(items[0]).toHaveProperty("accuracy");
    }
  });

  it("14. GET /performance/trend authenticated → points sorted oldest→newest", async () => {
    const res = await request(app).get("/api/v1/performance/trend?weeks=12").set("Cookie", cookieA);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const points = res.body.data.points as Array<Record<string, unknown>>;
    expect(Array.isArray(points)).toBe(true);
    // should be sorted oldest→newest (lexicographic ISO week)
    for (let i = 1; i < points.length; i++) {
      expect(String(points[i].week) >= String(points[i - 1].week)).toBe(true);
    }
  });

  it("15. GET /performance/trend?weeks=abc → 422 VALIDATION_ERROR", async () => {
    const res = await request(app)
      .get("/api/v1/performance/trend?weeks=abc")
      .set("Cookie", cookieA);
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it("16. GET /performance/difficulty?unknown=1 → 422 (strictKeys)", async () => {
    const res = await request(app)
      .get("/api/v1/performance/difficulty?unknown=1")
      .set("Cookie", cookieA);
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  it("17. IDOR: user A cannot see user B's aggregates", async () => {
    const resA = await request(app).get("/api/v1/performance/difficulty").set("Cookie", cookieA);
    const resB = await request(app).get("/api/v1/performance/difficulty").set("Cookie", cookieB);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    const itemsA = resA.body.data.items as Array<Record<string, unknown>>;
    const itemsB = resB.body.data.items as Array<Record<string, unknown>>;
    // A has 2 easy + 1 hard, B has 1 easy incorrect
    const easyA = itemsA.find((i) => i.difficulty === "easy") as
      Record<string, unknown> | undefined;
    const easyB = itemsB.find((i) => i.difficulty === "easy") as
      Record<string, unknown> | undefined;
    expect(easyA).toBeDefined();
    expect(easyB).toBeDefined();
    // B's easy attempts should be 1, A's 2 — not cross-contaminated
    expect(easyA!.attempts).toBe(2);
    expect(easyB!.attempts).toBe(1);
    // B's easy accuracy should be 0, A's 1
    expect(easyB!.accuracy).toBe(0);
    expect((easyA!.accuracy as number) > 0).toBe(true);
  });
  it("18. /mistakes reflects latest graded attempt, embeds question preview, ignores drafts", async () => {
    const res = await request(app).get("/api/v1/mistakes").set("Cookie", cookieA);
    expect(res.status).toBe(200);
    const items = res.body.data.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0].question_id).toBe(qHardId);
    expect((items[0].question as Record<string, unknown>).id).toBe(qHardId);
    expect((items[0].question as Record<string, unknown>).type_code).toBe("nat");

    // A later correct attempt clears qHardId from mistakes.
    const mode = await testPrisma.practiceMode.findFirstOrThrow({ where: { code: "topic" } });
    const vHard = await testPrisma.questionVersion.findFirstOrThrow({
      where: { questionId: qHardId },
    });
    const sessClear = await testPrisma.practiceSession.create({
      data: {
        userId: userAId,
        modeId: mode.id,
        config: {},
        timed: false,
        totalQuestions: 1,
        status: "completed",
        startedAt: new Date("2026-01-13T10:00:00Z"),
      },
    });
    await testPrisma.attempt.create({
      data: {
        sessionId: sessClear.id,
        userId: userAId,
        questionVersionId: vHard.id,
        sequence: 1,
        selectedAnswers: { value: "42" },
        isCorrect: true,
        marks: 2,
        timeTakenSeconds: 20,
        answeredAt: new Date("2026-01-13T10:05:00Z"),
      },
    });
    // A newer DRAFT wrong autosave must NOT resurrect the mistake.
    const sessDraft = await testPrisma.practiceSession.create({
      data: {
        userId: userAId,
        modeId: mode.id,
        config: {},
        timed: false,
        totalQuestions: 1,
        status: "in_progress",
        startedAt: new Date("2026-01-14T10:00:00Z"),
      },
    });
    await testPrisma.attempt.create({
      data: {
        sessionId: sessDraft.id,
        userId: userAId,
        questionVersionId: vHard.id,
        sequence: 1,
        selectedAnswers: { value: "0", __draft: true },
        isCorrect: false,
        marks: 0,
        timeTakenSeconds: 0,
        answeredAt: new Date("2026-01-14T10:05:00Z"),
      },
    });

    const after = await request(app).get("/api/v1/mistakes").set("Cookie", cookieA);
    expect(after.status).toBe(200);
    expect(after.body.data.items).toHaveLength(0);

    // Draft attempt must also be excluded from performance overview aggregates.
    const overview = await request(app).get("/api/v1/performance/overview").set("Cookie", cookieA);
    expect(overview.status).toBe(200);
    expect(overview.body.data.total_attempts).toBe(4);
  });
});
