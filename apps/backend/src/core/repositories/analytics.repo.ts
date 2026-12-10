// PHASE 8 — Analytics derivation data access (Phase 3 §11; Phase 4 §3.2.11–12)
import { Prisma } from "./prisma-client";
import { prisma } from "./prisma";
import { isDraftSelectedAnswers } from "./practice.repo";
import { createSingleFlightCache } from "../utils/async-cache";

export interface AttemptFactRow {
  isCorrect: boolean;
  timeTakenSeconds: number;
  answeredAt: Date;
  subjectId: string;
  topicId: string | null;
  questionId: string;
  difficulty: string;
  questionTypeCode: string;
}

/**
 * Per-user graded attempt facts for on-the-fly analytics (Phase 4 §11).
 * Excludes ungraded draft autosaves and timed in_progress attempts whose
 * verdicts are withheld until session completion. No arbitrary row cap.
 */
export const GRADED_ATTEMPT_WHERE = {
  OR: [{ session: { timed: false } }, { session: { status: { in: ["completed", "submitted"] } } }],
} satisfies Prisma.AttemptWhereInput;

const IS_TEST = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

// Concurrent dashboard/analytics requests share one in-flight query; outside
// tests a 3s TTL also absorbs sequential reads. Always invalidated on writes.
const factsCache = createSingleFlightCache<string, AttemptFactRow[]>({
  ttlMs: IS_TEST ? 0 : 3_000,
  maxEntries: 500,
});

export function invalidateAttemptFacts(userId: string): void {
  factsCache.invalidate(userId);
}

export function attemptFactsForUser(userId: string): Promise<AttemptFactRow[]> {
  return factsCache.get(userId, loadAttemptFactsForUser);
}

async function loadAttemptFactsForUser(userId: string): Promise<AttemptFactRow[]> {
  const rows = await prisma.attempt.findMany({
    where: { userId, ...GRADED_ATTEMPT_WHERE },
    orderBy: { answeredAt: "asc" },
    select: {
      isCorrect: true,
      selectedAnswers: true,
      timeTakenSeconds: true,
      answeredAt: true,
      questionVersion: {
        select: {
          question: {
            select: {
              id: true,
              subjectId: true,
              topicId: true,
              difficulty: true,
              questionType: { select: { code: true } },
            },
          },
        },
      },
    },
  });
  return rows
    .filter((row) => !isDraftSelectedAnswers(row.selectedAnswers))
    .map((row) => ({
      isCorrect: row.isCorrect,
      timeTakenSeconds: row.timeTakenSeconds,
      answeredAt: row.answeredAt,
      subjectId: row.questionVersion.question.subjectId,
      topicId: row.questionVersion.question.topicId,
      questionId: row.questionVersion.question.id,
      difficulty: row.questionVersion.question.difficulty ?? "unknown",
      questionTypeCode: row.questionVersion.question.questionType.code ?? "unknown",
    }));
}

export interface LastSessionRow {
  id: string;
  status: string;
  startedAt: Date;
  endedAt: Date | null;
  modeCode: string;
}

export async function lastSessionForUser(userId: string): Promise<LastSessionRow | null> {
  const session = await prisma.practiceSession.findFirst({
    where: { userId },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      status: true,
      startedAt: true,
      endedAt: true,
      mode: { select: { code: true } },
    },
  });
  return session
    ? {
        id: session.id,
        status: session.status,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        modeCode: session.mode.code,
      }
    : null;
}

// ─── Audit log (Phase 3 §6.21) ───────────────────────────────────────────────

export async function writeAuditEntry(input: {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}): Promise<void> {
  const data: Prisma.AuditLogUncheckedCreateInput = {
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
  };
  if (input.before !== undefined && input.before !== null) {
    data.before = input.before as Prisma.InputJsonValue;
  }
  if (input.after !== undefined && input.after !== null) {
    data.after = input.after as Prisma.InputJsonValue;
  }
  await prisma.auditLog.create({ data });
}

export async function listAuditEntries(
  filters: { entityType?: string; entityId?: string; actorId?: string },
  page: number,
  pageSize: number,
) {
  const where = {
    ...(filters.entityType ? { entityType: filters.entityType } : {}),
    ...(filters.entityId ? { entityId: filters.entityId } : {}),
    ...(filters.actorId ? { actorId: filters.actorId } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { actor: { select: { id: true, email: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, total };
}
