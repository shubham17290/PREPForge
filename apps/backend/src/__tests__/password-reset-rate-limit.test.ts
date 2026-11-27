// Backlog Item 3 (C1): the confirm endpoint is rate-limited like the request
// endpoint (3/min). Separate test file on purpose: the limiter instances live
// at module level in auth.routes.ts, so this file gets a fresh bucket and the
// functional route tests in password-reset.routes.test.ts cannot poison it.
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
import { confirmPasswordReset } from "../core/services/auth.service";

vi.mocked(confirmPasswordReset).mockResolvedValue(undefined);

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/auth", authRouter);
  return app;
}

describe("POST /auth/reset-password/confirm — rate limit (Backlog Item 3)", () => {
  it("allows 3 confirm attempts per minute, then returns 429", async () => {
    const app = buildApp();
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await request(app)
        .post("/auth/reset-password/confirm")
        .send({ token: `token-attempt-${i}-0123456789`, new_password: "NewPass123" });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});
