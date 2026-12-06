// FR-QREP-01/02 — Student error reports → moderator/admin quality queue.
import { Prisma } from "../repositories/prisma-client";
import { errors } from "../errors";
import * as reportRepo from "../repositories/question-report.repo";
import { writeAuditEntry } from "../repositories/analytics.repo";

export const REPORT_REASONS = [
  "wrong_answer",
  "ambiguous",
  "typo",
  "broken_content",
  "duplicate",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export async function createQuestionReport(
  reporterUserId: string,
  input: { questionId: string; reason: ReportReason; detail?: string | null },
) {
  const question = await reportRepo.findReportableQuestion(input.questionId);
  if (!question || question.status !== "published") {
    throw errors.notFound("QUESTION_NOT_FOUND", "Published question not found.");
  }
  const detail = input.detail?.trim() ? input.detail.trim() : null;
  try {
    const report = await reportRepo.createReport({
      questionId: input.questionId,
      reporterUserId,
      reason: input.reason,
      detail,
    });
    return {
      id: report.id,
      question_id: report.questionId,
      reason: report.reason,
      detail: report.detail,
      status: report.status,
      created_at: report.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw errors.conflict(
        "ALREADY_REPORTED",
        "You already have an open report for this question.",
      );
    }
    throw error;
  }
}

export async function listQuestionReports(
  filters: { status?: reportRepo.ReportStatus; questionId?: string },
  page: number,
  pageSize: number,
) {
  const { items, total } = await reportRepo.listReports(filters, page, pageSize);
  return {
    total,
    items: items.map((row) => ({
      id: row.id,
      question_id: row.questionId,
      reason: row.reason,
      detail: row.detail,
      status: row.status,
      resolution: row.resolution,
      created_at: row.createdAt.toISOString(),
      // Deliberately omits reporter PII (Phase 4 §5.2: moderators see no student PII).
      question: {
        id: row.question.id,
        body: row.question.body,
        status: row.question.status,
        gate_year: row.question.gateYear,
        subject: row.question.subject,
        topic: row.question.topic,
      },
    })),
  };
}

export async function resolveQuestionReport(
  actorId: string,
  reportId: string,
  input: { status: "reviewed" | "resolved" | "dismissed"; resolution?: string | null },
) {
  const existing = await reportRepo.findReportById(reportId);
  if (!existing) throw errors.notFound("REPORT_NOT_FOUND", "Question report not found.");
  const resolution = input.resolution?.trim() ? input.resolution.trim() : null;
  if ((input.status === "resolved" || input.status === "dismissed") && !resolution) {
    throw errors.validation([
      {
        field: "resolution",
        code: "VALIDATION_REQUIRED",
        message: "Provide a moderator note when resolving or dismissing a report.",
      },
    ]);
  }
  const changed = await reportRepo.resolveReport(reportId, input.status, resolution);
  if (changed === 0) {
    throw errors.conflict("CONFLICT_STATE_INVALID", `Report is already ${existing.status}.`);
  }
  const updated = { ...existing, status: input.status, resolution };
  await writeAuditEntry({
    actorId,
    action: "question_report.resolve",
    entityType: "question_reports",
    entityId: reportId,
    before: { status: existing.status },
    after: { status: updated.status, questionId: existing.questionId },
  });
  return {
    id: updated.id,
    question_id: updated.questionId,
    status: updated.status,
    resolution: updated.resolution,
  };
}
