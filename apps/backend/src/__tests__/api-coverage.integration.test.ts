// API pass (2026-12-13) — HTTP coverage for routes that previously had no
// HTTP test or no success-path test (see API-INVENTORY §4): health/CSP,
// subjects/questions reads, practice attempts read, analytics/dashboard,
// admin taxonomy/question/import/users/audit success paths, logout, plus the
// 404 catch-all and malformed/oversized JSON. Real Express → Service → Repo →
// Prisma → isolated PG. All content is clearly synthetic test fixture data
// (never GATE content); everything is unique per run and deleted afterwards,
// and assertions are scoped to this run's rows so shared-DB neighbours and
// seed counts cannot flake them.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";

const _testUrlEarly = getTestDatabaseUrl();
const _originalDatabaseUrl = process.env.DATABASE_URL;
process.env.DATABASE_URL = _testUrlEarly;

let app: import("express").Express;
let testPrisma: PrismaClient;

const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 10_000).toString(36)}`;
const PREFIX = `[APICOV-${RUN}]`;
const PASSWORD = `ApicovTest123${RUN}`;
const CURRENT_YEAR = new Date().getUTCFullYear();
const MISSING_UUID = "00000000-0000-4000-8000-0000000000fe";

let subjectId = "";
let topicId = "";
let sourceId = "";
let publishedId = "";
let draftId = "";
let correctOptionId = "";
let practiceSessionId = "";
let adminId = "";
let targetUserId = "";
let targetEmail = "";
let cookieStudent = "";
let cookieOther = "";
let cookieAdmin = "";
let cookieMod = "";
let cookieTarget = "";
let cookieLogout = "";

const userIds: string[] = [];
const questionIds: string[] = [];
const topicIds: string[] = [];
const subjectIds: string[] = [];

type Row = Record<string, unknown>;

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

async function registerWithRole(roleCode: "student" | "moderator" | "admin", label: string) {
  const email = `apicov-${label}-${RUN}@test.local`;
  const reg = await request(app)
    .post("/api/v1/auth/register")
    .send({ email, password: PASSWORD, full_name: `${PREFIX} ${label}` });
  expect(reg.status).toBe(201);
  const id = reg.body.data.id as string;
  userIds.push(id);
  if (roleCode !== "student") {
    const role = await testPrisma.role.upsert({
      where: { code: roleCode },
      update: {},
      create: { code: roleCode, name: roleCode },
    });
    await testPrisma.user.update({ where: { id }, data: { roleId: role.id } });
  }
  const login = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(login.status).toBe(200);
  return { id, email, cookie: extractCookie(login) };
}

/** Unfiltered admin lists share the DB with other suites — page until our row. */
async function findInPagedList(path: string, cookie: string, id: string): Promise<Row | undefined> {
  for (let page = 1; page <= 50; page += 1) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await request(app)
      .get(`${path}${sep}page=${page}&page_size=100`)
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.meta.page).toBe(page);
    expect(res.body.data.meta.page_size).toBe(100);
    expect(typeof res.body.data.meta.total).toBe("number");
    const items = res.body.data.items as Row[];
    const found = items.find((row) => row.id === id);
    if (found) return found;
    if (items.length === 0 || page * 100 >= (res.body.data.meta.total as number)) return undefined;
  }
  return undefined;
}

describe("API coverage — previously untested routes (HTTP integration)", () => {
  beforeAll(async () => {
    const mod = await import("../index");
    app = (mod as unknown as { default: import("express").Express }).default;
    testPrisma = createPrismaClient(_testUrlEarly);
    await testPrisma.$connect();

    const qtype = await testPrisma.questionType.upsert({
      where: { code: "mcq" },
      update: {},
      create: {
        code: "mcq",
        name: "Multiple Choice",
        hasOptions: true,
        hasNumeric: false,
        supportsMultiple: false,
      },
    });
    const mode = await testPrisma.practiceMode.upsert({
      where: { code: "topic" },
      update: {},
      create: { code: "topic", name: "Topic" },
    });

    const subject = await testPrisma.subject.create({
      data: { code: `apicovm_${RUN}`, name: `${PREFIX} Synthetic Subject`, sortOrder: 997 },
    });
    subjectId = subject.id;
    subjectIds.push(subjectId);
    const topic = await testPrisma.topic.create({
      data: { subjectId, name: `${PREFIX} Synthetic Topic`, sortOrder: 997 },
    });
    topicId = topic.id;
    topicIds.push(topicId);
    // Synthetic source row only so ?question_number= filtering has a target;
    // no paper/shift, future fixture year, obviously not a real GATE source.
    const source = await testPrisma.questionSource.create({
      data: { name: `${PREFIX} synthetic fixture source`, examYear: 2099, questionNumber: 7 },
    });
    sourceId = source.id;

    const student = await registerWithRole("student", "student");
    cookieStudent = student.cookie;
    cookieOther = (await registerWithRole("student", "other")).cookie;
    cookieMod = (await registerWithRole("moderator", "mod")).cookie;
    const admin = await registerWithRole("admin", "admin");
    adminId = admin.id;
    cookieAdmin = admin.cookie;
    const target = await registerWithRole("student", "target");
    targetUserId = target.id;
    targetEmail = target.email;
    cookieTarget = target.cookie;
    cookieLogout = (await registerWithRole("student", "logout")).cookie;

    const published = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId,
        topicId,
        sourceId,
        body: `${PREFIX} Synthetic published fixture question`,
        explanation: `${PREFIX} Synthetic fixture explanation`,
        marks: 1,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: adminId,
        reviewedById: adminId,
        options: {
          create: [
            { body: "Synthetic correct option", isCorrect: true, sortOrder: 1 },
            { body: "Synthetic wrong option", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
      include: { options: { orderBy: { sortOrder: "asc" } } },
    });
    publishedId = published.id;
    questionIds.push(publishedId);
    correctOptionId = published.options[0].id;
    const version = await testPrisma.questionVersion.create({
      data: {
        questionId: publishedId,
        version: 1,
        snapshot: {
          question_id: publishedId,
          type_code: "mcq",
          body: published.body,
          marks: 1,
          difficulty: "easy",
          options: published.options.map((o) => ({ id: o.id, is_correct: o.isCorrect })),
        } as never,
        createdById: adminId,
      },
    });

    const draft = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId,
        topicId,
        body: `${PREFIX} Synthetic draft fixture question`,
        explanation: `${PREFIX} Synthetic draft explanation`,
        marks: 1,
        status: "draft",
        version: 1,
        gateYear: 2099,
        createdById: adminId,
        options: {
          create: [
            { body: "Synthetic draft correct", isCorrect: true, sortOrder: 1 },
            { body: "Synthetic draft wrong", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
    draftId = draft.id;
    questionIds.push(draftId);

    // Student: 5 graded attempts on the fixture topic, 1 correct (accuracy
    // 0.2, avg 30s) — enough for the weak-topic rule (>=5, <0.45). One
    // attempt per completed untimed session (unique session+version).
    const now = Date.now();
    for (let i = 0; i < 5; i += 1) {
      const session = await testPrisma.practiceSession.create({
        data: {
          userId: student.id,
          modeId: mode.id,
          config: {},
          timed: false,
          totalQuestions: 1,
          status: "completed",
          startedAt: new Date(now - (4 - i) * 60_000),
        },
      });
      if (i === 0) practiceSessionId = session.id;
      await testPrisma.attempt.create({
        data: {
          sessionId: session.id,
          userId: student.id,
          questionVersionId: version.id,
          sequence: 1,
          selectedAnswers: {
            values: [i === 0 ? correctOptionId : published.options[1].id],
            __answerState: "answered",
          },
          isCorrect: i === 0,
          marks: i === 0 ? 1 : 0,
          timeTakenSeconds: (i + 1) * 10,
          answeredAt: new Date(now),
        },
      });
    }
  }, 120_000);

  afterAll(async () => {
    const prisma = testPrisma ?? createPrismaClient(_testUrlEarly);
    try {
      // Fallback sweep by this run's prefix so a mid-test failure (e.g. an
      // imported question whose id was never captured) cannot leak rows.
      const stray = await prisma.question
        .findMany({ where: { body: { contains: PREFIX } }, select: { id: true } })
        .catch(() => []);
      const allQuestionIds = [...new Set([...questionIds, ...stray.map((q) => q.id)])];
      for (const uid of userIds) {
        await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.xpEvent.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
      }
      for (const qid of allQuestionIds) {
        await prisma.questionReport.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.bookmark.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.note.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.questionVersion.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.questionOption.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.questionNumericAnswer
          .deleteMany({ where: { questionId: qid } })
          .catch(() => {});
        await prisma.question.deleteMany({ where: { id: qid } }).catch(() => {});
      }
      if (sourceId)
        await prisma.questionSource.deleteMany({ where: { id: sourceId } }).catch(() => {});
      const straySubjects = await prisma.subject
        .findMany({ where: { code: { contains: RUN } }, select: { id: true } })
        .catch(() => []);
      const allSubjectIds = [...new Set([...subjectIds, ...straySubjects.map((s) => s.id)])];
      for (const sid of allSubjectIds) {
        await prisma.topic.deleteMany({ where: { subjectId: sid } }).catch(() => {});
      }
      for (const tid of topicIds) {
        await prisma.topic.deleteMany({ where: { id: tid } }).catch(() => {});
      }
      for (const sid of allSubjectIds) {
        await prisma.subject.deleteMany({ where: { id: sid } }).catch(() => {});
      }
      for (const uid of userIds) {
        await prisma.user.deleteMany({ where: { id: uid } }).catch(() => {});
      }
    } finally {
      await prisma.$disconnect().catch(() => {});
      if (_originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = _originalDatabaseUrl;
    }
  }, 120_000);

  it("GET /health + /health/db are public and enveloped", async () => {
    const health = await request(app).get("/api/v1/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({
      success: true,
      data: { status: "ok", service: "prepforge-backend" },
    });
    const db = await request(app).get("/api/v1/health/db");
    expect(db.status).toBe(200);
    expect(db.body).toEqual({ success: true, data: { status: "ok", database: "reachable" } });
  });

  it("POST /csp-report (browser content type) → 204 with no body", async () => {
    const res = await request(app)
      .post("/api/v1/csp-report")
      .set("Content-Type", "application/csp-report")
      .send(
        JSON.stringify({
          "csp-report": {
            "document-uri": "https://example.test/practice?token=should-not-be-logged",
            "blocked-uri": "inline",
            "effective-directive": "script-src",
          },
        }),
      );
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
  });

  it("404 catch-all (unknown path + wrong method), malformed JSON 400, oversized JSON 413, OPTIONS preflight", async () => {
    const unknown = await request(app).get(`/api/v1/no-such-route-${RUN}`);
    expect(unknown.status).toBe(404);
    expect(unknown.body.success).toBe(false);
    expect(unknown.body.error.code).toBe("RESOURCE_NOT_FOUND");
    expect(unknown.body.error.message).toBe("Route not found.");

    const wrongMethod = await request(app).post("/api/v1/health").send({});
    expect(wrongMethod.status).toBe(404);
    expect(wrongMethod.body.error.code).toBe("RESOURCE_NOT_FOUND");

    const malformed = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(malformed.status).toBe(400);
    expect(malformed.body.success).toBe(false);
    expect(malformed.body.error.code).toBe("MALFORMED_REQUEST");

    const oversized = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "x".repeat(300_000), password: "y" }));
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe("PAYLOAD_TOO_LARGE");

    const preflight = await request(app).options("/api/v1/questions");
    expect(preflight.status).toBe(204);
    const forbiddenPreflight = await request(app)
      .options("/api/v1/questions")
      .set("Origin", "https://evil.example");
    expect(forbiddenPreflight.status).toBe(403);
    expect(forbiddenPreflight.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("GET /subjects (guest accuracy null, student personal accuracy), /subjects/:id, /subjects/:id/topics", async () => {
    const guest = await request(app).get("/api/v1/subjects");
    expect(guest.status).toBe(200);
    expect(guest.body.success).toBe(true);
    const guestRow = (guest.body.data.items as Row[]).find((s) => s.id === subjectId);
    expect(guestRow).toMatchObject({
      code: `apicovm_${RUN}`,
      sort_order: 997,
      topics_count: 1,
      questions_count: 1, // published only; the draft must not count
      accuracy: null,
    });

    const mine = await request(app).get("/api/v1/subjects").set("Cookie", cookieStudent);
    expect(mine.status).toBe(200);
    expect((mine.body.data.items as Row[]).find((s) => s.id === subjectId)?.accuracy).toBe(0.2);

    const detail = await request(app).get(`/api/v1/subjects/${subjectId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      id: subjectId,
      code: `apicovm_${RUN}`,
      topics_count: 1,
      questions_count: 1,
    });
    const missing = await request(app).get(`/api/v1/subjects/${MISSING_UUID}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("RESOURCE_NOT_FOUND");

    expect((await request(app).get(`/api/v1/subjects/${subjectId}/topics`)).status).toBe(401);
    const topics = await request(app)
      .get(`/api/v1/subjects/${subjectId}/topics`)
      .set("Cookie", cookieStudent);
    expect(topics.status).toBe(200);
    expect(topics.body.data.items).toHaveLength(1);
    expect(topics.body.data.items[0]).toMatchObject({
      id: topicId,
      subject_id: subjectId,
      chapter_id: null,
      sort_order: 997,
      questions_count: 1,
    });
  });

  it("GET /questions: scoped filters, no answer-key leak, include_answer admin-only, question_number bound", async () => {
    expect((await request(app).get("/api/v1/questions")).status).toBe(401);

    const list = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}`)
      .set("Cookie", cookieStudent);
    expect(list.status).toBe(200);
    expect(list.body.data.meta).toEqual({ page: 1, page_size: 20, total: 1 });
    const row = list.body.data.items[0] as Row;
    expect(row).toMatchObject({
      id: publishedId,
      type_code: "mcq",
      difficulty: "easy",
      gate_year: 2099,
      marks: 1,
    });
    expect((row.subject as Row).id).toBe(subjectId);
    expect((row.topic as Row).id).toBe(topicId);
    expect(row).not.toHaveProperty("answers");
    expect(row).not.toHaveProperty("explanation");
    for (const option of row.options as Row[]) {
      expect(option).not.toHaveProperty("is_correct");
      expect(option).not.toHaveProperty("isCorrect");
    }

    const byNumber = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}&question_number=7`)
      .set("Cookie", cookieStudent);
    expect(byNumber.status).toBe(200);
    expect(byNumber.body.data.meta.total).toBe(1);
    const noMatch = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}&question_number=8`)
      .set("Cookie", cookieStudent);
    expect(noMatch.status).toBe(200);
    expect(noMatch.body.data.items).toEqual([]);

    // Bound fix: write side stores at most 100000, so 100000 stays queryable
    // and anything above (or below 1) is a 422, never a DB-range 500.
    const atMax = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}&question_number=100000`)
      .set("Cookie", cookieStudent);
    expect(atMax.status).toBe(200);
    for (const bad of ["100001", "999999999", "0"]) {
      const res = await request(app)
        .get(`/api/v1/questions?question_number=${bad}`)
        .set("Cookie", cookieStudent);
      expect(res.status).toBe(422);
      expect((res.body.error.details as Row[]).some((d) => d.field === "question_number")).toBe(
        true,
      );
    }

    const studentReveal = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}&include_answer=true`)
      .set("Cookie", cookieStudent);
    expect(studentReveal.status).toBe(403);
    const adminReveal = await request(app)
      .get(`/api/v1/questions?topic_id=${topicId}&include_answer=true`)
      .set("Cookie", cookieAdmin);
    expect(adminReveal.status).toBe(200);
    const answers = adminReveal.body.data.items[0].answers as Row;
    expect((answers.options as Row[]).find((o) => o.id === correctOptionId)?.is_correct).toBe(true);
    expect(answers.numeric_answers).toEqual([]);
  });

  it("GET /questions/:id: student safe view, draft hidden from students, privileged answers", async () => {
    expect((await request(app).get(`/api/v1/questions/${publishedId}`)).status).toBe(401);

    const mine = await request(app)
      .get(`/api/v1/questions/${publishedId}`)
      .set("Cookie", cookieStudent);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toMatchObject({ id: publishedId, status: "published", gate_year: 2099 });
    expect(mine.body.data).not.toHaveProperty("answers");
    expect(mine.body.data).not.toHaveProperty("explanation");
    for (const option of mine.body.data.options as Row[]) {
      expect(option).not.toHaveProperty("is_correct");
      expect(option).not.toHaveProperty("isCorrect");
    }

    const hidden = await request(app)
      .get(`/api/v1/questions/${draftId}`)
      .set("Cookie", cookieStudent);
    expect(hidden.status).toBe(404);
    expect(hidden.body.error.code).toBe("QUESTION_NOT_FOUND");

    const privileged = await request(app)
      .get(`/api/v1/questions/${draftId}`)
      .set("Cookie", cookieMod);
    expect(privileged.status).toBe(200);
    expect(privileged.body.data.status).toBe("draft");
    expect(privileged.body.data.explanation).toContain("Synthetic draft explanation");
    expect((privileged.body.data.answers.options as Row[]).some((o) => o.is_correct === true)).toBe(
      true,
    );

    const missing = await request(app)
      .get(`/api/v1/questions/${MISSING_UUID}`)
      .set("Cookie", cookieStudent);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("QUESTION_NOT_FOUND");
  });

  it("GET /practice-sessions/:id/attempts: owner rows, non-owner 404, guest 401", async () => {
    expect(
      (await request(app).get(`/api/v1/practice-sessions/${practiceSessionId}/attempts`)).status,
    ).toBe(401);

    const mine = await request(app)
      .get(`/api/v1/practice-sessions/${practiceSessionId}/attempts`)
      .set("Cookie", cookieStudent);
    expect(mine.status).toBe(200);
    expect(mine.body.success).toBe(true);
    expect(mine.body.data).toHaveLength(1);
    // PersistedAttempt is camelCase on both sides of the wire (existing contract).
    expect(mine.body.data[0]).toMatchObject({
      questionId: publishedId,
      questionNumber: 1,
      selectedAnswers: [correctOptionId],
      numericAnswer: null,
      markedForReview: false,
      isCorrect: true,
      marks: 1,
      timeTakenSeconds: 10,
    });
    expect(typeof mine.body.data[0].attemptId).toBe("string");
    expect(typeof mine.body.data[0].questionVersionId).toBe("string");

    const other = await request(app)
      .get(`/api/v1/practice-sessions/${practiceSessionId}/attempts`)
      .set("Cookie", cookieOther);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("analytics + dashboard: performance subjects/topics, summary/subjects/topics/weak (own data only)", async () => {
    const paths = [
      "/api/v1/performance/subjects",
      "/api/v1/performance/topics",
      "/api/v1/dashboard/summary",
      "/api/v1/dashboard/subjects",
      "/api/v1/dashboard/topics",
      "/api/v1/dashboard/weak",
    ];
    for (const path of paths) {
      expect((await request(app).get(path)).status).toBe(401);
    }

    const subjects = await request(app)
      .get("/api/v1/performance/subjects")
      .set("Cookie", cookieStudent);
    expect(subjects.status).toBe(200);
    expect(subjects.body.data.meta.total).toBe(1);
    expect(subjects.body.data.items[0]).toMatchObject({
      subject_id: subjectId,
      attempts: 5,
      correct: 1,
      accuracy: 0.2,
      avg_time_s: 30,
    });
    expect(subjects.body.data.items[0].subject_name).toContain("Synthetic Subject");

    const topics = await request(app)
      .get(`/api/v1/performance/topics?subject_id=${subjectId}`)
      .set("Cookie", cookieStudent);
    expect(topics.status).toBe(200);
    expect(topics.body.data.meta.total).toBe(1);
    expect(topics.body.data.items[0]).toMatchObject({
      topic_id: topicId,
      subject_id: subjectId,
      attempts: 5,
      correct: 1,
      accuracy: 0.2,
      avg_time_s: 30,
      weak: true,
    });
    expect(typeof topics.body.data.items[0].last_activity).toBe("string");

    const summary = await request(app)
      .get("/api/v1/dashboard/summary")
      .set("Cookie", cookieStudent);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({ total_attempts: 5, accuracy: 0.2, avg_time_s: 30 });
    expect(summary.body.data.streak_days).toBeGreaterThanOrEqual(1);
    expect(summary.body.data.last_session).toMatchObject({ mode: "topic", status: "completed" });

    const dashSubjects = await request(app)
      .get("/api/v1/dashboard/subjects")
      .set("Cookie", cookieStudent);
    expect(dashSubjects.status).toBe(200);
    expect(dashSubjects.body.data.items[0]).toMatchObject({ subject_id: subjectId, attempts: 5 });

    const dashTopics = await request(app)
      .get("/api/v1/dashboard/topics")
      .set("Cookie", cookieStudent);
    expect(dashTopics.status).toBe(200);
    expect(dashTopics.body.data.items[0]).toMatchObject({ topic_id: topicId, weak: true });

    const weak = await request(app)
      .get("/api/v1/dashboard/weak?limit=5")
      .set("Cookie", cookieStudent);
    expect(weak.status).toBe(200);
    expect(Array.isArray(weak.body.data)).toBe(true);
    expect(weak.body.data).toHaveLength(1);
    expect(weak.body.data[0]).toMatchObject({
      topic_id: topicId,
      attempts: 5,
      accuracy: 0.2,
      weak: true,
    });
    expect(weak.body.data[0].recommendation.filters.topic_id).toBe(topicId);

    // A student with no attempts sees empty analytics, never a neighbour's rows.
    const empty = await request(app).get("/api/v1/performance/subjects").set("Cookie", cookieOther);
    expect(empty.status).toBe(200);
    expect(empty.body.data.items).toEqual([]);
    expect(empty.body.data.meta.total).toBe(0);
  });

  it("admin taxonomy success paths: POST/GET/PUT/DELETE subjects + topics (delete = deactivate)", async () => {
    expect((await request(app).get("/api/v1/admin/subjects")).status).toBe(401);
    const studentCreate = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Cookie", cookieStudent)
      .send({ code: `apicovx_${RUN}`, name: "Should not exist" });
    expect(studentCreate.status).toBe(403);

    const created = await request(app)
      .post("/api/v1/admin/subjects")
      .set("Cookie", cookieAdmin)
      .send({ code: `apicovt_${RUN}`, name: `${PREFIX} Taxonomy Subject`, sort_order: 996 });
    expect(created.status).toBe(201);
    expect(created.body.success).toBe(true);
    const taxSubjectId = created.body.data.id as string;
    subjectIds.push(taxSubjectId);
    // Admin taxonomy returns the raw row (existing camelCase contract).
    expect(created.body.data).toMatchObject({
      code: `apicovt_${RUN}`,
      sortOrder: 996,
      isActive: true,
    });

    const listed = await findInPagedList("/api/v1/admin/subjects", cookieAdmin, taxSubjectId);
    expect(listed).toMatchObject({ code: `apicovt_${RUN}`, isActive: true });

    const updated = await request(app)
      .put(`/api/v1/admin/subjects/${taxSubjectId}`)
      .set("Cookie", cookieAdmin)
      .send({ name: `${PREFIX} Taxonomy Subject Renamed`, sort_order: 995 });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: taxSubjectId,
      name: `${PREFIX} Taxonomy Subject Renamed`,
      sortOrder: 995,
    });

    const topic = await request(app)
      .post("/api/v1/admin/topics")
      .set("Cookie", cookieAdmin)
      .send({ subject_id: taxSubjectId, name: `${PREFIX} Taxonomy Topic`, sort_order: 996 });
    expect(topic.status).toBe(201);
    const taxTopicId = topic.body.data.id as string;
    topicIds.push(taxTopicId);
    expect(topic.body.data).toMatchObject({
      subjectId: taxSubjectId,
      sortOrder: 996,
      isActive: true,
    });
    expect(topic.body.data.subject.code).toBe(`apicovt_${RUN}`);

    const topicList = await request(app)
      .get(`/api/v1/admin/topics?subject_id=${taxSubjectId}`)
      .set("Cookie", cookieAdmin);
    expect(topicList.status).toBe(200);
    expect(topicList.body.data.meta.total).toBe(1);
    expect(topicList.body.data.items[0].id).toBe(taxTopicId);

    const topicUpdated = await request(app)
      .put(`/api/v1/admin/topics/${taxTopicId}`)
      .set("Cookie", cookieAdmin)
      .send({ name: `${PREFIX} Taxonomy Topic Renamed`, sort_order: 995 });
    expect(topicUpdated.status).toBe(200);
    expect(topicUpdated.body.data).toMatchObject({
      id: taxTopicId,
      name: `${PREFIX} Taxonomy Topic Renamed`,
      sortOrder: 995,
    });

    const topicDeleted = await request(app)
      .delete(`/api/v1/admin/topics/${taxTopicId}`)
      .set("Cookie", cookieAdmin);
    expect(topicDeleted.status).toBe(200);
    expect(topicDeleted.body).toEqual({ success: true, data: null });
    const afterTopicDelete = await request(app)
      .get(`/api/v1/admin/topics?subject_id=${taxSubjectId}`)
      .set("Cookie", cookieAdmin);
    expect(afterTopicDelete.body.data.items[0].isActive).toBe(false);

    const subjectDeleted = await request(app)
      .delete(`/api/v1/admin/subjects/${taxSubjectId}`)
      .set("Cookie", cookieAdmin);
    expect(subjectDeleted.status).toBe(200);
    expect(subjectDeleted.body).toEqual({ success: true, data: null });
    // Deactivated subjects disappear from the public read.
    expect((await request(app).get(`/api/v1/subjects/${taxSubjectId}`)).status).toBe(404);
  });

  it("admin questions success paths: POST draft, PUT edit, moderator reject (author cannot)", async () => {
    const created = await request(app)
      .post("/api/v1/admin/questions")
      .set("Cookie", cookieAdmin)
      .send({
        type_code: "mcq",
        subject_id: subjectId,
        topic_id: topicId,
        body: `${PREFIX} Synthetic admin-created fixture question`,
        explanation: `${PREFIX} Synthetic admin fixture explanation`,
        marks: 1,
        difficulty: "easy",
        gate_year: CURRENT_YEAR,
        options: [
          { body: "Synthetic correct option", is_correct: true },
          { body: "Synthetic wrong option", is_correct: false },
        ],
      });
    expect(created.status).toBe(201);
    const createdId = created.body.data.id as string;
    questionIds.push(createdId);
    expect(created.body.data).toMatchObject({ status: "draft", difficulty: "easy" });
    expect(Number(created.body.data.marks)).toBe(1);
    expect(created.body.data.subject.id).toBe(subjectId);
    expect(created.body.data.topic.id).toBe(topicId);
    expect(created.body.data.questionType.code).toBe("mcq");
    expect(created.body.data.options).toHaveLength(2);

    const updated = await request(app)
      .put(`/api/v1/admin/questions/${createdId}`)
      .set("Cookie", cookieAdmin)
      .send({ body: `${PREFIX} Synthetic admin-edited fixture question`, difficulty: "hard" });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: createdId,
      body: `${PREFIX} Synthetic admin-edited fixture question`,
      difficulty: "hard",
      status: "draft",
    });
    // Partial edit must not drop the existing answer options.
    expect(updated.body.data.options).toHaveLength(2);

    const ownReject = await request(app)
      .post(`/api/v1/admin/questions/${createdId}/reject`)
      .set("Cookie", cookieAdmin)
      .send({ reason: "Author trying to reject own fixture" });
    expect(ownReject.status).toBe(403);
    expect(ownReject.body.error.code).toBe("FORBIDDEN_AUTHOR_CANNOT_PUBLISH");

    const rejected = await request(app)
      .post(`/api/v1/admin/questions/${createdId}/reject`)
      .set("Cookie", cookieMod)
      .send({ reason: "Synthetic fixture, rejecting in coverage test" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data).toEqual({ id: createdId, status: "rejected" });

    const again = await request(app)
      .post(`/api/v1/admin/questions/${createdId}/reject`)
      .set("Cookie", cookieMod)
      .send({ reason: "Second reject must conflict" });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("CONFLICT_STATE_INVALID");
  });

  it("POST /admin/questions/import: partial-success report (1 imported, 1 failed)", async () => {
    const res = await request(app)
      .post("/api/v1/admin/questions/import")
      .set("Cookie", cookieAdmin)
      .send({
        items: [
          {
            type_code: "mcq",
            subject_id: subjectId,
            topic_id: topicId,
            body: `${PREFIX} Synthetic imported fixture question`,
            marks: 1,
            difficulty: "medium",
            gate_year: CURRENT_YEAR,
            options: [
              { body: "Synthetic correct option", is_correct: true },
              { body: "Synthetic wrong option", is_correct: false },
            ],
          },
          { type_code: "mcq", subject_id: subjectId, body: "x" },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.imported).toBe(1);
    expect(res.body.data.failed).toBe(1);
    expect(res.body.data.errors).toHaveLength(1);
    expect(res.body.data.errors[0].index).toBe(1);
    expect(typeof res.body.data.errors[0].code).toBe("string");

    const imported = await testPrisma.question.findFirst({
      where: { body: `${PREFIX} Synthetic imported fixture question` },
      select: { id: true, status: true, subjectId: true },
    });
    expect(imported).not.toBeNull();
    expect(imported?.status).toBe("draft");
    expect(imported?.subjectId).toBe(subjectId);
    if (imported) questionIds.push(imported.id);

    const notArray = await request(app)
      .post("/api/v1/admin/questions/import")
      .set("Cookie", cookieAdmin)
      .send({ items: "nope" });
    expect(notArray.status).toBe(422);
  });

  it("GET /admin/users + PATCH /admin/users/:id success (role change, then disable revokes sessions)", async () => {
    expect(
      (await request(app).get("/api/v1/admin/users").set("Cookie", cookieStudent)).status,
    ).toBe(403);

    const listed = await findInPagedList("/api/v1/admin/users", cookieAdmin, targetUserId);
    expect(listed).toMatchObject({
      email: targetEmail,
      role: "student",
      status: "active",
      deleted_at: null,
    });
    expect(typeof listed?.full_name).toBe("string");
    expect(typeof listed?.created_at).toBe("string");
    expect(listed).not.toHaveProperty("passwordHash");

    const promoted = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set("Cookie", cookieAdmin)
      .send({ role_code: "moderator" });
    expect(promoted.status).toBe(200);
    expect(promoted.body.data).toMatchObject({
      id: targetUserId,
      email: targetEmail,
      role: "moderator",
      status: "active",
    });

    const disabled = await request(app)
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set("Cookie", cookieAdmin)
      .send({ status: "disabled" });
    expect(disabled.status).toBe(200);
    expect(disabled.body.data).toMatchObject({ id: targetUserId, status: "disabled" });
    // Disabling revokes live sessions: the old cookie no longer authenticates.
    expect((await request(app).get("/api/v1/auth/me").set("Cookie", cookieTarget)).status).toBe(
      401,
    );
  });

  it("GET /admin/audit: filtered snake_case entries for this run's admin actions", async () => {
    expect(
      (await request(app).get("/api/v1/admin/audit").set("Cookie", cookieStudent)).status,
    ).toBe(403);

    const res = await request(app)
      .get(`/api/v1/admin/audit?actor_id=${adminId}&entity_type=users&entity_id=${targetUserId}`)
      .set("Cookie", cookieAdmin);
    expect(res.status).toBe(200);
    expect(res.body.data.meta.total).toBe(2); // role change + disable, nothing else
    for (const entry of res.body.data.items as Row[]) {
      expect(entry).toMatchObject({
        action: "user.update",
        entity_type: "users",
        entity_id: targetUserId,
      });
      expect((entry.actor as Row).id).toBe(adminId);
      expect(typeof entry.id).toBe("string");
      expect(typeof entry.created_at).toBe("string");
    }
    expect(
      (res.body.data.items as Row[]).some(
        (e) => (e.after as Row | null)?.sessions_revoked === true,
      ),
    ).toBe(true);
  });

  it("POST /auth/logout: guest 401, success clears cookie and kills the session", async () => {
    expect((await request(app).post("/api/v1/auth/logout")).status).toBe(401);

    expect((await request(app).get("/api/v1/auth/me").set("Cookie", cookieLogout)).status).toBe(
      200,
    );
    const res = await request(app).post("/api/v1/auth/logout").set("Cookie", cookieLogout);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: null });
    const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
    expect(setCookie?.join(";")).toContain("gate_pyq_session=;");
    expect((await request(app).get("/api/v1/auth/me").set("Cookie", cookieLogout)).status).toBe(
      401,
    );
  });
});
