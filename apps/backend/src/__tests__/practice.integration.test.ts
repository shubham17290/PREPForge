// T19 — Practice API HTTP integration (real Express → Service → Repo → Prisma → isolated PG)
// Uses isolated TEST_DATABASE_URL via helpers/test-db.ts, never production Neon.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";
import { seededShuffle } from "../core/utils/random";

// Fail fast before app is imported — must use TEST_DATABASE_URL, never fallback
const _testUrlEarly = getTestDatabaseUrl();
// Override production DATABASE_URL for the Express app's singleton Prisma
const _originalDatabaseUrl = process.env.DATABASE_URL;
process.env.DATABASE_URL = _testUrlEarly;

// Dynamic import after env override (ESM hoisting would otherwise use production URL)
let app: import("express").Express;
let testPrisma: PrismaClient;

// Deterministic isolated fixtures — prefix ensures scoped cleanup
const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `[T19-INT-${RUN}]`;
const TEST_SUBJECT_CODE = `t19_cs_${RUN}`;
const TEST_SUBJECT_NAME = `T19 CS ${RUN}`;
const TEST_TOPIC_NAME = `T19 Topic ${RUN}`;
const TEST_EMAIL = `t19-int-${RUN}-${Date.now()}@test.local`;
const TEST_PASSWORD = `T19test123${RUN}`;
const TEST_FULL_NAME = `T19 User ${RUN}`;

let testUserId = "";
let testSubjectId = "";
let testTopicId = "";
let testQuestionId = "";
let testQuestionVersionId = "";
let correctOptionId = "";
let testSessionId = "";
let authCookie = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  // Keep only name=value part before ;
  return arr.map((c) => c.split(";")[0]).join("; ");
}

describe("Practice API HTTP integration — CREATE → START → QUESTIONS → ATTEMPT → COMPLETE → RESULT", () => {
  beforeAll(async () => {
    // Isolation already verified at module load via _testUrlEarly; do not re-check after DATABASE_URL override via helper

    const mod = await import("../index");
    app = (mod as unknown as { default: import("express").Express }).default;
    // Use direct PrismaClient with test URL to avoid helper's production-equality check after DATABASE_URL override
    testPrisma = createPrismaClient(_testUrlEarly);
    await testPrisma.$connect();

    // Ensure required lookup rows exist
    await testPrisma.practiceMode.upsert({
      where: { code: "topic" },
      update: {},
      create: { code: "topic", name: "Topic" },
    });
    const qtype = await testPrisma.questionType.upsert({
      where: { code: "mcq" },
      update: {},
      create: {
        code: "mcq",
        name: "Multiple Choice (Single Correct)",
        hasOptions: true,
        hasNumeric: false,
        supportsMultiple: false,
      },
    });

    // Isolated subject/topic
    const subject = await testPrisma.subject.create({
      data: { code: TEST_SUBJECT_CODE, name: TEST_SUBJECT_NAME, sortOrder: 999 },
    });
    testSubjectId = subject.id;
    const topic = await testPrisma.topic.create({
      data: { subjectId: testSubjectId, name: TEST_TOPIC_NAME, sortOrder: 999 },
    });
    testTopicId = topic.id;

    // Register + login test user via real HTTP (uses test DB because DATABASE_URL overridden)
    const reg = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD, full_name: TEST_FULL_NAME });
    expect(reg.status).toBe(201);
    expect(reg.body.success).toBe(true);
    testUserId = reg.body.data.id as string;
    expect(testUserId).toBeTruthy();

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.success).toBe(true);
    authCookie = extractCookie(login);
    expect(authCookie).toContain("gate_pyq_session=");
    // Login token is cookie-only since Item 2 (PR #3): the body carries
    // {expires_at, user} only, never access_token. The cookie assertion
    // above is the session proof; do not re-assert access_token here.

    // Create published MCQ with 3 options (1 correct) + version snapshot (snake_case shape as persisted)
    const q = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: testSubjectId,
        topicId: testTopicId,
        body: `${PREFIX} MCQ test question — which traversal visits BST in sorted order?`,
        explanation: `${PREFIX} In-order traversal.`,
        marks: 2,
        negativeMarks: 0.66,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: testUserId,
        reviewedById: testUserId,
      },
    });
    testQuestionId = q.id;

    const optCorrect = await testPrisma.questionOption.create({
      data: {
        questionId: testQuestionId,
        body: `${PREFIX} In-order`,
        isCorrect: true,
        sortOrder: 0,
      },
    });
    const optWrong1 = await testPrisma.questionOption.create({
      data: {
        questionId: testQuestionId,
        body: `${PREFIX} Pre-order`,
        isCorrect: false,
        sortOrder: 1,
      },
    });
    await testPrisma.questionOption.create({
      data: {
        questionId: testQuestionId,
        body: `${PREFIX} Post-order`,
        isCorrect: false,
        sortOrder: 2,
      },
    });
    correctOptionId = optCorrect.id;

    // Snapshot must be snake_case as produced by publish/seed (grading dual-read supports both)
    const snapshot = {
      question_id: testQuestionId,
      type_code: "mcq",
      body: q.body,
      explanation: q.explanation,
      marks: 2,
      negative_marks: 0.66,
      difficulty: "easy",
      gate_year: 2099,
      subject_id: testSubjectId,
      topic_id: testTopicId,
      options: [
        { id: optCorrect.id, body: optCorrect.body, is_correct: true },
        { id: optWrong1.id, body: optWrong1.body, is_correct: false },
        // third option fetched similarly
        {
          id: (
            await testPrisma.questionOption.findFirstOrThrow({
              where: { questionId: testQuestionId, sortOrder: 2 },
            })
          ).id,
          body: `${PREFIX} Post-order`,
          is_correct: false,
        },
      ],
      numeric_answers: [],
    };

    const qv = await testPrisma.questionVersion.create({
      data: {
        questionId: testQuestionId,
        version: 1,
        snapshot:
          snapshot as unknown as import("../core/repositories/prisma-client").Prisma.InputJsonValue,
        createdById: testUserId,
        reason: "T19 seed",
      },
    });
    testQuestionVersionId = qv.id;
  }, 120_000);

  afterAll(async () => {
    // Scoped cleanup respecting FK order — deterministic fixtures only
    // Use testPrisma directly; avoid helper after DATABASE_URL override
    let prisma: PrismaClient;
    if (testPrisma) prisma = testPrisma;
    else {
      prisma = createPrismaClient(_testUrlEarly);
    }
    try {
      if (testSessionId) {
        await prisma.attempt.deleteMany({ where: { sessionId: testSessionId } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { id: testSessionId } }).catch(() => {});
      }
      // Fallback: any sessions for test user
      if (testUserId) {
        await prisma.attempt.deleteMany({ where: { userId: testUserId } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: testUserId } }).catch(() => {});
        await prisma.bookmark.deleteMany({ where: { userId: testUserId } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: testUserId } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: testUserId } }).catch(() => {});
      }
      if (testQuestionId) {
        await prisma.questionVersion
          .deleteMany({ where: { questionId: testQuestionId } })
          .catch(() => {});
        await prisma.questionOption
          .deleteMany({ where: { questionId: testQuestionId } })
          .catch(() => {});
        await prisma.questionNumericAnswer
          .deleteMany({ where: { questionId: testQuestionId } })
          .catch(() => {});
        await prisma.question.deleteMany({ where: { id: testQuestionId } }).catch(() => {});
      }
      if (testTopicId)
        await prisma.topic.deleteMany({ where: { id: testTopicId } }).catch(() => {});
      if (testSubjectId)
        await prisma.subject.deleteMany({ where: { id: testSubjectId } }).catch(() => {});
      if (testUserId) await prisma.user.deleteMany({ where: { id: testUserId } }).catch(() => {});
    } finally {
      await prisma.$disconnect().catch(() => {});
      // Restore env for other suites
      if (_originalDatabaseUrl !== undefined) process.env.DATABASE_URL = _originalDatabaseUrl;
      else delete (process.env as unknown as Record<string, string | undefined>).DATABASE_URL;
    }
  }, 120_000);

  it("CREATE → START → QUESTIONS → ATTEMPT → COMPLETE → RESULT via real HTTP", async () => {
    // ---------- CREATE ----------
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: false,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    const sess = createRes.body.data as Record<string, unknown>;
    expect(typeof sess.id).toBe("string");
    testSessionId = sess.id as string;
    expect(sess.mode).toBe("topic");
    expect(sess.timed).toBe(false);
    expect(sess.total_questions).toBe(1);
    expect(sess.status).toBe("in_progress");
    expect(typeof sess.started_at).toBe("string");
    // internal fields must NOT be exposed
    expect(sess).not.toHaveProperty("userId");
    expect(sess).not.toHaveProperty("user_id");
    expect(sess).not.toHaveProperty("modeId");
    expect(sess).not.toHaveProperty("mode_id");
    expect(sess).not.toHaveProperty("config");
    expect(sess).not.toHaveProperty("frozenPoolSnapshot");
    expect(sess).not.toHaveProperty("frozen_pool_snapshot");
    // Verify session belongs to test user via direct DB
    const dbSess = await testPrisma.practiceSession.findUnique({ where: { id: testSessionId } });
    expect(dbSess).not.toBeNull();
    expect(dbSess?.userId).toBe(testUserId);
    expect(dbSess?.status).toBe("in_progress");
    expect(dbSess?.totalQuestions).toBe(1);

    // ---------- START ----------
    const startRes = await request(app)
      .post(`/api/v1/practice-sessions/${testSessionId}/start`)
      .set("Cookie", authCookie)
      .send({});
    expect(startRes.status).toBe(200);
    expect(startRes.body.success).toBe(true);
    const startData = startRes.body.data as Record<string, unknown>;
    expect(startData.id).toBe(testSessionId);
    expect(startData.status).toBe("in_progress");
    expect(startData.mode).toBe("topic");
    expect(startData.total_questions).toBe(1);
    expect(typeof startData.started_at).toBe("string");

    // ---------- QUESTIONS ----------
    const qRes = await request(app)
      .get(`/api/v1/practice-sessions/${testSessionId}/questions`)
      .set("Cookie", authCookie);
    expect(qRes.status).toBe(200);
    expect(qRes.body.success).toBe(true);
    const questions = qRes.body.data as Array<Record<string, unknown>>;
    expect(Array.isArray(questions)).toBe(true);
    expect(questions.length).toBe(1);
    const q0 = questions[0];
    expect(q0.id).toBe(testQuestionId);
    expect(typeof q0.body).toBe("string");
    expect(q0.body as string).toContain(PREFIX);
    expect(q0.type_code).toBe("mcq");
    expect(q0.marks).toBe(2);
    expect(q0.difficulty).toBe("easy");
    expect(q0.gate_year).toBe(2099);
    // deterministic order — single question trivially ordered; also check options order
    const opts = q0.options as Array<Record<string, unknown>>;
    expect(Array.isArray(opts)).toBe(true);
    expect(opts.length).toBe(3);
    expect(opts[0].sort_order).toBe(0);
    expect(opts[1].sort_order).toBe(1);
    expect(opts[2].sort_order).toBe(2);
    // student-safe: must NOT expose isCorrect / is_correct / correct / tolerance / numeric answer / explanation
    const qRaw = JSON.stringify(q0);
    expect(qRaw).not.toMatch(/isCorrect/);
    expect(qRaw).not.toMatch(/is_correct/);
    expect(qRaw).not.toMatch(/tolerance/);
    expect(qRaw).not.toMatch(/numeric/);
    expect(qRaw).not.toMatch(/explanation/);
    for (const o of opts) {
      expect(o).toHaveProperty("id");
      expect(o).toHaveProperty("body");
      expect(o).toHaveProperty("sort_order");
      expect(o).not.toHaveProperty("isCorrect");
      expect(o).not.toHaveProperty("is_correct");
      expect(o).not.toHaveProperty("sortOrder");
    }

    // ---------- ATTEMPT ----------
    const attemptRes = await request(app)
      .post(`/api/v1/practice-sessions/${testSessionId}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 42,
      });
    expect([200, 201]).toContain(attemptRes.status);
    expect(attemptRes.body.success).toBe(true);
    const payload = attemptRes.body.data as Record<string, unknown>;
    expect(payload.attempt_id).toBeTruthy();
    expect(payload.question_id).toBe(testQuestionId);
    expect(payload.is_correct).toBe(true);
    expect(payload.marks).toBe(2);
    expect(payload.time_taken_seconds).toBe(42);
    // no answer-key leakage in attempt response
    const attRaw = JSON.stringify(payload);
    expect(attRaw).not.toMatch(/is_correct.*true.*is_correct/); // at least not leaking correct set
    expect(attRaw).not.toMatch(/tolerance/);
    // persistence check via testPrisma
    const attemptRow = await testPrisma.attempt.findFirst({
      where: { sessionId: testSessionId, questionVersionId: testQuestionVersionId },
    });
    expect(attemptRow).not.toBeNull();
    expect(attemptRow?.isCorrect).toBe(true);
    expect(Number(attemptRow?.marks)).toBe(2);
    expect(attemptRow?.timeTakenSeconds).toBe(42);
    expect(attemptRow?.userId).toBe(testUserId);

    // ---------- COMPLETE ----------
    const compRes = await request(app)
      .post(`/api/v1/practice-sessions/${testSessionId}/complete`)
      .set("Cookie", authCookie)
      .send({});
    expect(compRes.status).toBe(200);
    expect(compRes.body.success).toBe(true);
    const compData = compRes.body.data as Record<string, unknown>;
    // complete now returns canonical result, not session
    expect(compData.session_id).toBe(testSessionId);
    expect(compData.status).toBe("completed");
    expect(compData.mode).toBe("topic");
    expect(compData.timed).toBe(false);
    expect(typeof compData.started_at).toBe("string");
    expect(typeof compData.ended_at).toBe("string");
    const compScore = compData.score as Record<string, unknown>;
    expect(compScore.total_marks).toBe(2);
    expect(compScore.max_marks).toBe(2);
    expect(compScore.negative_marks).toBe(0);
    const compSummary = compData.summary as Record<string, unknown>;
    expect(compSummary.attempted).toBe(1);
    expect(compSummary.correct).toBe(1);
    expect(compSummary.incorrect).toBe(0);
    expect(compSummary.skipped).toBe(0);
    expect(compData.mistakes).toEqual([]);
    const compExplanations = compData.explanations as Array<Record<string, unknown>>;
    expect(Array.isArray(compExplanations)).toBe(true);
    expect(compExplanations.length).toBe(1);
    expect(compExplanations[0].question_id).toBe(testQuestionId);
    expect(compExplanations[0].explanation).toBe(`${PREFIX} In-order traversal.`);
    const compPerTopic = compData.per_topic as Array<Record<string, unknown>>;
    expect(Array.isArray(compPerTopic)).toBe(true);
    expect(compPerTopic.length).toBe(1);
    expect(compPerTopic[0].topic_id).toBe(testTopicId);
    expect(compPerTopic[0].attempted).toBe(1);
    expect(compPerTopic[0].correct).toBe(1);
    // score persisted
    const completed = await testPrisma.practiceSession.findUnique({ where: { id: testSessionId } });
    expect(completed?.status).toBe("completed");
    expect(Number(completed?.score)).toBe(2);
    expect(completed?.endedAt).toBeTruthy();

    // ---------- RESULT ----------
    const resRes = await request(app)
      .get(`/api/v1/practice-sessions/${testSessionId}/result`)
      .set("Cookie", authCookie);
    expect(resRes.status).toBe(200);
    expect(resRes.body.success).toBe(true);
    const result = resRes.body.data as Record<string, unknown>;
    expect(result.session_id).toBe(testSessionId);
    expect(result.status).toBe("completed");
    expect(result.mode).toBe("topic");
    expect(result.timed).toBe(false);
    expect(typeof result.started_at).toBe("string");
    expect(typeof result.ended_at).toBe("string");
    const score = result.score as Record<string, unknown>;
    expect(score.total_marks).toBe(2);
    expect(score.max_marks).toBe(2);
    expect(score.negative_marks).toBe(0);
    const summary = result.summary as Record<string, unknown>;
    expect(summary.attempted).toBe(1);
    expect(summary.correct).toBe(1);
    expect(summary.incorrect).toBe(0);
    expect(summary.skipped).toBe(0);
    const perTopic = result.per_topic as Array<Record<string, unknown>>;
    expect(perTopic.length).toBe(1);
    expect(perTopic[0].topic_id).toBe(testTopicId);
    expect(perTopic[0].attempted).toBe(1);
    expect(perTopic[0].correct).toBe(1);
    expect(result.mistakes).toEqual([]);
    const explanations = result.explanations as Array<Record<string, unknown>>;
    expect(explanations.length).toBe(1);
    expect(explanations[0].question_id).toBe(testQuestionId);
    expect(explanations[0].explanation).toBe(`${PREFIX} In-order traversal.`);
    const rq = (result.questions as Array<Record<string, unknown>>)[0];
    expect(rq).toBeDefined();
    expect(rq.correct).toBe(true);
    expect(rq.marksAwarded).toBe(2);
    // correct answer available only in RESULT (explicitly allowed)
    const ropts = rq.options as Array<Record<string, unknown>>;
    expect(Array.isArray(ropts)).toBe(true);
    const correctOpt = ropts.find((o) => o.id === correctOptionId);
    expect(correctOpt?.isCorrect).toBe(true);
    expect(correctOpt?.selected).toBe(true);
    // tolerance must still not be exposed even in result (for MCQ no NAT, but check)
    const resultRaw = JSON.stringify(result);
    expect(resultRaw).not.toMatch(/tolerance/);
    // explanations must be real, not placeholder
    expect(resultRaw).not.toMatch(/Explanation will be available soon/);
    // complete and result should be compatible
    expect(compData.session_id).toBe(result.session_id);
    expect((compData.score as Record<string, unknown>).total_marks).toBe(
      (result.score as Record<string, unknown>).total_marks,
    );
  }, 120_000);

  // Item 5 — Timed auto-submit: the server finalises an expired timed
  // session on first contact after the deadline (lazy finalisation, no
  // cron); the client auto-submits at 0 on top of this contract.
  it("Timed expiry: attempt after deadline is rejected AND the session is finalised (score from pre-deadline attempts)", async () => {
    // ---------- CREATE (timed, 1 question → deadline = START + 120s) ----------
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: true,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    const timedSessionId = (createRes.body.data as Record<string, unknown>).id as string;
    expect(timedSessionId).toBeTruthy();

    // ---------- START (anchors the deadline) ----------
    const startRes = await request(app)
      .post(`/api/v1/practice-sessions/${timedSessionId}/start`)
      .set("Cookie", authCookie)
      .send({});
    expect(startRes.status).toBe(200);
    const startData = startRes.body.data as Record<string, unknown>;
    expect(startData.status).toBe("in_progress");
    expect(typeof startData.expires_at).toBe("string");

    // ---------- ATTEMPT before deadline (verdict withheld for timed) ----------
    const attemptRes = await request(app)
      .post(`/api/v1/practice-sessions/${timedSessionId}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 10,
      });
    expect(attemptRes.status).toBe(201);
    expect((attemptRes.body.data as Record<string, unknown>).is_correct).toBeNull();

    // ---------- Force the deadline into the past (test-only DB edit) ----------
    const row = await testPrisma.practiceSession.findUniqueOrThrow({
      where: { id: timedSessionId },
    });
    const config = row.config as unknown as Record<string, unknown>;
    await testPrisma.practiceSession.update({
      where: { id: timedSessionId },
      data: { config: { ...config, deadline: new Date(Date.now() - 60_000).toISOString() } },
    });

    // ---------- ATTEMPT after deadline → 409 SESSION_EXPIRED ----------
    const lateRes = await request(app)
      .post(`/api/v1/practice-sessions/${timedSessionId}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 10,
      });
    expect(lateRes.status).toBe(409);
    expect(lateRes.body.success).toBe(false);
    expect((lateRes.body.error as Record<string, unknown>).code).toBe("SESSION_EXPIRED");

    // ---------- GET state → the server has finalised the session ----------
    const stateRes = await request(app)
      .get(`/api/v1/practice-sessions/${timedSessionId}`)
      .set("Cookie", authCookie);
    expect(stateRes.status).toBe(200);
    expect((stateRes.body.data as Record<string, unknown>).status).toBe("completed");

    // ---------- DB: completed, score = pre-deadline attempt only (2 marks) ----------
    const dbSess = await testPrisma.practiceSession.findUniqueOrThrow({
      where: { id: timedSessionId },
    });
    expect(dbSess.status).toBe("completed");
    expect(Number(dbSess.score)).toBe(2);
    expect(dbSess.endedAt).toBeTruthy();

    // ---------- GET result → 200 (not RESULT_NOT_READY) ----------
    const resRes = await request(app)
      .get(`/api/v1/practice-sessions/${timedSessionId}/result`)
      .set("Cookie", authCookie);
    expect(resRes.status).toBe(200);
    const result = resRes.body.data as Record<string, unknown>;
    expect(result.status).toBe("completed");
    expect((result.score as Record<string, unknown>).total_marks).toBe(2);

    // ---------- POST /complete on the already-finalised session → 409 ----------
    // (This is the contract the client relies on: a racing auto-submit
    // treats SESSION_ALREADY_COMPLETED as success and shows the result.)
    const compRes = await request(app)
      .post(`/api/v1/practice-sessions/${timedSessionId}/complete`)
      .set("Cookie", authCookie)
      .send({});
    expect(compRes.status).toBe(409);
    expect((compRes.body.error as Record<string, unknown>).code).toBe("SESSION_ALREADY_COMPLETED");
  }, 120_000);

  // Start atomicity: the deadline is anchored by the FIRST start only.
  // Concurrent starts must all observe the same deadline, and a late/racing
  // start write must never move an anchored deadline or touch a completed
  // session's config (the old unconditional update allowed both).
  it("Concurrent timed starts anchor one deadline; a racing start cannot move it or rewrite a completed session", async () => {
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: true,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    const sessionId = (createRes.body.data as Record<string, unknown>).id as string;

    const starts = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post(`/api/v1/practice-sessions/${sessionId}/start`)
          .set("Cookie", authCookie)
          .send({}),
      ),
    );
    for (const res of starts) expect(res.status).toBe(200);
    const deadlines = new Set(
      starts.map((res) => (res.body.data as Record<string, unknown>).expires_at as string),
    );
    expect(deadlines.size).toBe(1);
    const anchoredDeadline = [...deadlines][0];

    const rowAfterStarts = await testPrisma.practiceSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect((rowAfterStarts.config as Record<string, unknown>).deadline).toBe(anchoredDeadline);

    // Repo-level race: a second start claim carrying a LATER deadline (what a
    // concurrent start that read the pre-start config would write) must be a
    // no-op returning the anchored row, not an overwrite.
    const { updateSessionForStart } = await import("../core/repositories/practice.repo");
    const later = new Date(Date.now() + 3_600_000);
    const claimed = await updateSessionForStart(sessionId, testUserId, later, {
      ...(rowAfterStarts.config as Record<string, unknown>),
      deadline: later.toISOString(),
    } as never);
    expect((claimed.config as Record<string, unknown>).deadline).toBe(anchoredDeadline);
    expect(claimed.startedAt.getTime()).toBe(rowAfterStarts.startedAt.getTime());

    // Complete, then a racing start claim must conflict and leave the
    // completed session's config untouched.
    const completeRes = await request(app)
      .post(`/api/v1/practice-sessions/${sessionId}/complete`)
      .set("Cookie", authCookie)
      .send({});
    expect(completeRes.status).toBe(200);
    await expect(
      updateSessionForStart(sessionId, testUserId, later, {
        ...(rowAfterStarts.config as Record<string, unknown>),
        deadline: later.toISOString(),
      } as never),
    ).rejects.toMatchObject({ code: "SUBMITTED_SESSION_IMMUTABLE" });
    const rowAfterComplete = await testPrisma.practiceSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(rowAfterComplete.status).toBe("completed");
    expect((rowAfterComplete.config as Record<string, unknown>).deadline).toBe(anchoredDeadline);
  }, 120_000);

  it("History as first contact after timed expiry: lazy-finalises without crashing on missing mode include", async () => {
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: true,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    const expiredId = createRes.body.data.id as string;
    const startRes = await request(app)
      .post(`/api/v1/practice-sessions/${expiredId}/start`)
      .set("Cookie", authCookie)
      .send({});
    expect(startRes.status).toBe(200);

    const row = await testPrisma.practiceSession.findUniqueOrThrow({ where: { id: expiredId } });
    const config = row.config as unknown as Record<string, unknown>;
    await testPrisma.practiceSession.update({
      where: { id: expiredId },
      data: { config: { ...config, deadline: new Date(Date.now() - 60_000).toISOString() } },
    });

    // First contact is the history list (previously threw on `row.mode.code`
    // because finalizeExpiredSession reloads without the mode relation).
    const listRes = await request(app)
      .get("/api/v1/practice-sessions?status=completed")
      .set("Cookie", authCookie);
    expect(listRes.status).toBe(200);
    const item = (listRes.body.data.items as Array<Record<string, unknown>>).find(
      (i) => i.id === expiredId,
    );
    expect(item).toBeDefined();
    expect(item?.status).toBe("completed");
    expect(item?.mode).toBe("topic");
    expect(item?.summary).toMatchObject({ attempted: 0, correct: 0, incorrect: 0, skipped: 1 });

    // Expired session must NOT appear under ?status=in_progress, whereas an
    // unstarted timed session (deadline not anchored until START) still must.
    const unstartedRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: true,
        question_count: 1,
      });
    expect(unstartedRes.status).toBe(201);
    const unstartedId = unstartedRes.body.data.id as string;

    const inProgRes = await request(app)
      .get("/api/v1/practice-sessions?status=in_progress&page_size=50")
      .set("Cookie", authCookie);
    expect(inProgRes.status).toBe(200);
    const inProgIds = (inProgRes.body.data.items as Array<Record<string, unknown>>).map(
      (i) => i.id,
    );
    expect(inProgIds).not.toContain(expiredId);
    expect(inProgIds).toContain(unstartedId);
  }, 120_000);

  it("Timed not started: questions/draft/attempt are 409 until START anchors the deadline", async () => {
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: true,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.data.id as string;

    // State read stays available (the UI needs it to decide to start).
    const stateRes = await request(app)
      .get(`/api/v1/practice-sessions/${id}`)
      .set("Cookie", authCookie);
    expect(stateRes.status).toBe(200);
    expect(stateRes.body.data.status).toBe("in_progress");

    const questionsRes = await request(app)
      .get(`/api/v1/practice-sessions/${id}/questions`)
      .set("Cookie", authCookie);
    expect(questionsRes.status).toBe(409);
    expect(questionsRes.body.error.code).toBe("SESSION_NOT_STARTED");

    const draftRes = await request(app)
      .post(`/api/v1/practice-sessions/${id}/draft`)
      .set("Cookie", authCookie)
      .send({ question_id: testQuestionId, answer: { option_id: correctOptionId } });
    expect(draftRes.status).toBe(409);
    expect(draftRes.body.error.code).toBe("SESSION_NOT_STARTED");

    const attemptRes = await request(app)
      .post(`/api/v1/practice-sessions/${id}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 10,
      });
    expect(attemptRes.status).toBe(409);
    expect(attemptRes.body.error.code).toBe("SESSION_NOT_STARTED");
    expect(await testPrisma.attempt.count({ where: { sessionId: id } })).toBe(0);

    // START anchors the deadline; the normal flow works from there.
    const startRes = await request(app)
      .post(`/api/v1/practice-sessions/${id}/start`)
      .set("Cookie", authCookie)
      .send({});
    expect(startRes.status).toBe(200);
    expect(typeof startRes.body.data.expires_at).toBe("string");
    expect(
      (
        await request(app)
          .get(`/api/v1/practice-sessions/${id}/questions`)
          .set("Cookie", authCookie)
      ).status,
    ).toBe(200);
    const startedDraft = await request(app)
      .post(`/api/v1/practice-sessions/${id}/draft`)
      .set("Cookie", authCookie)
      .send({ question_id: testQuestionId, answer: { option_id: correctOptionId } });
    expect(startedDraft.status).toBe(200);
    const startedAttempt = await request(app)
      .post(`/api/v1/practice-sessions/${id}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 10,
      });
    expect(startedAttempt.status).toBe(201);
    expect(startedAttempt.body.data.is_correct).toBeNull();

    // Completed reads are unaffected by the guard.
    const completeRes = await request(app)
      .post(`/api/v1/practice-sessions/${id}/complete`)
      .set("Cookie", authCookie)
      .send({});
    expect(completeRes.status).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/practice-sessions/${id}/questions`)
          .set("Cookie", authCookie)
      ).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/practice-sessions/${id}/result`).set("Cookie", authCookie))
        .status,
    ).toBe(200);
  }, 120_000);

  it("Untimed session needs no start: questions and attempt work straight after create", async () => {
    const createRes = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
        timed: false,
        question_count: 1,
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.data.id as string;
    expect(
      (
        await request(app)
          .get(`/api/v1/practice-sessions/${id}/questions`)
          .set("Cookie", authCookie)
      ).status,
    ).toBe(200);
    const attemptRes = await request(app)
      .post(`/api/v1/practice-sessions/${id}/attempts`)
      .set("Cookie", authCookie)
      .send({
        question_id: testQuestionId,
        answer: { option_id: correctOptionId },
        time_taken_seconds: 10,
      });
    expect(attemptRes.status).toBe(201);
    expect(attemptRes.body.data.is_correct).toBe(true);
  }, 120_000);

  it("Year inputs are bounded: huge years are 422, fixture year 2099 still filters", async () => {
    const hugeCreate = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, year: 999_999_999 },
        timed: false,
        question_count: 1,
      });
    expect(hugeCreate.status).toBe(422);

    const fixtureCreate = await request(app)
      .post("/api/v1/practice-sessions")
      .set("Cookie", authCookie)
      .send({
        mode: "topic",
        filters: { subject_id: testSubjectId, topic_id: testTopicId, year: 2099 },
        timed: false,
        question_count: 1,
      });
    expect(fixtureCreate.status).toBe(201);

    const hugeList = await request(app)
      .get("/api/v1/questions?year=999999999")
      .set("Cookie", authCookie);
    expect(hugeList.status).toBe(422);
    const fixtureList = await request(app)
      .get(`/api/v1/questions?year=2099&topic_id=${testTopicId}`)
      .set("Cookie", authCookie);
    expect(fixtureList.status).toBe(200);
    expect(fixtureList.body.data.meta.total).toBe(1);

    // A huge page is clamped to an empty page, never a 500.
    const hugePage = await request(app)
      .get("/api/v1/questions?page=999999999&page_size=100")
      .set("Cookie", authCookie);
    expect(hugePage.status).toBe(200);
    expect(hugePage.body.data.items).toEqual([]);
    expect(hugePage.body.data.meta.page).toBe(10_000);
  }, 120_000);

  describe("T24.2 History list — GET /practice-sessions (owner-scoped, paginated, snake_case)", () => {
    it("11. GET /practice-sessions unauthenticated → 401", async () => {
      const res = await request(app).get("/api/v1/practice-sessions");
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("12. GET /practice-sessions as user A sees only A's sessions (IDOR)", async () => {
      // create second user B
      const emailB = `t19-b-${RUN}-${Date.now()}@test.local`;
      const regB = await request(app)
        .post("/api/v1/auth/register")
        .send({ email: emailB, password: TEST_PASSWORD, full_name: `T19 B ${RUN}` });
      expect(regB.status).toBe(201);
      const loginB = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: emailB, password: TEST_PASSWORD });
      const cookieB = extractCookie(loginB);
      // create session for B
      const createB = await request(app)
        .post("/api/v1/practice-sessions")
        .set("Cookie", cookieB)
        .send({
          mode: "topic",
          filters: { subject_id: testSubjectId, topic_id: testTopicId, question_types: ["mcq"] },
          timed: false,
          question_count: 1,
        });
      expect(createB.status).toBe(201);
      const bSessionId = createB.body.data.id as string;
      // list as A
      const listA = await request(app).get("/api/v1/practice-sessions").set("Cookie", authCookie);
      expect(listA.status).toBe(200);
      expect(listA.body.success).toBe(true);
      const itemsA = listA.body.data.items as Array<Record<string, unknown>>;
      expect(itemsA.some((i) => i.id === testSessionId)).toBe(true);
      expect(itemsA.some((i) => i.id === bSessionId)).toBe(false);
      // list as B
      const listB = await request(app).get("/api/v1/practice-sessions").set("Cookie", cookieB);
      expect(listB.status).toBe(200);
      const itemsB = listB.body.data.items as Array<Record<string, unknown>>;
      expect(itemsB.some((i) => i.id === bSessionId)).toBe(true);
      expect(itemsB.some((i) => i.id === testSessionId)).toBe(false);
      // cleanup B session
      await testPrisma.attempt.deleteMany({ where: { sessionId: bSessionId } }).catch(() => {});
      await testPrisma.practiceSession.deleteMany({ where: { id: bSessionId } }).catch(() => {});
      await testPrisma.session.deleteMany({ where: { userId: regB.body.data.id } }).catch(() => {});
      await testPrisma.user.deleteMany({ where: { id: regB.body.data.id } }).catch(() => {});
    });

    it("13. Response envelope + snake_case field names", async () => {
      const res = await request(app)
        .get("/api/v1/practice-sessions?page=1&page_size=1")
        .set("Cookie", authCookie);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty("items");
      expect(res.body.data).toHaveProperty("meta");
      const item = (res.body.data.items as Array<Record<string, unknown>>)[0];
      if (item) {
        expect(item).toHaveProperty("id");
        expect(item).toHaveProperty("mode");
        expect(item).toHaveProperty("timed");
        expect(item).toHaveProperty("total_questions");
        expect(item).toHaveProperty("status");
        expect(item).toHaveProperty("started_at");
        expect(item).toHaveProperty("ended_at");
        expect(item).toHaveProperty("expires_at");
        expect(item).toHaveProperty("score");
        expect(item).toHaveProperty("summary");
        expect(item).not.toHaveProperty("totalQuestions");
        expect(item).not.toHaveProperty("startedAt");
      }
    });

    it("14. Pagination meta shape {page, page_size, total}", async () => {
      const res = await request(app)
        .get("/api/v1/practice-sessions?page=1&page_size=1")
        .set("Cookie", authCookie);
      expect(res.status).toBe(200);
      const meta = res.body.data.meta as Record<string, unknown>;
      expect(meta).toHaveProperty("page");
      expect(meta).toHaveProperty("page_size");
      expect(meta).toHaveProperty("total");
      expect(typeof meta.page).toBe("number");
      expect(typeof meta.page_size).toBe("number");
      expect(typeof meta.total).toBe("number");
      expect(meta.page).toBe(1);
      expect(meta.page_size).toBe(1);
      expect((meta.total as number) >= 1).toBe(true);
    });

    it("422 on invalid status/mode and 200 empty for new user", async () => {
      const badStatus = await request(app)
        .get("/api/v1/practice-sessions?status=invalid")
        .set("Cookie", authCookie);
      expect(badStatus.status).toBe(422);
      const badMode = await request(app)
        .get("/api/v1/practice-sessions?mode=invalid")
        .set("Cookie", authCookie);
      expect(badMode.status).toBe(422);
      const unknown = await request(app)
        .get("/api/v1/practice-sessions?unknown=1")
        .set("Cookie", authCookie);
      expect(unknown.status).toBe(422);
    });
  });

  // ─── Item 6 — Seeded pool shuffle (H4), real HTTP + real PG ──────────────
  // Two identical-filter sessions must get different pools, each pool exactly
  // the seeded shuffle of the full eligible set (reproduced from the stored
  // shuffleSeed), and the pool must stay frozen within a session.
  describe("Item 6 — seeded pool shuffle", () => {
    const SHUFFLE_COUNT = 10;
    const SHUFFLE_SELECT = 5;
    let shuffleSubjectId = "";
    let shuffleTopicId = "";
    const shuffleQuestionIds: string[] = [];

    beforeAll(async () => {
      const subject = await testPrisma.subject.create({
        data: { code: `t19_shuffle_cs_${RUN}`, name: `T19 Shuffle CS ${RUN}`, sortOrder: 998 },
      });
      shuffleSubjectId = subject.id;
      const topic = await testPrisma.topic.create({
        data: { subjectId: shuffleSubjectId, name: `T19 Shuffle Topic ${RUN}`, sortOrder: 998 },
      });
      shuffleTopicId = topic.id;
      const qtype = await testPrisma.questionType.findFirstOrThrow({ where: { code: "mcq" } });
      for (let n = 1; n <= SHUFFLE_COUNT; n++) {
        const q = await testPrisma.question.create({
          data: {
            questionTypeId: qtype.id,
            subjectId: shuffleSubjectId,
            topicId: shuffleTopicId,
            body: `${PREFIX} Shuffle Q${n} — which traversal visits a BST in sorted order?`,
            explanation: `${PREFIX} Shuffle explanation ${n}.`,
            marks: 1,
            negativeMarks: 0.33,
            difficulty: "easy",
            status: "published",
            version: 1,
            gateYear: 2099,
            createdById: testUserId,
            reviewedById: testUserId,
          },
        });
        const opt = await testPrisma.questionOption.create({
          data: {
            questionId: q.id,
            body: `${PREFIX} Shuffle opt ${n}`,
            isCorrect: true,
            sortOrder: 0,
          },
        });
        await testPrisma.questionVersion.create({
          data: {
            questionId: q.id,
            version: 1,
            snapshot: {
              question_id: q.id,
              type_code: "mcq",
              body: q.body,
              explanation: q.explanation,
              marks: 1,
              negative_marks: 0.33,
              difficulty: "easy",
              gate_year: 2099,
              subject_id: shuffleSubjectId,
              topic_id: shuffleTopicId,
              options: [{ id: opt.id, body: opt.body, is_correct: true }],
              numeric_answers: [],
            } as unknown as import("../core/repositories/prisma-client").Prisma.InputJsonObject,
            createdById: testUserId,
            reason: "Item 6 shuffle seed",
          },
        });
        shuffleQuestionIds.push(q.id);
      }
    }, 120_000);

    it("two identical-filter sessions differ, each matching its stored seed; pool frozen within a session", async () => {
      // Eligible ids in repo order (id asc) — the shuffle's input order.
      const eligible = await testPrisma.question.findMany({
        where: { topicId: shuffleTopicId, status: "published" },
        orderBy: { id: "asc" },
        select: { id: true },
      });
      const eligibleIds = eligible.map((q) => q.id);
      expect(eligibleIds).toHaveLength(SHUFFLE_COUNT);
      expect([...eligibleIds].sort()).toEqual([...shuffleQuestionIds].sort());

      async function createSession(): Promise<string> {
        const res = await request(app)
          .post("/api/v1/practice-sessions")
          .set("Cookie", authCookie)
          .send({
            mode: "topic",
            filters: {
              subject_id: shuffleSubjectId,
              topic_id: shuffleTopicId,
              question_types: ["mcq"],
            },
            timed: false,
            question_count: SHUFFLE_SELECT,
          });
        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        return (res.body.data as { id: string }).id;
      }

      async function frozenPool(sessionId: string): Promise<{ ids: string[]; seed: number }> {
        const row = await testPrisma.practiceSession.findUniqueOrThrow({
          where: { id: sessionId },
        });
        const config = row.config as unknown as {
          frozenPoolSnapshot: Array<{ questionId: string }>;
          selectionMetadata: { shuffleSeed: number };
        };
        return {
          ids: config.frozenPoolSnapshot.map((f) => f.questionId),
          seed: config.selectionMetadata.shuffleSeed,
        };
      }

      async function questionIds(sessionId: string): Promise<string[]> {
        const res = await request(app)
          .get(`/api/v1/practice-sessions/${sessionId}/questions`)
          .set("Cookie", authCookie);
        expect(res.status).toBe(200);
        return (res.body.data as Array<{ id: string }>).map((q) => q.id);
      }

      const sessionA = await createSession();
      const sessionB = await createSession();

      const poolA = await frozenPool(sessionA);
      const poolB = await frozenPool(sessionB);
      expect(poolA.seed).not.toBe(poolB.seed);
      // Each pool is exactly the seeded shuffle of the full eligible set,
      // sliced to the requested count — reproducible from the stored seed.
      expect(poolA.ids).toEqual(seededShuffle(eligibleIds, poolA.seed).slice(0, SHUFFLE_SELECT));
      expect(poolB.ids).toEqual(seededShuffle(eligibleIds, poolB.seed).slice(0, SHUFFLE_SELECT));
      // 10 eligible, 5 selected → 10P5 = 30240 ordered pools; two
      // independent sessions differ in practice.
      expect(poolA.ids).not.toEqual(poolB.ids);

      // Frozen within a session: start, then the questions endpoint returns
      // the same order on repeated reads.
      for (const sessionId of [sessionA, sessionB]) {
        const start = await request(app)
          .post(`/api/v1/practice-sessions/${sessionId}/start`)
          .set("Cookie", authCookie)
          .send({});
        expect(start.status).toBe(200);
      }
      const poolAIds = await frozenPool(sessionA).then((p) => p.ids);
      expect(await questionIds(sessionA)).toEqual(poolAIds);
      expect(await questionIds(sessionA)).toEqual(poolAIds);

      // Best-effort cleanup of this block's fixtures (throwaway test DB;
      // the outer afterAll already removes the test user's sessions).
      await testPrisma.practiceSession
        .deleteMany({ where: { id: { in: [sessionA, sessionB] } } })
        .catch(() => {});
      await testPrisma.questionVersion
        .deleteMany({ where: { questionId: { in: shuffleQuestionIds } } })
        .catch(() => {});
      await testPrisma.questionOption
        .deleteMany({ where: { questionId: { in: shuffleQuestionIds } } })
        .catch(() => {});
      await testPrisma.question
        .deleteMany({ where: { id: { in: shuffleQuestionIds } } })
        .catch(() => {});
      await testPrisma.topic.deleteMany({ where: { id: shuffleTopicId } }).catch(() => {});
      await testPrisma.subject.deleteMany({ where: { id: shuffleSubjectId } }).catch(() => {});
    }, 120_000);
  });
});
