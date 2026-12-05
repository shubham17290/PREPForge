// Backlog Item 3 (C1): password reset — CSPRNG token, hashed storage, expiry,
// single-use confirm, generic responses. Mocked service test — no database:
// users/sessions repos and the mailer are stubbed; the real crypto helpers
// (randomBytes token, SHA-256, PBKDF2) run so the token/password properties
// under test are the production ones.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex, verifyPassword, newSessionToken } from "../core/utils/crypto";

vi.mock("../core/repositories/users.repo", () => ({
  ensureRole: vi.fn(),
  createUser: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  updateUserPassword: vi.fn(),
  revokeAllSessions: vi.fn(),
}));
vi.mock("../core/repositories/sessions.repo", () => ({
  createAuthSession: vi.fn(),
  findActiveSessionByTokenHash: vi.fn(),
  revokeSession: vi.fn(),
  createPasswordResetToken: vi.fn(),
  findPasswordResetTokenByHash: vi.fn(),
  markPasswordResetTokenUsed: vi.fn(),
  consumePasswordReset: vi.fn(),
}));
vi.mock("../core/mail/mailer", () => ({
  sendPasswordResetEmail: vi.fn(),
  isMailConfigured: vi.fn(),
}));

import { requestPasswordReset, confirmPasswordReset } from "../core/services/auth.service";
import { findUserByEmail, findUserById, updateUserPassword, revokeAllSessions } from "../core/repositories/users.repo";
import {
  createPasswordResetToken,
  findPasswordResetTokenByHash,
  markPasswordResetTokenUsed,
  consumePasswordReset,
} from "../core/repositories/sessions.repo";
import { sendPasswordResetEmail } from "../core/mail/mailer";

const mockedFindUserByEmail = vi.mocked(findUserByEmail);
const mockedFindUserById = vi.mocked(findUserById);
const mockedUpdateUserPassword = vi.mocked(updateUserPassword);
const mockedRevokeAllSessions = vi.mocked(revokeAllSessions);
const mockedCreateToken = vi.mocked(createPasswordResetToken);
const mockedFindToken = vi.mocked(findPasswordResetTokenByHash);
const mockedMarkUsed = vi.mocked(markPasswordResetTokenUsed);
const mockedConsume = vi.mocked(consumePasswordReset);
const mockedSendMail = vi.mocked(sendPasswordResetEmail);

const ACTIVE_USER = {
  id: "user-1",
  email: "student@test.local",
  status: "active",
  deletedAt: null,
};

function resetTokenErrorCode(error: unknown): string | undefined {
  const details = (error as { details?: Array<{ code?: string }> } | null)?.details;
  return details?.[0]?.code;
}

describe("requestPasswordReset (Backlog Item 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedFindUserByEmail.mockResolvedValue(ACTIVE_USER as never);
  });

  it("creates a hashed, expiring token and emails a reset link — and returns nothing", async () => {
    const before = Date.now();
    const result = await requestPasswordReset("student@test.local");
    const after = Date.now();

    expect(result).toBeUndefined();
    expect(mockedCreateToken).toHaveBeenCalledTimes(1);
    const stored = mockedCreateToken.mock.calls[0][0];
    expect(stored.userId).toBe("user-1");
    // The stored value is the SHA-256 of the raw token that was emailed —
    // never the raw token itself.
    expect(mockedSendMail).toHaveBeenCalledTimes(1);
    const [mailedTo, resetUrl] = mockedSendMail.mock.calls[0];
    expect(mailedTo).toBe("student@test.local");
    expect(resetUrl.startsWith("http://localhost:3000/reset-password?token=")).toBe(true);
    const raw = new URL(resetUrl).searchParams.get("token") as string;
    expect(raw.length).toBeGreaterThanOrEqual(32);
    expect(stored.tokenHash).toBe(sha256Hex(raw));
    expect(stored.tokenHash).not.toBe(raw);
    // Default TTL is 1 hour.
    const ttlMs = stored.expiresAt.getTime() - before;
    expect(ttlMs).toBeGreaterThanOrEqual(59 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual((after - before) + 61 * 60 * 1000);
  });

  it("resolves generically for an unknown email: no token, no mail", async () => {
    mockedFindUserByEmail.mockResolvedValue(null as never);
    await expect(requestPasswordReset("nobody@test.local")).resolves.toBeUndefined();
    expect(mockedCreateToken).not.toHaveBeenCalled();
    expect(mockedSendMail).not.toHaveBeenCalled();
  });

  it("resolves generically for a disabled user: no token, no mail", async () => {
    mockedFindUserByEmail.mockResolvedValue({ ...ACTIVE_USER, status: "disabled" } as never);
    await expect(requestPasswordReset("student@test.local")).resolves.toBeUndefined();
    expect(mockedCreateToken).not.toHaveBeenCalled();
    expect(mockedSendMail).not.toHaveBeenCalled();
  });

  it("issues a fresh token on each request (tokens are CSPRNG, not derived from the email)", async () => {
    await requestPasswordReset("student@test.local");
    await requestPasswordReset("student@test.local");
    const first = mockedCreateToken.mock.calls[0][0].tokenHash;
    const second = mockedCreateToken.mock.calls[1][0].tokenHash;
    expect(first).not.toBe(second);
  });
});

describe("confirmPasswordReset (Backlog Item 3)", () => {
  const RAW = newSessionToken().raw;
  const RECORD = {
    id: "token-1",
    userId: "user-1",
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    usedAt: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockedFindToken.mockImplementation(async (hash: string) =>
      hash === sha256Hex(RAW) ? (RECORD as never) : null,
    );
    mockedFindUserById.mockResolvedValue(ACTIVE_USER as never);
    mockedMarkUsed.mockResolvedValue(1);
    mockedConsume.mockResolvedValue(true);
    mockedUpdateUserPassword.mockResolvedValue({} as never);
    mockedRevokeAllSessions.mockResolvedValue(1);
  });

  it("resets the password with a valid token, marks it used, and revokes all sessions", async () => {
    await confirmPasswordReset({ token: RAW, newPassword: "NewPass123" });

    expect(mockedConsume).toHaveBeenCalledTimes(1);
    const { tokenId, userId, passwordHash } = mockedConsume.mock.calls[0][0];
    expect(tokenId).toBe("token-1");
    expect(userId).toBe("user-1");
    // The stored hash is a real PBKDF2 hash of the new password.
    expect(verifyPassword("NewPass123", passwordHash)).toBe(true);
    expect(verifyPassword("WrongPass123", passwordHash)).toBe(false);
    // Token consumption, password rotation, session revocation (and voiding
    // other reset links) happen atomically inside sessionsRepo.consumePasswordReset.
  });

  it("rejects an unknown token and changes nothing", async () => {
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: "no-such-token", newPassword: "NewPass123" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("RESET_TOKEN_INVALID");
    expect(mockedMarkUsed).not.toHaveBeenCalled();
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
    expect(mockedRevokeAllSessions).not.toHaveBeenCalled();
  });

  it("rejects an expired token and changes nothing", async () => {
    mockedFindToken.mockImplementation(async (hash: string) =>
      hash === sha256Hex(RAW)
        ? ({ ...RECORD, expiresAt: new Date(Date.now() - 1000) } as never)
        : null,
    );
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: RAW, newPassword: "NewPass123" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("RESET_TOKEN_INVALID");
    expect(mockedMarkUsed).not.toHaveBeenCalled();
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
  });

  it("rejects a reused token and changes nothing", async () => {
    mockedFindToken.mockImplementation(async (hash: string) =>
      hash === sha256Hex(RAW)
        ? ({ ...RECORD, usedAt: new Date() } as never)
        : null,
    );
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: RAW, newPassword: "NewPass123" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("RESET_TOKEN_INVALID");
    expect(mockedMarkUsed).not.toHaveBeenCalled();
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
  });

  it("rejects a weak new password WITHOUT consuming the token", async () => {
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: RAW, newPassword: "short" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("VALIDATION_WEAK_PASSWORD");
    expect(mockedMarkUsed).not.toHaveBeenCalled();
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
  });

  it("rejects when the token was consumed concurrently (atomic consume returns false)", async () => {
    mockedConsume.mockResolvedValue(false);
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: RAW, newPassword: "NewPass123" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("RESET_TOKEN_INVALID");
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
    expect(mockedRevokeAllSessions).not.toHaveBeenCalled();
  });

  it("rejects when the token owner is no longer an active user", async () => {
    mockedFindUserById.mockResolvedValue({ ...ACTIVE_USER, deletedAt: new Date() } as never);
    let caught: unknown;
    try {
      await confirmPasswordReset({ token: RAW, newPassword: "NewPass123" });
    } catch (error) {
      caught = error;
    }
    expect(resetTokenErrorCode(caught)).toBe("RESET_TOKEN_INVALID");
    expect(mockedUpdateUserPassword).not.toHaveBeenCalled();
  });
});
