// PHASE 8 — Auth domain service (Phase 4 §3.2.1–3.2.5, §5, §6)
import { Prisma } from "../../core/repositories/prisma-client";
import { config } from "../config/env";
import { AppError, errors } from "../errors";
import {
  hashPasswordAsync,
  newSessionToken,
  sha256Hex,
  verifyAgainstDummyHash,
  verifyPasswordAsync,
} from "../utils/crypto";
import { sendPasswordResetEmail } from "../mail/mailer";
import * as usersRepo from "../repositories/users.repo";
import * as sessionsRepo from "../repositories/sessions.repo";

// ─── Brute-force protection (Phase 4 §6 login row) ───────────────────────────
const MAX_LOCKOUT_ENTRIES = 10_000;
const failCounts = new Map<string, { count: number; windowStart: number }>();
let lastLockoutSweep = 0;

function sweepLockouts(now: number): void {
  if (now - lastLockoutSweep < config.lockout.windowMs) return;
  for (const [k, entry] of failCounts) {
    if (now - entry.windowStart > config.lockout.windowMs) failCounts.delete(k);
  }
  lastLockoutSweep = now;
}

function recordFailure(key: string): void {
  const now = Date.now();
  sweepLockouts(now);
  if (!failCounts.has(key) && failCounts.size >= MAX_LOCKOUT_ENTRIES) {
    const oldest = failCounts.keys().next().value;
    if (oldest !== undefined) failCounts.delete(oldest);
  }
  const entry = failCounts.get(key);
  if (!entry || now - entry.windowStart > config.lockout.windowMs) {
    failCounts.set(key, { count: 1, windowStart: now });
    return;
  }
  entry.count += 1;
}

function isLockedOut(key: string): boolean {
  const entry = failCounts.get(key);
  if (!entry) return false;
  if (Date.now() - entry.windowStart > config.lockout.windowMs) {
    failCounts.delete(key);
    return false;
  }
  return entry.count >= config.lockout.maxFails;
}

function clearFailures(key: string): void {
  failCounts.delete(key);
}

export function assertNotLockedOut(emailKey: string): void {
  if (isLockedOut(emailKey)) throw errors.rateLimited(config.lockout.windowMs / 1000);
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  targetSubjectId?: string;
}

/** Shared password-strength rule for register and password reset: 8–72 chars with at least 1 letter and 1 digit. */
function assertStrongPassword(password: string): void {
  if (
    password.length < 8 ||
    password.length > 72 ||
    !/[a-zA-Z]/.test(password) ||
    !/\d/.test(password)
  ) {
    throw errors.validation([
      {
        field: "password",
        code: "VALIDATION_WEAK_PASSWORD",
        message: "Password must be 8-72 chars with at least 1 letter and 1 digit.",
      },
    ]);
  }
}

export async function register(input: RegisterInput): Promise<{
  id: string;
  email: string;
  fullName: string;
  role: string;
}> {
  assertStrongPassword(input.password);

  const role = await usersRepo.ensureRole("student", "Student");

  try {
    const user = await usersRepo.createUser({
      email: input.email,
      passwordHash: await hashPasswordAsync(input.password),
      fullName: input.fullName,
      roleId: role.id,
      targetSubjectId: input.targetSubjectId,
    });
    return { id: user.id, email: user.email, fullName: user.fullName, role: user.role.code };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw errors.conflict(
        "EMAIL_ALREADY_REGISTERED",
        "An account with this email already exists.",
      );
    }
    throw error;
  }
}

export async function login(input: {
  email: string;
  password: string;
  ip: string | null;
}): Promise<{
  accessToken: string;
  expiresAt: Date;
  user: { id: string; email: string; roleCode: string };
}> {
  const key = input.email.toLowerCase();
  assertNotLockedOut(key);

  const user = await usersRepo.findUserByEmail(input.email);
  // Unknown emails still pay the full PBKDF2 cost so response time does not
  // reveal which accounts exist (account enumeration via timing).
  const passwordOk = user
    ? await verifyPasswordAsync(input.password, user.passwordHash)
    : await verifyAgainstDummyHash(input.password);

  if (!user || !passwordOk) {
    recordFailure(key);
    throw errors.invalidCredentials();
  }
  clearFailures(key);

  if (user.status !== "active" || user.deletedAt !== null) {
    throw errors.accountDisabled();
  }

  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + config.session.ttlMs);
  await sessionsRepo.createAuthSession({
    userId: user.id,
    tokenHash: token.hash,
    ip: input.ip,
    expiresAt,
  });

  return {
    accessToken: token.raw,
    expiresAt,
    user: { id: user.id, email: user.email, roleCode: user.role.code },
  };
}

export async function logout(sessionId: string | undefined): Promise<void> {
  if (sessionId) await sessionsRepo.revokeSession(sessionId);
}

/**
 * FR-AUTH-05 (Should). Response is always generic to prevent account
 * enumeration: unknown/inactive emails resolve exactly like real ones.
 *
 * Backlog Item 3 (C1): the reset token is a CSPRNG opaque token
 * (`newSessionToken()` — `crypto.randomBytes(32)`); only its SHA-256 hash is
 * stored, it expires after `config.passwordReset.ttlMs` (default 1 h), and
 * the raw token is delivered only inside the emailed reset link — never in
 * any API response. When SMTP is not configured the mailer logs a warning
 * and sends nothing; the endpoint still returns generic success.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await usersRepo.findUserByEmail(email);
  if (!user || user.status !== "active" || user.deletedAt !== null) return;
  const token = newSessionToken();
  // Only the newest link works: earlier unused links for this user are
  // invalidated in the same step that stores the new one.
  await sessionsRepo.createPasswordResetToken({
    userId: user.id,
    tokenHash: token.hash,
    expiresAt: new Date(Date.now() + config.passwordReset.ttlMs),
  });
  const resetUrl = `${config.corsOrigin}/reset-password?token=${encodeURIComponent(token.raw)}`;
  // Not awaited: SMTP latency would otherwise make "account exists" responses
  // measurably slower than "unknown email" ones. The mailer logs (never
  // throws on) delivery failures; the catch is belt-and-braces.
  void Promise.resolve(sendPasswordResetEmail(user.email, resetUrl)).catch((error: unknown) => {
    console.error("[mail] Unexpected password reset mail failure.", error);
  });
}

/**
 * Consume a password-reset token and set a new password (Backlog Item 3, C1).
 * Invalid, expired, and already-used tokens all fail with the same generic
 * 422 so the endpoint is not a token oracle. A weak new password is rejected
 * before the token is consumed, so the user can retry with the same link.
 * On success all existing sessions are revoked, so a compromised session
 * cannot survive the reset.
 */
export async function confirmPasswordReset(input: {
  token: string;
  newPassword: string;
}): Promise<void> {
  const invalidToken = (): AppError =>
    errors.validation([
      {
        field: "token",
        code: "RESET_TOKEN_INVALID",
        message: "This reset link is invalid or has expired. Request a new one.",
      },
    ]);
  const record = await sessionsRepo.findPasswordResetTokenByHash(sha256Hex(input.token));
  if (!record || record.usedAt !== null || record.expiresAt.getTime() <= Date.now()) {
    throw invalidToken();
  }
  const user = await usersRepo.findUserById(record.userId);
  if (!user || user.status !== "active" || user.deletedAt !== null) {
    throw invalidToken();
  }
  assertStrongPassword(input.newPassword);
  // Hash before opening the transaction (PBKDF2 runs off-thread), then consume
  // the token, update the password, and revoke all sessions atomically.
  const passwordHash = await hashPasswordAsync(input.newPassword);
  const consumed = await sessionsRepo.consumePasswordReset({
    tokenId: record.id,
    userId: record.userId,
    passwordHash,
  });
  if (!consumed) throw invalidToken();
}

/**
 * Self-service password change. Requires the current password (brute-force
 * guarded per user), enforces the same strength rule as registration, and
 * revokes every other session and outstanding reset link while keeping the
 * caller's session signed in.
 */
export async function changePassword(input: {
  userId: string;
  sessionId: string | undefined;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const key = `pwchange:${input.userId}`;
  assertNotLockedOut(key);
  const user = await usersRepo.findUserById(input.userId);
  if (!user || user.status !== "active" || user.deletedAt !== null) {
    throw errors.unauthenticated();
  }
  const currentOk = await verifyPasswordAsync(input.currentPassword, user.passwordHash);
  if (!currentOk) {
    recordFailure(key);
    throw errors.validation([
      {
        field: "current_password",
        code: "CURRENT_PASSWORD_INCORRECT",
        message: "Current password is incorrect.",
      },
    ]);
  }
  clearFailures(key);
  assertStrongPassword(input.newPassword);
  if (input.newPassword === input.currentPassword) {
    throw errors.validation([
      {
        field: "new_password",
        code: "PASSWORD_UNCHANGED",
        message: "New password must be different from the current one.",
      },
    ]);
  }
  const passwordHash = await hashPasswordAsync(input.newPassword);
  await usersRepo.updateUserPassword(input.userId, passwordHash, undefined, {
    keepSessionId: input.sessionId,
  });
}
