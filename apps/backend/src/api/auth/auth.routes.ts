// PHASE 8 — Auth API (Phase 4 §2.1, §3.2.1–3.2.5)
import { Router } from "express";
import { authenticate } from "../../core/middleware/auth";
import { rateLimiter } from "../../core/middleware/rate-limit";
import { config } from "../../core/config/env";
import { errors } from "../../core/errors";
import * as authService from "../../core/services/auth.service";
import { findSubjectById } from "../../core/repositories/taxonomy.repo";
import { findUserById, updateOwnProfile } from "../../core/repositories/users.repo";
import {
  asyncHandler,
  clearSessionCookie,
  clientIp,
  ok,
  setSessionCookie,
} from "../../core/utils/http";
import { Validator } from "../../core/validation/schema";

export const authRouter = Router();

const loginLimiter = rateLimiter({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.loginPerMinute,
  keyFn: (req) =>
    `${req.ip ?? "ip"}:${typeof req.body?.email === "string" ? req.body.email.toLowerCase() : "-"}`,
});

// Per-IP ceiling across distinct emails so one client cannot spray guesses
// across many accounts (or lock out arbitrary victims' emails).
const loginIpLimiter = rateLimiter({
  windowMs: config.rateLimit.windowMs,
  max: Math.max(config.rateLimit.loginPerMinute * 6, 20),
  keyFn: (req) => `ip:${req.ip ?? "unknown"}`,
});

const registerLimiter = rateLimiter({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.registerPerMinute,
  keyFn: (req) => `register:${req.ip ?? "unknown"}`,
});

const resetLimiter = rateLimiter({ windowMs: 60_000, max: 3 });

// Separate instance from resetLimiter so confirm attempts do not consume the
// request budget (and vice versa); same 3/min pattern (Backlog Item 3, C1).
const resetConfirmLimiter = rateLimiter({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.resetConfirmPerMinute,
});

const changePasswordLimiter = rateLimiter({
  windowMs: 60_000,
  max: 5,
  keyFn: (req) => `pwchange:${req.principal?.id ?? req.ip ?? "unknown"}`,
});

// Structural minimum: both the `authenticate` snapshot (narrow select, reused to
// save a round-trip) and freshly fetched/updated rows satisfy this.
function serializeMe(user: {
  id: string;
  email: string;
  fullName: string;
  targetSubjectId: string | null;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  role: { code: string };
}) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    role: user.role.code,
    target_subject_id: user.targetSubjectId,
    email_verified: user.emailVerifiedAt !== null,
    created_at: user.createdAt.toISOString(),
  };
}

authRouter.post(
  "/register",
  registerLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["email", "password", "full_name", "target_subject_id"]);
    const email = v.string("email", { required: true, max: 254, email: true, lowercase: true });
    const password = v.string("password", { required: true, min: 8, max: 72, trim: false });
    const fullName = v.string("full_name", { required: true, min: 2, max: 80 });
    const targetSubjectId = v.uuid("target_subject_id");
    v.finish();

    if (targetSubjectId) {
      const subject = await findSubjectById(targetSubjectId);
      if (!subject) {
        throw errors.validation([
          {
            field: "target_subject_id",
            code: "VALIDATION_UNKNOWN_SUBJECT",
            message: "Target subject does not exist or is inactive.",
          },
        ]);
      }
    }

    const user = await authService.register({
      email: email as string,
      password: password as string,
      fullName: fullName as string,
      targetSubjectId,
    });
    ok(res, 201, {
      id: user.id,
      email: user.email,
      full_name: user.fullName,
      role: user.role,
      email_verified: false,
    });
  }),
);

authRouter.post(
  "/login",
  loginIpLimiter,
  loginLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["email", "password"]);
    const email = v.string("email", { required: true, max: 254, lowercase: true });
    const password = v.string("password", { required: true, max: 72, trim: false });
    v.finish();

    const result = await authService.login({
      email: email as string,
      password: password as string,
      ip: clientIp(req),
    });
    setSessionCookie(res, result.accessToken);
    // The raw session token is delivered ONLY via the HttpOnly cookie above.
    // It must never appear in the JSON body (Backlog Item 2, H1): any XSS,
    // logging, or proxy capture of the response would otherwise yield a
    // bearer-equivalent session. The frontend authenticates via the cookie
    // (credentials: "include") and never reads a token from this response.
    ok(res, 200, {
      expires_at: result.expiresAt.toISOString(),
      user: { id: result.user.id, email: result.user.email, role: result.user.roleCode },
    });
  }),
);

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    await authService.logout(req.sessionId);
    clearSessionCookie(res);
    ok(res, 200, null);
  }),
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    // `authenticate` already joined the active user row alongside the session;
    // reuse that snapshot so /me costs one DB round-trip instead of two.
    const snapshot = req.authUser;
    const user =
      snapshot && snapshot.createdAt instanceof Date
        ? snapshot
        : await findUserById(req.principal?.id as string);
    if (!user || user.deletedAt !== null || user.status !== "active")
      throw errors.unauthenticated();
    ok(res, 200, serializeMe(user));
  }),
);

authRouter.patch(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["full_name", "target_subject_id"]);
    const fullName = v.string("full_name", { min: 2, max: 80 });
    const clearSubject =
      typeof req.body === "object" && req.body !== null && req.body.target_subject_id === null;
    const targetSubjectId = clearSubject ? undefined : v.uuid("target_subject_id");
    v.finish();
    if (fullName === undefined && targetSubjectId === undefined && !clearSubject) {
      throw errors.validation([
        { field: "body", code: "VALIDATION_EMPTY_PATCH", message: "Nothing to update." },
      ]);
    }
    if (targetSubjectId && !(await findSubjectById(targetSubjectId))) {
      throw errors.validation([
        {
          field: "target_subject_id",
          code: "VALIDATION_UNKNOWN_SUBJECT",
          message: "Target subject does not exist or is inactive.",
        },
      ]);
    }
    const userId = req.principal?.id as string;
    const current = await findUserById(userId);
    if (!current || current.deletedAt !== null || current.status !== "active")
      throw errors.unauthenticated();
    const updated = await updateOwnProfile(userId, {
      fullName,
      targetSubjectId: clearSubject ? null : targetSubjectId,
    });
    ok(res, 200, serializeMe(updated));
  }),
);

authRouter.post(
  "/change-password",
  authenticate,
  changePasswordLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["current_password", "new_password"]);
    const currentPassword = v.string("current_password", { required: true, max: 72, trim: false });
    const newPassword = v.string("new_password", { required: true, min: 8, max: 72, trim: false });
    v.finish();
    await authService.changePassword({
      userId: req.principal?.id as string,
      sessionId: req.sessionId,
      currentPassword,
      newPassword,
    });
    ok(res, 200, null);
  }),
);

authRouter.post(
  "/reset-password",
  resetLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["email"]);
    const email = v.string("email", { required: true, max: 254, email: true, lowercase: true });
    v.finish();
    // Generic 200 either way (FR-AUTH-05): the service never reveals whether
    // the email exists, and the raw token is never in this response — it is
    // delivered only inside the emailed reset link (Backlog Item 3, C1).
    await authService.requestPasswordReset(email as string);
    ok(res, 200, null);
  }),
);

authRouter.post(
  "/reset-password/confirm",
  resetConfirmLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["token", "new_password"]);
    const token = v.string("token", { required: true, min: 10, max: 128 });
    const newPassword = v.string("new_password", { required: true, min: 8, max: 72, trim: false });
    v.finish();
    await authService.confirmPasswordReset({
      token: token as string,
      newPassword: newPassword as string,
    });
    ok(res, 200, null);
  }),
);
