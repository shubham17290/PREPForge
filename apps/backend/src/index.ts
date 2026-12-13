// PHASE 8 — Application composition (Phase 4 §1, §9, §12)
// Router + middleware chain + global error normalization to the Phase 4 envelope.
import express, { NextFunction, Request, Response } from "express";
import { config } from "./core/config/env";
import { AppError, errors } from "./core/errors";
import { requestId, parseCookies } from "./core/utils/http";
import { sha256Hex } from "./core/utils/crypto";
import { rateLimiter } from "./core/middleware/rate-limit";
import { prisma } from "./core/repositories/prisma";

import { authRouter } from "./api/auth/auth.routes";
import { cspReportRouter } from "./api/csp-report/csp-report.routes";
import { subjectsRouter } from "./api/subjects/subjects.routes";
import { questionsRouter } from "./api/questions/questions.routes";
import { questionReportsRouter } from "./api/questions/question-reports.routes";
import { practiceRouter } from "./api/practice/practice.routes";
import { bookmarksRouter } from "./api/bookmarks/bookmarks.routes";
import { notesRouter } from "./api/notes/notes.routes";
import { analyticsRouter } from "./api/analytics/analytics.routes";
import { gamificationRouter } from "./api/gamification/gamification.routes";
import { adminRouter } from "./api/admin/admin.routes";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.trustProxy);

const allowedOrigins = new Set([config.corsOrigin, ...config.extraAllowedOrigins]);
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isSameHostOrigin(req: Request, origin: string): boolean {
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = req.header("x-forwarded-host")?.split(",")[0].trim();
    return originHost === forwardedHost || originHost === req.headers.host;
  } catch {
    return false;
  }
}

// Request correlation (Phase 4 §9: request-id echoed in header).
app.use((req: Request, res: Response, next: NextFunction) => {
  requestId(req, res);
  next();
});

// Baseline security headers.
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// CORS + CSRF origin enforcement for credentialed cookie requests (API-01).
// Browsers always send `Origin` on cross-site POST/PUT/PATCH/DELETE (and
// `Sec-Fetch-Site: cross-site` on modern engines); non-browser clients such as
// curl/supertest omit both. Same-origin Next.js rewrites match Host.
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.header("origin");
  const fetchSite = req.header("sec-fetch-site");
  const originExplicitlyAllowed = origin ? allowedOrigins.has(origin) : false;
  const originAllowed = origin ? originExplicitlyAllowed || isSameHostOrigin(req, origin) : true;

  res.setHeader(
    "Access-Control-Allow-Origin",
    origin && allowedOrigins.has(origin) ? origin : config.corsOrigin,
  );
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Request-Id");

  if (req.method === "OPTIONS") {
    if (!originAllowed) {
      next(errors.forbiddenOrigin());
      return;
    }
    res.status(204).send();
    return;
  }

  if (MUTATING_METHODS.has(req.method)) {
    // An explicitly allowlisted Origin (FRONTEND_ORIGIN / EXTRA_ALLOWED_ORIGINS)
    // is the documented direct cross-site deployment, so Sec-Fetch-Site:
    // cross-site alone must not reject it. Same-host trust does NOT get this
    // exemption, and every non-allowlisted cross-site mutation stays rejected.
    if (!originAllowed || (fetchSite === "cross-site" && !originExplicitlyAllowed)) {
      next(errors.forbiddenOrigin());
      return;
    }
  }
  next();
});

// JSON body parsing; malformed JSON and oversized bodies are normalized below.
app.use(express.json({ limit: "256kb" }));

// Versioned API root (Phase 4 §12).
const api = express.Router();

// Global per-client throttle (RATE_LIMIT_GLOBAL_PER_MIN). Keyed by session
// cookie when present (so many students behind one campus NAT do not share a
// bucket), otherwise by IP. Disabled under NODE_ENV=test so integration suites
// that issue many requests from one address are not throttled.
if (config.env !== "test") {
  api.use(
    rateLimiter({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.globalPerMinute,
      keyFn: (req) => {
        const token = parseCookies(req.headers.cookie)[config.session.cookieName];
        return token ? `s:${sha256Hex(token)}` : `ip:${req.ip ?? "unknown"}`;
      },
      maxKeys: 20_000,
    }),
  );
}

// Liveness: the process is up (cheap; used by the platform health check).
api.get("/health", (_req: Request, res: Response) => {
  res.json({ success: true, data: { status: "ok", service: "prepforge-backend" } });
});

// Readiness: the database answers. Kept separate from /health so a brief DB
// blip does not make the platform restart a healthy process.
api.get("/health/db", (_req: Request, res: Response) => {
  prisma.$queryRaw`SELECT 1`
    .then(() => res.json({ success: true, data: { status: "ok", database: "reachable" } }))
    .catch((error: unknown) => {
      console.error("[health] database check failed", error);
      res.status(503).json({
        success: false,
        error: { code: "DATABASE_UNAVAILABLE", message: "Database is not reachable.", details: [] },
      });
    });
});

api.use("/csp-report", cspReportRouter);
api.use("/auth", authRouter);
api.use("/subjects", subjectsRouter);
api.use("/questions", questionsRouter);
api.use("/question-reports", questionReportsRouter);
api.use("/practice-sessions", practiceRouter);
api.use("/bookmarks", bookmarksRouter);
api.use("/notes", notesRouter);
api.use("/gamification", gamificationRouter);
api.use("/", analyticsRouter);
api.use("/admin", adminRouter);

app.use(config.apiPrefix, api);

// Unknown route → normalized 404 (Phase 4 §4: never a bare response).
app.use((_req: Request, res: Response) => {
  const error = errors.notFound();
  res.status(error.status).json({
    success: false,
    error: { code: error.code, message: "Route not found.", details: [] },
  });
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const id = res.getHeader("X-Request-Id");
  const errType =
    typeof error === "object" && error !== null && "type" in error
      ? (error as { type?: string }).type
      : undefined;

  // Malformed JSON body → 400 (Phase 4 §9).
  if (errType === "entity.parse.failed") {
    const bad = errors.malformed();
    res
      .status(bad.status)
      .json({ success: false, error: { code: bad.code, message: bad.message, details: [] } });
    return;
  }

  // Oversized JSON body → 413.
  if (errType === "entity.too.large") {
    const tooLarge = errors.payloadTooLarge();
    res.status(tooLarge.status).json({
      success: false,
      error: { code: tooLarge.code, message: tooLarge.message, details: [] },
    });
    return;
  }

  if (error instanceof AppError) {
    for (const [header, value] of Object.entries(error.headers)) res.setHeader(header, value);
    res.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  // Unexpected: log server-side only; never leak internals (Phase 4 §9).
  console.error(`[error] request=${String(id)} route=${req.method} ${req.originalUrl}`, error);
  const internal = errors.internal();
  res.status(internal.status).json({
    success: false,
    error: {
      code: internal.code,
      message: internal.message,
      details: [{ field: "request_id", code: String(id ?? "") }],
    },
  });
});

export default app;

// Entry point when run directly (`npm run dev` / `npm start`).
if (require.main === module) {
  const server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`[backend] API listening on 0.0.0.0:${config.port}${config.apiPrefix}`);
  });

  // Graceful shutdown: stop accepting connections, let in-flight requests
  // finish, release the DB pool. Platforms send SIGTERM before replacing an
  // instance; a hard 10 s cap keeps a stuck request from blocking deploys.
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[backend] ${signal} received — shutting down`);
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();
    server.close(() => {
      prisma
        .$disconnect()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
