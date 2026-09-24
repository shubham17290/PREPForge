// G3 — Gamification summary API (level only; no streaks, missions, achievements).
import { Router } from "express";
import { requireAuth } from "../../core/middleware/auth";
import { asyncHandler, ok } from "../../core/utils/http";
import { Validator } from "../../core/validation/schema";
import { getLevelSummary } from "../../core/services/gamification.service";

export const gamificationRouter = Router();

gamificationRouter.get(
  "/summary",
  requireAuth,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.query);
    v.strictKeys([]);
    v.finish();
    ok(res, 200, await getLevelSummary(req.principal?.id as string));
  }),
);
