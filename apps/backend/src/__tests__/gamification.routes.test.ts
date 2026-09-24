// G3 — Gamification summary route integration (real Express → Service → Repo → isolated PG).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { PrismaClient } from "@prisma/client";

const _testUrlEarly = getTestDatabaseUrl();
const _originalDatabaseUrl = process.env.DATABASE_URL;
process.env.DATABASE_URL = _testUrlEarly;

let app: import("express").Express;
let testPrisma: PrismaClient;

const RUN = Date.now().toString(36).slice(-6);
const EMAIL_A = `g3-sum-a-${RUN}@test.local`;
const EMAIL_B = `g3-sum-b-${RUN}@test.local`;
const PASSWORD = `G3test123${RUN}`;

let userAId = "";
let userBId = "";
let cookieA = "";
let cookieB = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

describe("G3 gamification summary route", () => {
  beforeAll(async () => {
    const mod = await import("../index");
    app = (mod as unknown as { default: import("express").Express }).default;
    testPrisma = new PrismaClient({ datasources: { db: { url: _testUrlEarly } } } as unknown as ConstructorParameters<typeof PrismaClient>[0]);
    await testPrisma.$connect();

    const regA = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: EMAIL_A, password: PASSWORD, full_name: `G3 A ${RUN}` });
    expect(regA.status).toBe(201);
    userAId = regA.body.data.id as string;
    const loginA = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: EMAIL_A, password: PASSWORD });
    cookieA = extractCookie(loginA);
    expect(cookieA).toContain("gate_pyq_session=");

    const regB = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: EMAIL_B, password: PASSWORD, full_name: `G3 B ${RUN}` });
    expect(regB.status).toBe(201);
    userBId = regB.body.data.id as string;
    const loginB = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: EMAIL_B, password: PASSWORD });
    cookieB = extractCookie(loginB);
    expect(cookieB).toContain("gate_pyq_session=");
  }, 120_000);

  afterAll(async () => {
    if (userAId || userBId) {
      const ids = [userAId, userBId].filter(Boolean);
      await testPrisma.xpEvent.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
      await testPrisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
    }
    await testPrisma?.$disconnect();
    if (_originalDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = _originalDatabaseUrl;
    } else {
      delete (process.env as Record<string, string | undefined>).DATABASE_URL;
    }
  });

  it("21. GET /gamification/summary unauthenticated → 401", async () => {
    const res = await request(app).get("/api/v1/gamification/summary");
    expect(res.status).toBe(401);
  });

  it("22. Authenticated 0 XP → 200, envelope, snake_case", async () => {
    const res = await request(app).get("/api/v1/gamification/summary").set("Cookie", cookieB);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      level: 1,
      current_xp: 0,
      next_threshold_xp: 50,
    });
  });

  it("23. Authenticated with XP (via ledger rows) → correct level", async () => {
    // 100 + 30 = 130 total → L3 (start 120), current 10, next 210.
    await testPrisma.xpEvent.create({
      data: {
        userId: userAId,
        eventType: "first_correct",
        points: 100,
        idempotencyKey: `g3-sum-${RUN}-a1`,
      },
    });
    await testPrisma.xpEvent.create({
      data: {
        userId: userAId,
        eventType: "session_complete",
        points: 30,
        idempotencyKey: `g3-sum-${RUN}-a2`,
      },
    });

    const res = await request(app).get("/api/v1/gamification/summary").set("Cookie", cookieA);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: { level: 3, current_xp: 10, next_threshold_xp: 210 },
    });
  });

  it("24. User isolation: A's summary excludes B's XP", async () => {
    const resB = await request(app).get("/api/v1/gamification/summary").set("Cookie", cookieB);
    expect(resB.status).toBe(200);
    expect(resB.body.data).toEqual({
      level: 1,
      current_xp: 0,
      next_threshold_xp: 50,
    });

    const resA = await request(app).get("/api/v1/gamification/summary").set("Cookie", cookieA);
    expect(resA.body.data.level).toBe(3);
  });
});
