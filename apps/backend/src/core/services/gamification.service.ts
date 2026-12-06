// G1 — Gamification / XP foundation (grant only; no grading, streaks, missions, levels, HTTP).
import { Prisma } from "../../core/repositories/prisma-client";
import { errors } from "../errors";
import type { XpEvent } from "../../core/repositories/prisma-client";
import * as gamificationRepo from "../repositories/gamification.repo";
import type { XpDbClient } from "../repositories/gamification.repo";
import { LEVEL_THRESHOLDS } from "../config/levels";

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

export async function grantXp(input: GrantXpInput, tx?: XpDbClient): Promise<GrantXpResult> {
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
      {
        field: "idempotencyKey",
        code: "XP_INVALID_IDEMPOTENCY_KEY",
        message: "idempotencyKey is required.",
      },
    ]);
  }

  if (tx) {
    // Inside $transaction a caught P2002 would still abort Postgres; use
    // ON CONFLICT DO NOTHING so answer re-submits commit cleanly.
    const inserted = await gamificationRepo.createXpEventSkipDuplicates(
      {
        userId: input.userId,
        eventType: input.eventType,
        points: input.points,
        idempotencyKey: input.idempotencyKey,
        ...(input.referenceId !== undefined ? { referenceId: input.referenceId } : {}),
      },
      tx,
    );
    if (!inserted) {
      return { granted: false, event: null, reason: "DUPLICATE_IDEMPOTENCY_KEY" };
    }
    const event = await gamificationRepo.findByKey(input.idempotencyKey, tx);
    return { granted: true, event };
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
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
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

// ─── G2 — pure attempt XP decision (no DB) ──────────────────────────────────

export interface PriorAttemptFact {
  attemptId: string;
  isCorrect: boolean;
  answeredAt: Date;
}

export interface ComputedAttemptXp {
  eventType: "first_correct" | "recovery_correct";
  points: number;
  idempotencyKey: string;
}

/**
 * Pure decision for attempt XP. priorHistory must be ordered asc and must NOT
 * include the current attempt. No DB access.
 */
export function computeAttemptXp(input: {
  userId: string;
  attemptId: string;
  questionId: string;
  isCorrect: boolean;
  priorHistory: PriorAttemptFact[];
}): ComputedAttemptXp | null {
  if (!input.isCorrect) {
    return null;
  }

  let hasPriorCorrect = false;
  let lastWrongAttemptId: string | null = null;

  for (const fact of input.priorHistory) {
    if (fact.isCorrect) {
      hasPriorCorrect = true;
      lastWrongAttemptId = null;
    } else {
      lastWrongAttemptId = fact.attemptId;
    }
  }

  if (lastWrongAttemptId !== null) {
    return {
      eventType: "recovery_correct",
      points: 4,
      idempotencyKey: `recovery_correct:${input.userId}:${input.questionId}:${lastWrongAttemptId}`,
    };
  }

  if (!hasPriorCorrect) {
    return {
      eventType: "first_correct",
      points: 2,
      idempotencyKey: `first_correct:${input.userId}:${input.questionId}`,
    };
  }

  return null;
}

// ─── G3 — level system (pure compute + DB-backed summary) ────────────────────

export interface LevelInfo {
  level: number;
  current_xp: number;
  next_threshold_xp: number | null;
}

/**
 * Pure level decision. No DB access, no side effects.
 * current_xp = progress WITHIN the current level (totalXp - level start).
 * Negative / non-finite input clamps to 0 (L1).
 */
export function computeLevel(totalXp: number): LevelInfo {
  const total = Number.isFinite(totalXp) && totalXp > 0 ? Math.floor(totalXp) : 0;

  let level = 1;
  for (let i = 0; i < LEVEL_THRESHOLDS.length; i++) {
    if (total >= LEVEL_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }

  const currentThreshold = LEVEL_THRESHOLDS[level - 1];
  const next = level < LEVEL_THRESHOLDS.length ? LEVEL_THRESHOLDS[level] : null;
  return {
    level,
    current_xp: total - currentThreshold,
    next_threshold_xp: next,
  };
}

/** DB-backed level summary: sums the XP ledger, then applies the pure curve. */
export async function getLevelSummary(userId: string, tx?: XpDbClient): Promise<LevelInfo> {
  const total = await sumXpForUser(userId, tx);
  return computeLevel(total);
}
