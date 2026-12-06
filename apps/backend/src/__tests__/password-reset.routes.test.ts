// Backlog Item 3 (C1): POST /auth/reset-password + /auth/reset-password/confirm
// route contract. Mocked route test — no database: auth.service is stubbed
// and the repository modules are mocked out (they only exist in the import
// graph of auth.routes.ts). Follows the auth.routes.test.ts (Item 2) pattern.
import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

vi.mock("../core/services/auth.service", () => ({
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
}));
vi.mock("../core/repositories/taxonomy.repo", () => ({
  findSubjectById: vi.fn(),
}));
vi.mock("../core/repositories/users.repo", () => ({
  findUserById: vi.fn(),
}));

import { authRouter } from "../api/auth/auth.routes";
import { requestPasswordReset, confirmPasswordReset } from "../core/services/auth.service";

const mockedRequestReset = vi.mocked(requestPasswordReset);
const mockedConfirmReset = vi.mocked(confirmPasswordReset);

const RAW_TOKEN = "raw-reset-token-for-route-test-0123456789abcdef";

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/auth", authRouter);
  return app;
}

describe("POST /auth/reset-password (Backlog Item 3)", () => {
  it("returns a generic 200 with no token in the body", async () => {
    mockedRequestReset.mockResolvedValue(undefined);

    const app = buildApp();
    const res = await request(app)
      .post("/auth/reset-password")
      .send({ email: "student@test.local" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: null });
    expect(mockedRequestReset).toHaveBeenCalledWith("student@test.local");
    expect(JSON.stringify(res.body)).not.toContain("token");
  });

  it("still returns a generic 200 when the service resolves for an unknown email", async () => {
    mockedRequestReset.mockResolvedValue(undefined);

    const app = buildApp();
    const res = await request(app)
      .post("/auth/reset-password")
      .send({ email: "nobody@test.local" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: null });
  });
});

describe("POST /auth/reset-password/confirm (Backlog Item 3)", () => {
  it("confirms with a valid token and returns a generic 200 with no token in the body", async () => {
    mockedConfirmReset.mockResolvedValue(undefined);

    const app = buildApp();
    const res = await request(app)
      .post("/auth/reset-password/confirm")
      .send({ token: RAW_TOKEN, new_password: "NewPass123" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: null });
    expect(mockedConfirmReset).toHaveBeenCalledWith({
      token: RAW_TOKEN,
      newPassword: "NewPass123",
    });
    expect(JSON.stringify(res.body)).not.toContain(RAW_TOKEN);
  });

  it("fails (not 200) when the token is invalid, without leaking the token", async () => {
    const { errors } = await import("../core/errors");
    mockedConfirmReset.mockRejectedValue(
      errors.validation([
        {
          field: "token",
          code: "RESET_TOKEN_INVALID",
          message: "This reset link is invalid or has expired.",
        },
      ]),
    );

    const app = buildApp();
    const res = await request(app)
      .post("/auth/reset-password/confirm")
      .send({ token: "bad-token", new_password: "NewPass123" });

    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).not.toContain("bad-token");
  });

  it("rejects a request missing new_password", async () => {
    const app = buildApp();
    const res = await request(app).post("/auth/reset-password/confirm").send({ token: RAW_TOKEN });

    expect(res.status).toBe(422);
    expect(mockedConfirmReset).not.toHaveBeenCalled();
  });
});
