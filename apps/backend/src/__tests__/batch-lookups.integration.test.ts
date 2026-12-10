// Batch exam-bootstrap lookups: GET /bookmarks?question_ids & GET /notes?question_ids
// Real Express → Service → Repo → isolated PG.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";

const TEST_URL = getTestDatabaseUrl();
process.env.DATABASE_URL = TEST_URL;

const RUN = Date.now().toString(36).slice(-6);
const SUBJECT_CODE = `batch_${RUN}`;
const EMAIL_A = `batch-a-${RUN}@test.local`;
const EMAIL_B = `batch-b-${RUN}@test.local`;
const PASSWORD = `BatchTest123${RUN}`;

let app: import("express").Express;
let prisma: PrismaClient;
let userAId = "";
let userBId = "";
let cookieA = "";
let cookieB = "";
let subjectId = "";
let q1Id = "";
let q2Id = "";
let q3Id = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  return (Array.isArray(raw) ? raw : [raw]).map((c) => c.split(";")[0]).join("; ");
}

describe("Batch bookmark & note lookups", () => {
  beforeAll(async () => {
    app = (await import("../index")).default;
    prisma = createPrismaClient(TEST_URL);
    await prisma.$connect();

    const qtype = await prisma.questionType.upsert({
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
    const subject = await prisma.subject.create({
      data: { code: SUBJECT_CODE, name: `Batch ${RUN}`, sortOrder: 999 },
    });
    subjectId = subject.id;

    for (const [email, setId, setCookie] of [
      [
        EMAIL_A,
        (id: string) => {
          userAId = id;
        },
        (c: string) => {
          cookieA = c;
        },
      ],
      [
        EMAIL_B,
        (id: string) => {
          userBId = id;
        },
        (c: string) => {
          cookieB = c;
        },
      ],
    ] as const) {
      const reg = await request(app)
        .post("/api/v1/auth/register")
        .send({ email, password: PASSWORD, full_name: `Batch ${RUN}` });
      expect(reg.status).toBe(201);
      setId(reg.body.data.id);
      const login = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password: PASSWORD });
      expect(login.status).toBe(200);
      setCookie(extractCookie(login));
    }

    const ids: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const q = await prisma.question.create({
        data: {
          questionTypeId: qtype.id,
          subjectId,
          body: `[BATCH-${RUN}] Q${i}`,
          marks: 1,
          difficulty: "easy",
          status: "published",
          version: 1,
          gateYear: 2099,
          createdById: userAId,
          reviewedById: userAId,
        },
      });
      ids.push(q.id);
    }
    [q1Id, q2Id, q3Id] = ids;
  }, 120_000);

  afterAll(async () => {
    if (!prisma) return;
    try {
      for (const uid of [userAId, userBId].filter(Boolean)) {
        await prisma.note.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
        await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
        await prisma.user.deleteMany({ where: { id: uid } }).catch(() => {});
      }
      if (subjectId) {
        await prisma.question.deleteMany({ where: { subjectId } }).catch(() => {});
        await prisma.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("returns lightweight bookmark refs for requested question IDs only, owner-scoped", async () => {
    for (const qid of [q1Id, q3Id]) {
      const res = await request(app)
        .post("/api/v1/bookmarks")
        .set("Cookie", cookieA)
        .send({ question_id: qid });
      expect(res.status).toBe(201);
    }
    const other = await request(app)
      .post("/api/v1/bookmarks")
      .set("Cookie", cookieB)
      .send({ question_id: q2Id });
    expect(other.status).toBe(201);

    const batch = await request(app)
      .get(`/api/v1/bookmarks?question_ids=${q1Id},${q2Id}&question_ids=${q3Id}`)
      .set("Cookie", cookieA);
    expect(batch.status).toBe(200);
    expect(batch.body.data.meta.total).toBe(2);
    const map = Object.fromEntries(
      batch.body.data.items.map((b: { id: string; question: { id: string } }) => [
        b.question.id,
        b.id,
      ]),
    );
    expect(Object.keys(map).sort()).toEqual([q1Id, q3Id].sort());
    for (const id of Object.values(map)) expect(typeof id).toBe("string");

    const batchB = await request(app)
      .get(`/api/v1/bookmarks?question_ids=${q1Id},${q2Id},${q3Id}`)
      .set("Cookie", cookieB);
    expect(batchB.body.data.items.map((b: { question: { id: string } }) => b.question.id)).toEqual([
      q2Id,
    ]);
  });

  it("rejects invalid UUIDs and unknown fields on batch bookmarks", async () => {
    const bad = await request(app)
      .get("/api/v1/bookmarks?question_ids=not-a-uuid")
      .set("Cookie", cookieA);
    expect(bad.status).toBe(422);
    const unknown = await request(app)
      .get(`/api/v1/bookmarks?question_ids=${q1Id}&bogus=1`)
      .set("Cookie", cookieA);
    expect(unknown.status).toBe(422);
  });

  it("returns all matching notes for a session's question IDs in one request", async () => {
    for (const [qid, body] of [
      [q1Id, "note one"],
      [q2Id, "note two"],
    ] as const) {
      const res = await request(app)
        .post("/api/v1/notes")
        .set("Cookie", cookieA)
        .send({ question_id: qid, body });
      expect(res.status).toBe(201);
    }
    const noteB = await request(app)
      .post("/api/v1/notes")
      .set("Cookie", cookieB)
      .send({ question_id: q3Id, body: "other user" });
    expect(noteB.status).toBe(201);

    const batch = await request(app)
      .get(`/api/v1/notes?question_ids=${q1Id},${q2Id},${q3Id}&page_size=100`)
      .set("Cookie", cookieA);
    expect(batch.status).toBe(200);
    expect(batch.body.data.meta.total).toBe(2);
    const byQuestion = new Map<string, string>(
      batch.body.data.items.map((n: { question_id: string; body: string }) => [
        n.question_id,
        n.body,
      ]),
    );
    expect(byQuestion.get(q1Id)).toBe("note one");
    expect(byQuestion.get(q2Id)).toBe("note two");
    expect(byQuestion.has(q3Id)).toBe(false);

    const conflict = await request(app)
      .get(`/api/v1/notes?question_id=${q1Id}&question_ids=${q2Id}`)
      .set("Cookie", cookieA);
    expect(conflict.status).toBe(422);
  });
});
