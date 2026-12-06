// FR-QREP-01/02 + Moderator RBAC HTTP integration (real Express → Service → Repo → Prisma → isolated PG)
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
const PREFIX = `[QREP-${RUN}]`;
const PASSWORD = `QrepTest123${RUN}`;

let adminId = "";
let authorId = "";
let subjectId = "";
let topicId = "";
let publishedId = "";
let draftId = "";
let cookieStudent = "";
let cookieMod = "";
let cookieAdmin = "";
let reportId = "";

const userIds: string[] = [];

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

async function registerWithRole(roleCode: "student" | "moderator" | "admin", label: string) {
  const email = `qrep-${label}-${RUN}-${Date.now()}@test.local`;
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
  return { id, cookie: extractCookie(login) };
}

describe("Question reports + moderator RBAC integration", () => {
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
    const subject = await testPrisma.subject.create({
      data: { code: `qrep_${RUN}`, name: `${PREFIX} Subject`, sortOrder: 998 },
    });
    subjectId = subject.id;
    const topic = await testPrisma.topic.create({
      data: { subjectId, name: `${PREFIX} Topic`, sortOrder: 998 },
    });
    topicId = topic.id;

    const s = await registerWithRole("student", "student");
    cookieStudent = s.cookie;
    const m = await registerWithRole("moderator", "mod");
    cookieMod = m.cookie;
    const a = await registerWithRole("admin", "admin");
    adminId = a.id;
    cookieAdmin = a.cookie;
    const au = await registerWithRole("student", "author");
    authorId = au.id;

    const qPub = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId,
        topicId,
        body: `${PREFIX} Published question to report`,
        marks: 1,
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: authorId,
        reviewedById: authorId,
        options: {
          create: [
            { body: "4", isCorrect: true, sortOrder: 1 },
            { body: "5", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
    publishedId = qPub.id;
    await testPrisma.questionVersion.create({
      data: {
        questionId: publishedId,
        version: 1,
        snapshot: {
          question_id: publishedId,
          type_code: "mcq",
          body: qPub.body,
          marks: 1,
        } as never,
        createdById: authorId,
      },
    });

    const qDraft = await testPrisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId,
        topicId,
        body: `${PREFIX} Draft question awaiting review`,
        marks: 1,
        status: "draft",
        version: 1,
        gateYear: 2099,
        createdById: authorId,
        options: {
          create: [
            { body: "A", isCorrect: true, sortOrder: 1 },
            { body: "B", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
    draftId = qDraft.id;
  }, 120_000);

  afterAll(async () => {
    const prisma = testPrisma ?? createPrismaClient(_testUrlEarly);
    try {
      for (const qid of [publishedId, draftId].filter(Boolean)) {
        await prisma.questionReport.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.questionVersion.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.questionOption.deleteMany({ where: { questionId: qid } }).catch(() => {});
        await prisma.question.deleteMany({ where: { id: qid } }).catch(() => {});
      }
      for (const uid of userIds) {
        await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
      }
      if (topicId) await prisma.topic.deleteMany({ where: { id: topicId } }).catch(() => {});
      if (subjectId) await prisma.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
      for (const uid of userIds) {
        await prisma.user.deleteMany({ where: { id: uid } }).catch(() => {});
      }
    } finally {
      await prisma.$disconnect().catch(() => {});
      if (_originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = _originalDatabaseUrl;
    }
  }, 120_000);

  it("guest → 401; invalid reason / draft question → 422 / 404", async () => {
    const guest = await request(app)
      .post("/api/v1/question-reports")
      .send({ question_id: publishedId, reason: "typo" });
    expect(guest.status).toBe(401);

    const badReason = await request(app)
      .post("/api/v1/question-reports")
      .set("Cookie", cookieStudent)
      .send({ question_id: publishedId, reason: "rude" });
    expect(badReason.status).toBe(422);

    const draft = await request(app)
      .post("/api/v1/question-reports")
      .set("Cookie", cookieStudent)
      .send({ question_id: draftId, reason: "typo" });
    expect(draft.status).toBe(404);
  });

  it("student reports published question → 201; duplicate open report → 409 ALREADY_REPORTED", async () => {
    const created = await request(app)
      .post("/api/v1/question-reports")
      .set("Cookie", cookieStudent)
      .send({
        question_id: publishedId,
        reason: "wrong_answer",
        detail: "Key says 4 but stem asks 2+3.",
      });
    expect(created.status).toBe(201);
    reportId = created.body.data.id as string;
    expect(created.body.data.status).toBe("open");

    const dup = await request(app)
      .post("/api/v1/question-reports")
      .set("Cookie", cookieStudent)
      .send({ question_id: publishedId, reason: "ambiguous" });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("ALREADY_REPORTED");
  });

  it("student cannot read/resolve moderator queue → 403", async () => {
    const list = await request(app)
      .get("/api/v1/admin/question-reports")
      .set("Cookie", cookieStudent);
    expect(list.status).toBe(403);
    const patch = await request(app)
      .patch(`/api/v1/admin/question-reports/${reportId}`)
      .set("Cookie", cookieStudent)
      .send({ status: "dismissed", resolution: "nope not allowed" });
    expect(patch.status).toBe(403);
  });

  it("moderator reads open queue (question embedded, no reporter PII) and resolves with note", async () => {
    const list = await request(app)
      .get("/api/v1/admin/question-reports?status=open")
      .set("Cookie", cookieMod);
    expect(list.status).toBe(200);
    const row = (list.body.data.items as Array<Record<string, unknown>>).find(
      (r) => r.id === reportId,
    );
    expect(row).toBeDefined();
    expect((row!.question as Record<string, unknown>).id).toBe(publishedId);
    expect(row).not.toHaveProperty("reporter");
    expect(JSON.stringify(row)).not.toContain("@test.local");

    const noNote = await request(app)
      .patch(`/api/v1/admin/question-reports/${reportId}`)
      .set("Cookie", cookieMod)
      .send({ status: "resolved" });
    expect(noNote.status).toBe(422);

    const resolved = await request(app)
      .patch(`/api/v1/admin/question-reports/${reportId}`)
      .set("Cookie", cookieMod)
      .send({ status: "resolved", resolution: "Fixed key via revision." });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe("resolved");

    const again = await request(app)
      .patch(`/api/v1/admin/question-reports/${reportId}`)
      .set("Cookie", cookieMod)
      .send({ status: "dismissed", resolution: "Trying to reopen terminal report" });
    expect(again.status).toBe(409);

    // Once resolved, the same student may report a NEW issue on the question.
    const reReport = await request(app)
      .post("/api/v1/question-reports")
      .set("Cookie", cookieStudent)
      .send({ question_id: publishedId, reason: "typo", detail: "Follow-up typo." });
    expect(reReport.status).toBe(201);
  });

  it("moderator RBAC: read/review/publish allowed; create/edit/import/taxonomy/users/audit → 403", async () => {
    const list = await request(app).get("/api/v1/admin/questions").set("Cookie", cookieMod);
    expect(list.status).toBe(200);
    const detail = await request(app)
      .get(`/api/v1/admin/questions/${draftId}`)
      .set("Cookie", cookieMod);
    expect(detail.status).toBe(200);
    expect(detail.body.data.subject.id).toBe(subjectId);

    for (const call of [
      request(app).post("/api/v1/admin/questions").set("Cookie", cookieMod).send({}),
      request(app)
        .put(`/api/v1/admin/questions/${draftId}`)
        .set("Cookie", cookieMod)
        .send({ body: "moderator edit attempt" }),
      request(app)
        .post("/api/v1/admin/questions/import")
        .set("Cookie", cookieMod)
        .send({ items: [] }),
      request(app).get("/api/v1/admin/subjects").set("Cookie", cookieMod),
      request(app).get("/api/v1/admin/topics").set("Cookie", cookieMod),
      request(app).get("/api/v1/admin/users").set("Cookie", cookieMod),
      request(app).get("/api/v1/admin/audit").set("Cookie", cookieMod),
    ]) {
      const res = await call;
      expect(res.status).toBe(403);
    }

    // Moderator can publish another author's keyed draft.
    const pub = await request(app)
      .post(`/api/v1/admin/questions/${draftId}/publish`)
      .set("Cookie", cookieMod);
    expect(pub.status).toBe(200);
    expect(pub.body.data.status).toBe("published");
  });

  it("admin cannot disable or demote own account → 409 CONFLICT_SELF_LOCKOUT", async () => {
    const demote = await request(app)
      .patch(`/api/v1/admin/users/${adminId}`)
      .set("Cookie", cookieAdmin)
      .send({ role_code: "student" });
    expect(demote.status).toBe(409);
    expect(demote.body.error.code).toBe("CONFLICT_SELF_LOCKOUT");

    const disable = await request(app)
      .patch(`/api/v1/admin/users/${adminId}`)
      .set("Cookie", cookieAdmin)
      .send({ status: "disabled" });
    expect(disable.status).toBe(409);
  });

  it("public question list exposes safe options without answer keys (FR-EVAL-04)", async () => {
    const res = await request(app)
      .get(`/api/v1/subjects/${subjectId}/topics/${topicId}/questions`)
      .set("Cookie", cookieStudent);
    expect(res.status).toBe(200);
    const items = res.body.data.items as Array<Record<string, unknown>>;
    const target = items.find((q) => q.id === publishedId);
    expect(target).toBeDefined();
    const options = target!.options as Array<Record<string, unknown>>;
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveProperty("body");
    expect(options[0]).not.toHaveProperty("is_correct");
    expect(options[0]).not.toHaveProperty("isCorrect");
    expect(target).not.toHaveProperty("explanation");
  });
});
