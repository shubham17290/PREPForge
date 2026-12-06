// F6 — Self-service profile + password change (real Express → Service → Repo → Prisma → isolated PG)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { getTestDatabaseUrl } from "./helpers/test-db";
import { createPrismaClient, type PrismaClient } from "../core/repositories/prisma-client";

const testUrl = getTestDatabaseUrl();
process.env.DATABASE_URL = testUrl;

let app: import("express").Express;
let prisma: PrismaClient;

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const EMAIL = `profile-${RUN}@test.local`;
const PASSWORD = `Profile123${RUN}`;
const NEW_PASSWORD = `Changed456${RUN}`;

let userId = "";
let subjectId = "";
let cookieA = "";
let cookieB = "";

function extractCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  if (!raw) return "";
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map((c) => c.split(";")[0]).join("; ");
}

async function login(password: string): Promise<request.Response> {
  return request(app).post("/api/v1/auth/login").send({ email: EMAIL, password });
}

describe("Profile self-service — PATCH /auth/me and POST /auth/change-password", () => {
  beforeAll(async () => {
    const mod = await import("../index");
    app = (mod as unknown as { default: import("express").Express }).default;
    prisma = createPrismaClient(testUrl);
    await prisma.$connect();

    const subject = await prisma.subject.create({
      data: { code: `prof_${RUN}`, name: `Profile Subject ${RUN}`, sortOrder: 999 },
    });
    subjectId = subject.id;

    const reg = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: EMAIL, password: PASSWORD, full_name: "Original Name" });
    expect(reg.status).toBe(201);
    userId = reg.body.data.id as string;

    // Two independent sessions (e.g. laptop + phone).
    cookieA = extractCookie(await login(PASSWORD));
    cookieB = extractCookie(await login(PASSWORD));
    expect(cookieA).toContain("gate_pyq_session=");
    expect(cookieB).toContain("gate_pyq_session=");
  });

  afterAll(async () => {
    if (userId) {
      await prisma.passwordResetToken.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }
    if (subjectId) await prisma.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it("requires authentication", async () => {
    const res = await request(app).patch("/api/v1/auth/me").send({ full_name: "Nobody" });
    expect(res.status).toBe(401);
    const pw = await request(app)
      .post("/api/v1/auth/change-password")
      .send({ current_password: PASSWORD, new_password: NEW_PASSWORD });
    expect(pw.status).toBe(401);
  });

  it("updates the name and target subject, and GET /me reflects it", async () => {
    const res = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ full_name: "  Updated Name  ", target_subject_id: subjectId });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: userId,
      email: EMAIL,
      full_name: "Updated Name",
      target_subject_id: subjectId,
      role: "student",
    });
    const me = await request(app).get("/api/v1/auth/me").set("Cookie", cookieA);
    expect(me.body.data.full_name).toBe("Updated Name");
    expect(me.body.data.target_subject_id).toBe(subjectId);
  });

  it("clears the target subject with null", async () => {
    const res = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ target_subject_id: null });
    expect(res.status).toBe(200);
    expect(res.body.data.target_subject_id).toBeNull();
    expect(res.body.data.full_name).toBe("Updated Name");
  });

  it("rejects privileged or unknown fields, bad values and empty patches", async () => {
    const role = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ role: "admin" });
    expect(role.status).toBe(422);

    const email = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ email: "evil@test.local" });
    expect(email.status).toBe(422);

    const short = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ full_name: "x" });
    expect(short.status).toBe(422);

    const unknownSubject = await request(app)
      .patch("/api/v1/auth/me")
      .set("Cookie", cookieA)
      .send({ target_subject_id: "00000000-0000-4000-8000-000000000000" });
    expect(unknownSubject.status).toBe(422);

    const empty = await request(app).patch("/api/v1/auth/me").set("Cookie", cookieA).send({});
    expect(empty.status).toBe(422);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { role: true },
    });
    expect(user.role.code).toBe("student");
    expect(user.email).toBe(EMAIL);
  });

  it("rejects a wrong current password, a weak or unchanged new password", async () => {
    const wrong = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Cookie", cookieA)
      .send({ current_password: "Nope12345", new_password: NEW_PASSWORD });
    expect(wrong.status).toBe(422);
    expect(JSON.stringify(wrong.body)).toContain("CURRENT_PASSWORD_INCORRECT");

    const weak = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Cookie", cookieA)
      .send({ current_password: PASSWORD, new_password: "onlyletters" });
    expect(weak.status).toBe(422);

    const same = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Cookie", cookieA)
      .send({ current_password: PASSWORD, new_password: PASSWORD });
    expect(same.status).toBe(422);
    expect(JSON.stringify(same.body)).toContain("PASSWORD_UNCHANGED");

    // Nothing changed: old password still works.
    expect((await login(PASSWORD)).status).toBe(200);
  });

  it("changes the password, keeps this session, revokes the others", async () => {
    const res = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Cookie", cookieA)
      .send({ current_password: PASSWORD, new_password: NEW_PASSWORD });
    expect(res.status).toBe(200);

    const stillIn = await request(app).get("/api/v1/auth/me").set("Cookie", cookieA);
    expect(stillIn.status).toBe(200);

    const otherDevice = await request(app).get("/api/v1/auth/me").set("Cookie", cookieB);
    expect(otherDevice.status).toBe(401);

    expect((await login(PASSWORD)).status).toBe(401);
    expect((await login(NEW_PASSWORD)).status).toBe(200);
  });
});
