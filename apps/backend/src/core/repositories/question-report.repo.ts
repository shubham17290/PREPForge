// Question error reports (FR-QREP-01/02; Phase 3 §6.20). Student create + staff queue.
import { Prisma } from "./prisma-client";
import { prisma } from "./prisma";

export type ReportStatus = "open" | "reviewed" | "resolved" | "dismissed";

export async function findReportableQuestion(questionId: string) {
  return prisma.question.findUnique({
    where: { id: questionId },
    select: { id: true, status: true },
  });
}

export async function findOpenReport(reporterUserId: string, questionId: string) {
  return prisma.questionReport.findFirst({
    where: { reporterUserId, questionId, status: "open" },
    select: { id: true },
  });
}

export async function createReport(input: {
  questionId: string;
  reporterUserId: string;
  reason: string;
  detail: string | null;
}) {
  return prisma.questionReport.create({
    data: {
      questionId: input.questionId,
      reporterUserId: input.reporterUserId,
      reason: input.reason,
      detail: input.detail,
    },
  });
}

export async function findReportById(id: string) {
  return prisma.questionReport.findUnique({
    where: { id },
    include: {
      question: {
        select: {
          id: true,
          body: true,
          status: true,
          gateYear: true,
          subject: { select: { id: true, code: true, name: true } },
          topic: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function listReports(
  filters: { status?: ReportStatus; questionId?: string },
  page: number,
  pageSize: number,
) {
  const where: Prisma.QuestionReportWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.questionId ? { questionId: filters.questionId } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.questionReport.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        question: {
          select: {
            id: true,
            body: true,
            status: true,
            gateYear: true,
            subject: { select: { id: true, code: true, name: true } },
            topic: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.questionReport.count({ where }),
  ]);
  return { items, total };
}

/** Atomic transition out of open/reviewed; returns affected row count (0 if already terminal). */
export async function resolveReport(
  id: string,
  status: Exclude<ReportStatus, "open">,
  resolution: string | null,
): Promise<number> {
  const result = await prisma.questionReport.updateMany({
    where: { id, status: { in: ["open", "reviewed"] } },
    data: { status, resolution },
  });
  return result.count;
}
