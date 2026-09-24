// G1 — Gamification / XP foundation (grant only; no grading, streaks, missions, levels, HTTP).
import { Prisma } from "@prisma/client";
import { errors } from "../errors";
import type { XpEvent } from "@prisma/client";
import * as gamificationRepo from "../repositories/gamification.repo";
import type { XpDbClient } from "../repositories/gamification.repo";

export const XP_EVENT_TYPES = [
  "first_correct",
  "recovery_correct",
  "session_complete",
  "streak_day",
  "daily_mission",
  "weekly_mission",
] as const;

export type XpEventType = (typeof XP_EVENT_TYPES)[number];

export interface GrantXpInput {
  userId: string;
  eventType: string;
  points: number;
  idempotencyKey: string;
  referenceId?: string;
}

export interface GrantXpResult {
  granted: boolean;
  event: XpEvent | null;
  reason?: string;
}

function isXpEventType(value: string): value is XpEventType {
  return (XP_EVENT_TYPES as readonly string[]).includes(value);
}

export async function grantXp(
  input: GrantXpInput,
  tx?: XpDbClient,
): Promise<GrantXpResult> {
  if (!isXpEventType(input.eventType)) {
    throw errors.validation([
      {
        field: "eventType",
        code: "XP_INVALID_EVENT_TYPE",
        message: `eventType must be one of: ${XP_EVENT_TYPES.join(", ")}`,
      },
    ]);
  }
  if (typeof input.userId !== "string" || input.userId.trim().length === 0) {
    throw errors.validation([
      { field: "userId", code: "XP_INVALID_USER_ID", message: "userId is required." },
    ]);
  }
  if (!Number.isInteger(input.points) || input.points < 1) {
    throw errors.validation([
      { field: "points", code: "XP_INVALID_POINTS", message: "points must be an integer >= 1." },
    ]);
  }
  if (typeof input.idempotencyKey !== "string" || input.idempotencyKey.trim().length === 0) {
    throw errors.validation([
      { field: "idempotencyKey", code: "XP_INVALID_IDEMPOTENCY_KEY", message: "idempotencyKey is required." },
    ]);
  }

  try {
    const event = await gamificationRepo.createXpEvent(
      {
        userId: input.userId,
        eventType: input.eventType,
        points: input.points,
        idempotencyKey: input.idempotencyKey,
        ...(input.referenceId !== undefined ? { referenceId: input.referenceId } : {}),
      },
      tx,
    );
    return { granted: true, event };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { granted: false, event: null, reason: "DUPLICATE_IDEMPOTENCY_KEY" };
    }
    throw error;
  }
}

export async function sumXpForUser(userId: string, tx?: XpDbClient): Promise<number> {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw errors.validation([
      { field: "userId", code: "XP_INVALID_USER_ID", message: "userId is required." },
    ]);
  }
  return gamificationRepo.sumXpForUser(userId, tx);
}
