// Backlog Item 2 (H1): POST /auth/login must NOT return the raw session
// token in the response body. The token is delivered only via the HttpOnly
// cookie (setSessionCookie); the JSON body carries expires_at + user only.
// The frontend authenticates via the cookie (credentials: "include") and
// never reads a token from this response, so nothing depends on the body
// token. Mocked route test — no database: auth.service.login is stubbed
// and the repository modules are mocked out (they only exist in the import
// graph of auth.routes.ts).
import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

vi.mock("../core/services/auth.service", () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  requestPasswordReset: vi.fn(),
}));
vi.mock("../core/repositories/taxonomy.repo", () => ({
  findSubjectById: vi.fn(),
}));
vi.mock("../core/repositories/users.repo", () => ({
  findUserById: vi.fn(),
}));

import { authRouter } from "../api/auth/auth.routes";
import { login } from "../core/services/auth.service";

const mockedLogin = vi.mocked(login);

const RAW_TOKEN = "raw-session-token-that-must-stay-in-the-cookie-only";

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/auth", authRouter);
  return app;
}

describe("POST /auth/login — session token is cookie-only (Backlog Item 2)", () => {
  it("returns expires_at + user but NO access_token, and sets the HttpOnly session cookie", async () => {
    mockedLogin.mockResolvedValue({
      accessToken: RAW_TOKEN,
      expiresAt: new Date("2026-12-25T00:00:00.000Z"),
      user: { id: "user-1", email: "student@test.local", roleCode: "student" },
    });

    const app = buildApp();
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "student@test.local", password: "Password123" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      expires_at: "2026-12-25T00:00:00.000Z",
      user: { id: "user-1", email: "student@test.local", role: "student" },
    });
    // The raw token must not leak anywhere in the JSON body.
    expect(res.body.data).not.toHaveProperty("access_token");
    expect(res.body.data).not.toHaveProperty("accessToken");
    expect(JSON.stringify(res.body)).not.toContain(RAW_TOKEN);
    // …but it MUST still be delivered via the HttpOnly session cookie.
    const setCookie = res.headers["set-cookie"] as unknown as string[] | string | undefined;
    expect(setCookie).toBeDefined();
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie as string];
    const sessionCookie = cookies.find((c) => c.startsWith("gate_pyq_session="));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain(`gate_pyq_session=${RAW_TOKEN}`);
    expect(sessionCookie).toMatch(/httponly/i);
  });

  it("still rejects bad credentials without setting a session cookie", async () => {
    const { errors } = await import("../core/errors");
    mockedLogin.mockRejectedValue(errors.invalidCredentials());

    const app = buildApp();
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "student@test.local", password: "WrongPass1" });

    // The route has no error handler mounted here, so Express falls back to
    // its default handler for a thrown AppError; the login must still fail
    // (not 200) and must not set a session cookie.
    expect(res.status).not.toBe(200);
    const setCookie = res.headers["set-cookie"] as unknown as string[] | string | undefined;
    const cookies = setCookie ? (Array.isArray(setCookie) ? setCookie : [setCookie]) : [];
    expect(cookies.find((c) => c.startsWith("gate_pyq_session="))).toBeUndefined();
  });
});
