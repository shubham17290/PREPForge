// PHASE 8 — HTTP helpers: envelope, cookies, pagination, async wrapper (Phase 4 §4, §11)
import { NextFunction, Request, RequestHandler, Response } from "express";
import { randomUUID } from "node:crypto";
import { config } from "../config/env";
import { AppError } from "../errors";

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function requestId(req: Request, res: Response): string {
  const incoming = req.header("x-request-id");
  const id = incoming && incoming.length <= 64 ? incoming : randomUUID();
  res.setHeader("X-Request-Id", id);
  return id;
}

export function ok(res: Response, status: number, data: unknown): void {
  res.status(status).json({ success: true, data });
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    // A malformed %-sequence in ANY cookie (often set by an unrelated app on
    // the same domain) must not turn every authenticated request into a 500.
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(config.session.cookieName, rawToken, {
    httpOnly: true,
    secure: config.session.secure,
    sameSite: config.session.sameSite,
    path: "/",
    expires: new Date(Date.now() + config.session.ttlMs),
  });
}

export function clearSessionCookie(res: Response): void {
  res.cookie(config.session.cookieName, "", {
    httpOnly: true,
    secure: config.session.secure,
    sameSite: config.session.sameSite,
    path: "/",
    expires: new Date(0),
  });
}

export interface PageQuery {
  page: number;
  pageSize: number;
}

// Sane ceiling so a huge page cannot overflow skip/offset into a 500; far
// beyond any real list here, and past-the-end pages stay empty pages.
export const MAX_PAGE = 10_000;

export function pageParams(rawPage: unknown, rawSize: unknown): PageQuery {
  const page = normalizeInt(rawPage, config.pagination.defaultPage);
  let pageSize = normalizeInt(rawSize, config.pagination.defaultPageSize);
  if (pageSize < 1) pageSize = config.pagination.defaultPageSize;
  if (pageSize > config.pagination.maxPageSize) pageSize = config.pagination.maxPageSize;
  return { page: Math.min(MAX_PAGE, Math.max(1, page)), pageSize };
}

function normalizeInt(value: unknown, fallback: number): number {
  const parsed = typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function paginationMeta(
  query: PageQuery,
  total: number,
): {
  page: number;
  page_size: number;
  total: number;
} {
  return { page: query.page, page_size: query.pageSize, total };
}

/**
 * Client address as resolved by Express. X-Forwarded-For is honoured only for
 * the hops trusted via the "trust proxy" setting (config.trustProxy), so a
 * client cannot spoof its address by sending the header itself.
 */
export function clientIp(req: Request): string | null {
  // Express only honors X-Forwarded-For when `trust proxy` is configured;
  // reading the raw header directly let clients spoof their IP when unproxied.
  return req.ip ?? req.socket.remoteAddress ?? null;
}

export function assertFound<T>(value: T, code?: string, message?: string): NonNullable<T> {
  if (value === null || value === undefined) {
    throw new AppError(404, code ?? "RESOURCE_NOT_FOUND", message ?? "Resource not found.");
  }
  return value;
}
