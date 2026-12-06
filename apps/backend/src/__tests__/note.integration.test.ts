// T24.4 — Notes API HTTP integration (real Express → Service → Repo → Prisma → isolated PG)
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
const PREFIX = `[T24-NOTE-${RUN}]`;
const TEST_SUBJECT_CODE = `t24_cs_${RUN}`;
const TEST_SUBJECT_NAME = `T24 CS ${RUN}`;
const TEST_TOPIC_NAME = `T24 Topic ${RUN}`;
const TEST_EMAIL_A = `t24-a-${RUN}-${Date.now()}@test.local`;
const TEST_EMAIL_B = `t24-b-${RUN}-${Date.now()}@test.local`;
const TEST_PASSWORD = `T24test123${RUN}`;
const TEST_FULL_NAME_A = `T24 User A ${RUN}`;
const TEST_FULL_NAME_B = `T24 User B ${RUN}`;

let testUserIdA = "";
let testUserIdB = "";
let testSubjectId = "";
let testTopicId = "";
let testQuestionIdPublished = "";
let testQuestionIdDraft = "";
let testQuestionIdPublished2 = "";
let authCookieA = "";
let authCookieB = "";
let createdNoteId = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

describe("Notes API HTTP integration — CRUD + IDOR + pagination + validation", () => {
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
        name: "Multiple Choice (Single Correct)",
        hasOptions: true,
        hasNumeric: false,
        supportsMultiple: false,
      },
    });

    const subject = await testPrisma.subject.create({
      data: { code: TEST_SUBJECT_CODE, name: TEST_SUBJECT_NAME, sortOrder: 999 },
    });
    testSubjectId = subject.id;
    const topic = await testPrisma.topic.create({
      data: { subjectId: testSubjectId, name: TEST_TOPIC_NAME, sortOrder: 999 },
    });
    testTopicId = topic.id;

    // Register + login user A
    const regA = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: TEST_EMAIL_A, password: TEST_PASSWORD, full_name: TEST_FULL_NAME_A });
    expect(regA.status).toBe(201);
    testUserIdA = regA.body.data.id as string;
    const loginA = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: TEST_EMAIL_A, password: TEST_PASSWORD });
    expect(loginA.status).toBe(200);
    authCookieA = extractCookie(loginA);
    expect(authCookieA).toContain("gate_pyq_session=");

    // Register + login user B
    const regB = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: TEST_EMAIL_B, password: TEST_PASSWORD, full_name: TEST_FULL_NAME_B });
    expect(regB.status).toBe(201);
    testUserIdB = regB.body.data.id as string;
    const loginB = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: TEST_EMAIL_B, password: TEST_PASSWORD });
    expect(loginB.status).toBe(200);
    authCookieB = extractCookie(loginB);

    // Create published question 1
    const q1 = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: testSubjectId,
        topicId: testTopicId,
        body: `${PREFIX} Published question 1 for notes — what is 2+2?`,
        explanation: "4",
        marks: 1,
        negativeMarks: 0,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: testUserIdA,
        reviewedById: testUserIdA,
      },
    });
    testQuestionIdPublished = q1.id;

    // Create draft question
    const qDraft = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: testSubjectId,
        topicId: testTopicId,
        body: `${PREFIX} Draft question for notes — should be hidden`,
        marks: 1,
        difficulty: "easy",
        status: "draft",
        version: 1,
        gateYear: 2099,
        createdById: testUserIdA,
      },
    });
    testQuestionIdDraft = qDraft.id;

    // Create published question 2 for list tests
    const q2 = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: testSubjectId,
        topicId: testTopicId,
        body: `${PREFIX} Published question 2 for notes`,
        marks: 1,
        difficulty: "medium",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: testUserIdA,
        reviewedById: testUserIdA,
      },
    });
    testQuestionIdPublished2 = q2.id;

    // Ensure versions exist (not needed for notes but keeps DB consistent)
    await testPrisma.questionVersion.create({
      data: {
        questionId: testQuestionIdPublished,
        version: 1,
        snapshot: {
          body: "snapshot",
        } as unknown as import("../core/repositories/prisma-client").Prisma.InputJsonValue,
        createdById: testUserIdA,
      },
    });
    await testPrisma.questionVersion.create({
      data: {
        questionId: testQuestionIdPublished2,
        version: 1,
        snapshot: {
          body: "snapshot",
        } as unknown as import("../core/repositories/prisma-client").Prisma.InputJsonValue,
        createdById: testUserIdA,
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
      if (testUserIdA) {
        await prisma.note.deleteMany({ where: { userId: testUserIdA } }).catch(() => {});
        await prisma.note.deleteMany({ where: { userId: testUserIdB } }).catch(() => {});
        await prisma.attempt.deleteMany({ where: { userId: testUserIdA } }).catch(() => {});
        await prisma.attempt.deleteMany({ where: { userId: testUserIdB } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: testUserIdA } }).catch(() => {});
        await prisma.practiceSession.deleteMany({ where: { userId: testUserIdB } }).catch(() => {});
        await prisma.bookmark.deleteMany({ where: { userId: testUserIdA } }).catch(() => {});
        await prisma.bookmark.deleteMany({ where: { userId: testUserIdB } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: testUserIdA } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: testUserIdB } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: testUserIdA } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: testUserIdB } }).catch(() => {});
      }
      if (testQuestionIdPublished) {
        await prisma.questionVersion
          .deleteMany({ where: { questionId: testQuestionIdPublished } })
          .catch(() => {});
        await prisma.questionOption
          .deleteMany({ where: { questionId: testQuestionIdPublished } })
          .catch(() => {});
        await prisma.questionNumericAnswer
          .deleteMany({ where: { questionId: testQuestionIdPublished } })
          .catch(() => {});
        await prisma.question
          .deleteMany({ where: { id: testQuestionIdPublished } })
          .catch(() => {});
      }
      if (testQuestionIdPublished2) {
        await prisma.questionVersion
          .deleteMany({ where: { questionId: testQuestionIdPublished2 } })
          .catch(() => {});
        await prisma.question
          .deleteMany({ where: { id: testQuestionIdPublished2 } })
          .catch(() => {});
      }
      if (testQuestionIdDraft) {
        await prisma.question.deleteMany({ where: { id: testQuestionIdDraft } }).catch(() => {});
      }
      if (testTopicId)
        await prisma.topic.deleteMany({ where: { id: testTopicId } }).catch(() => {});
      if (testSubjectId)
        await prisma.subject.deleteMany({ where: { id: testSubjectId } }).catch(() => {});
      if (testUserIdA) await prisma.user.deleteMany({ where: { id: testUserIdA } }).catch(() => {});
      if (testUserIdB) await prisma.user.deleteMany({ where: { id: testUserIdB } }).catch(() => {});
    } finally {
      await prisma.$disconnect().catch(() => {});
      if (_originalDatabaseUrl !== undefined) process.env.DATABASE_URL = _originalDatabaseUrl;
      else delete (process.env as unknown as Record<string, string | undefined>).DATABASE_URL;
    }
  }, 120_000);

  it("12. POST /notes unauthenticated → 401", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .send({ question_id: testQuestionIdPublished, body: "hi" });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it("13. POST /notes as user with published question → 201, envelope, snake_case", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished, body: `${PREFIX} my first note` });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const data = res.body.data as Record<string, unknown>;
    expect(typeof data.id).toBe("string");
    expect(data.question_id).toBe(testQuestionIdPublished);
    expect(data.body).toBe(`${PREFIX} my first note`);
    expect(typeof data.created_at).toBe("string");
    expect(typeof data.updated_at).toBe("string");
    // snake_case only
    expect(data).not.toHaveProperty("questionId");
    expect(data).not.toHaveProperty("createdAt");
    createdNoteId = data.id as string;
    // DB verify owner
    const row = await testPrisma.note.findUnique({ where: { id: createdNoteId } });
    expect(row?.userId).toBe(testUserIdA);
    expect(row?.questionId).toBe(testQuestionIdPublished);
  });

  it("14. POST /notes duplicate → 409 ALREADY_NOTE_EXISTS (D1)", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished, body: `${PREFIX} duplicate` });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("ALREADY_NOTE_EXISTS");
  });

  it("15. POST /notes draft question → 404 QUESTION_NOT_FOUND (D3)", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdDraft, body: "should fail" });
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("QUESTION_NOT_FOUND");
    // also nonexistent id
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const res2 = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: fakeId, body: "nope" });
    expect(res2.status).toBe(404);
  });

  it("16. GET /notes → own notes only, paginated, snake_case", async () => {
    // Create second note for A on different question for pagination check
    const create2 = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished2, body: `${PREFIX} second note` });
    expect(create2.status).toBe(201);

    const res = await request(app)
      .get("/api/v1/notes?page=1&page_size=1")
      .set("Cookie", authCookieA);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty("items");
    expect(res.body.data).toHaveProperty("meta");
    const meta = res.body.data.meta as Record<string, unknown>;
    expect(meta.page).toBe(1);
    expect(meta.page_size).toBe(1);
    expect(typeof meta.total).toBe("number");
    expect((meta.total as number) >= 2).toBe(true);
    const items = res.body.data.items as Array<Record<string, unknown>>;
    expect(items.length).toBe(1);
    // snake_case
    expect(items[0]).toHaveProperty("id");
    expect(items[0]).toHaveProperty("question_id");
    expect(items[0]).toHaveProperty("body");
    expect(items[0]).toHaveProperty("created_at");
    expect(items[0]).toHaveProperty("updated_at");
    expect(items[0]).not.toHaveProperty("questionId");
    // question relation snake
    const q = items[0].question as Record<string, unknown>;
    expect(q).toBeDefined();
    expect(q).toHaveProperty("id");
    expect(q).toHaveProperty("gate_year");
    expect(q).not.toHaveProperty("gateYear");
  });

  it("17. GET /notes/:id owned → 200", async () => {
    const res = await request(app).get(`/api/v1/notes/${createdNoteId}`).set("Cookie", authCookieA);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(createdNoteId);
    expect(res.body.data.question_id).toBe(testQuestionIdPublished);
    expect(res.body.data.body).toBe(`${PREFIX} my first note`);
  });

  it("18. GET /notes/:id other user's note → 404 (D2 not 403)", async () => {
    const res = await request(app).get(`/api/v1/notes/${createdNoteId}`).set("Cookie", authCookieB);
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("RESOURCE_NOT_FOUND");
    // ensure not 403
    expect(res.body.error.code).not.toBe("FORBIDDEN_NOT_OWNER");
  });

  it("19. PATCH /notes/:id owned → 200, updated body", async () => {
    const newBody = `${PREFIX} updated note content`;
    const res = await request(app)
      .patch(`/api/v1/notes/${createdNoteId}`)
      .set("Cookie", authCookieA)
      .send({ body: newBody });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.body).toBe(newBody);
    expect(typeof res.body.data.updated_at).toBe("string");
    // verify persisted
    const row = await testPrisma.note.findUnique({ where: { id: createdNoteId } });
    expect(row?.body).toBe(newBody);
  });

  it("20. PATCH /notes/:id other user's note → 404 (D2)", async () => {
    const res = await request(app)
      .patch(`/api/v1/notes/${createdNoteId}`)
      .set("Cookie", authCookieB)
      .send({ body: "hacked" });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESOURCE_NOT_FOUND");
    expect(res.body.error.code).not.toBe("FORBIDDEN_NOT_OWNER");
  });

  it("21. DELETE /notes/:id owned → 204", async () => {
    // create a temp note to delete
    const tmp = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieB)
      .send({ question_id: testQuestionIdPublished, body: `${PREFIX} temp delete` });
    expect(tmp.status).toBe(201);
    const tmpId = tmp.body.data.id as string;
    const del = await request(app).delete(`/api/v1/notes/${tmpId}`).set("Cookie", authCookieB);
    expect(del.status).toBe(204);
    const gone = await testPrisma.note.findUnique({ where: { id: tmpId } });
    expect(gone).toBeNull();
  });

  it("22. DELETE /notes/:id other user's note → 404 (D2)", async () => {
    const res = await request(app)
      .delete(`/api/v1/notes/${createdNoteId}`)
      .set("Cookie", authCookieB);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESOURCE_NOT_FOUND");
  });

  it("23. POST /notes unknown field → 422 (strictKeys)", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished, body: "valid", unknown: "field" });
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("24. POST /notes body >1000 chars → 422", async () => {
    const longBody = "a".repeat(1001);
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished, body: longBody });
    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    // also empty body rejected
    const resEmpty = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: testQuestionIdPublished, body: "" });
    expect(resEmpty.status).toBe(422);
  });

  it("25. IDOR list: user A's GET /notes excludes user B's note", async () => {
    // Ensure B has a note that A should not see
    // First clean B's existing maybe, then create fresh for B on same published question? But A already has note on that question, B can also have own note per user isolation
    // Use published2 for B if not already owned by A? A owns published2 already, so B's note on published2 would be separate but allowed? Actually A already has note on published2 from test 16, so B cannot create duplicate on same question per user? That's per user, so B can create on same question.
    // Create for B on published question 1 (since B hasn't yet)
    const bNote = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieB)
      .send({ question_id: testQuestionIdPublished2, body: `${PREFIX} B private` });
    // May be 201 or 409 if B already has one; handle both
    let bNoteId: string | null = null;
    if (bNote.status === 201) bNoteId = bNote.body.data.id as string;
    else {
      // find existing via list
      const listB = await request(app).get("/api/v1/notes").set("Cookie", authCookieB);
      bNoteId = (listB.body.data.items[0]?.id as string) ?? null;
    }

    const listA = await request(app).get("/api/v1/notes").set("Cookie", authCookieA);
    expect(listA.status).toBe(200);
    const itemsA = listA.body.data.items as Array<Record<string, unknown>>;
    // A must not see B's note id
    if (bNoteId) expect(itemsA.some((i) => i.id === bNoteId)).toBe(false);
    // A sees own
    expect(itemsA.some((i) => i.id === createdNoteId)).toBe(true);

    const listB = await request(app).get("/api/v1/notes").set("Cookie", authCookieB);
    expect(listB.status).toBe(200);
    const itemsB = listB.body.data.items as Array<Record<string, unknown>>;
    if (bNoteId) expect(itemsB.some((i) => i.id === bNoteId)).toBe(true);
    expect(itemsB.some((i) => i.id === createdNoteId)).toBe(false);

    // cleanup B note if created this test
    if (bNoteId && bNote.status === 201) {
      await testPrisma.note.deleteMany({ where: { id: bNoteId } }).catch(() => {});
    }
  });

  it("GET /notes unauthenticated → 401 and control char rejection", async () => {
    const getUnauth = await request(app).get("/api/v1/notes");
    expect(getUnauth.status).toBe(401);

    const controlBody = "hello\x01world";
    // Use a fresh published question for control char test
    const qFresh = await testPrisma.question.create({
      data: {
        questionTypeId: (await testPrisma.questionType.findFirstOrThrow({ where: { code: "mcq" } }))
          .id,
        subjectId: testSubjectId,
        topicId: testTopicId,
        body: `${PREFIX} Fresh for control char`,
        marks: 1,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: testUserIdA,
        reviewedById: testUserIdA,
      },
    });
    const ctrlRes = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", authCookieA)
      .send({ question_id: qFresh.id, body: controlBody });
    expect(ctrlRes.status).toBe(422);
    await testPrisma.question.delete({ where: { id: qFresh.id } }).catch(() => {});
  });

  it("GET /notes invalid id format → 404 and PATCH unknown field 422", async () => {
    const getBad = await request(app).get("/api/v1/notes/not-a-uuid").set("Cookie", authCookieA);
    expect(getBad.status).toBe(404);

    const patchBad = await request(app)
      .patch(`/api/v1/notes/${createdNoteId}`)
      .set("Cookie", authCookieA)
      .send({ body: "valid", extra: "nope" });
    expect(patchBad.status).toBe(422);
  });

  it("Admin has no access to notes (private) — notes not under /admin", async () => {
    // Verify no admin route exposes notes
    const res = await request(app).get("/api/v1/admin/notes").set("Cookie", authCookieA);
    expect(res.status).toBe(404);
  });
  it("GET /notes?question_id= filters by question and validates UUID", async () => {
    const all = await request(app).get("/api/v1/notes").set("Cookie", authCookieA);
    expect(all.status).toBe(200);
    expect(all.body.data.meta.total).toBeGreaterThanOrEqual(2);

    const filtered = await request(app)
      .get(`/api/v1/notes?question_id=${testQuestionIdPublished2}`)
      .set("Cookie", authCookieA);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.meta.total).toBe(1);
    expect(filtered.body.data.items[0].question_id).toBe(testQuestionIdPublished2);
    expect(filtered.body.data.items[0].body).toBe(`${PREFIX} second note`);

    const bad = await request(app)
      .get("/api/v1/notes?question_id=not-a-uuid")
      .set("Cookie", authCookieA);
    expect(bad.status).toBe(422);
  });
});
