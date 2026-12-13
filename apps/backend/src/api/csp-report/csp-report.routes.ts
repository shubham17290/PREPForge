// CSP violation reporting (Report-URI). Browsers POST here on policy breaches.
// Reports are untrusted telemetry: bounded, rate-limited, never stored, and
// always answered with 204 — the reporter must never learn anything about us.
import { Router, type Request, type Response } from "express";
import express from "express";
import { rateLimiter } from "../../core/middleware/rate-limit";
import { sha256Hex } from "../../core/utils/crypto";

export interface CspViolationSummary {
  readonly documentUri?: string;
  readonly blockedUri?: string;
  readonly violatedDirective?: string;
  readonly effectiveDirective?: string;
}

const MAX_FIELD = 200;
const MAX_REPORTS_PER_MINUTE_PER_IP = 30;

/** Best-effort extraction of the fields worth logging. Never throws. */
export function summarizeCspReport(body: unknown): CspViolationSummary {
  try {
    if (typeof body !== "object" || body === null) return {};
    const root = body as Record<string, unknown>;
    // Legacy `application/csp-report` envelope; also accept a bare JSON object.
    const payload =
      typeof root["csp-report"] === "object" && root["csp-report"] !== null
        ? (root["csp-report"] as Record<string, unknown>)
        : root;
    const pick = (key: string): string | undefined => {
      const value = payload[key];
      if (typeof value !== "string" || value.length === 0) return undefined;
      // Strip control chars/newlines so one report cannot forge log lines.
      // eslint-disable-next-line no-control-regex -- strip control chars so one report cannot forge log lines
      return value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, MAX_FIELD);
    };
    // URIs are logged as origin + path only: query/fragment can carry live
    // secrets (e.g. the password-reset token in the reset page URL), and
    // userinfo must not reach logs either. Non-URL values browsers send
    // ("inline", "eval", ...) keep everything before any ? or #.
    const pickUri = (key: string): string | undefined => {
      const raw = payload[key];
      if (typeof raw !== "string" || raw.length === 0) return undefined;
      // eslint-disable-next-line no-control-regex -- strip control chars so one report cannot forge log lines
      const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, " ");
      let safe: string;
      try {
        const url = new URL(cleaned);
        safe =
          url.protocol === "http:" || url.protocol === "https:"
            ? `${url.origin}${url.pathname}`
            : // data:/blob:/about: etc.: the scheme is the only safe part.
              url.protocol;
      } catch {
        safe = cleaned.split(/[?#]/)[0];
      }
      return safe.length === 0 ? undefined : safe.slice(0, MAX_FIELD);
    };
    return {
      documentUri: pickUri("document-uri"),
      blockedUri: pickUri("blocked-uri"),
      violatedDirective: pick("violated-directive"),
      effectiveDirective: pick("effective-directive"),
    };
  } catch {
    return {};
  }
}

export const cspReportRouter = Router();

cspReportRouter.use(
  rateLimiter({
    windowMs: 60_000,
    max: MAX_REPORTS_PER_MINUTE_PER_IP,
    keyFn: (req: Request) => `csp:${req.ip ?? "unknown"}`,
    maxKeys: 10_000,
  }),
);
// CSP reports arrive as `application/csp-report` (browsers) or
// `application/reports+json` (Reporting API) — not application/json.
cspReportRouter.use(
  express.json({ limit: "16kb", type: ["application/csp-report", "application/reports+json"] }),
);

cspReportRouter.post("/", (req: Request, res: Response) => {
  const summary = summarizeCspReport(req.body);
  const doc = summary.documentUri ?? "unknown-document";
  const blocked = summary.blockedUri ?? "unknown-blocked-uri";
  const directive = summary.effectiveDirective ?? summary.violatedDirective ?? "unknown-directive";
  // Structured single-line log; never include the full report (may reflect
  // internal URLs or injected markup).
  console.warn(
    `[csp] violation doc=${doc} blocked=${blocked} directive=${directive} ip=${sha256Hex(req.ip ?? "unknown").slice(0, 12)}`,
  );
  res.status(204).end();
});
