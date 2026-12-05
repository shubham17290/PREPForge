// FR-QREP-01/02 — Student question error reporting (published questions only).
import { Router } from "express";
import { requireAuth } from "../../core/middleware/auth";
import { errors } from "../../core/errors";
import {
  createQuestionReport,
  REPORT_REASONS,
} from "../../core/services/question-report.service";
import { asyncHandler, ok } from "../../core/utils/http";
import { Validator } from "../../core/validation/schema";

export const questionReportsRouter = Router();

questionReportsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) {
      throw errors.malformed();
    }
    const v = new Validator(req.body);
    v.strictKeys(["question_id", "reason", "detail"]);
    const questionId = v.uuid("question_id", { required: true }) as string;
    const reason = v.enumOf("reason", REPORT_REASONS, { required: true });
    const detail = v.string("detail", { max: 1000 });
    v.finish();

    const report = await createQuestionReport(req.principal?.id as string, {
      questionId,
      reason: reason as (typeof REPORT_REASONS)[number],
      detail: detail ?? null,
    });
    ok(res, 201, report);
  }),
);
