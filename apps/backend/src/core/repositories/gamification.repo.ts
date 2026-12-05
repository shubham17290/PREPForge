// G1 — XP event ledger repository (append-only; no update/delete paths).
import type { Prisma, PrismaClient } from "./prisma-client";
import { prisma } from "./prisma";

export type XpDbClient = Prisma.TransactionClient | PrismaClient;

export interface CreateXpEventInput {
  userId: string;
  eventType: string;
  points: number;
  idempotencyKey: string;
  referenceId?: string;
}

export async function createXpEvent(
  input: CreateXpEventInput,
  db: XpDbClient = prisma,
) {
  return db.xpEvent.create({
    data: {
      userId: input.userId,
      eventType: input.eventType,
      points: input.points,
      idempotencyKey: input.idempotencyKey,
      ...(input.referenceId !== undefined ? { referenceId: input.referenceId } : {}),
    },
  });
}

/**
 * Transaction-safe idempotent insert (`INSERT ... ON CONFLICT DO NOTHING`).
 * Unlike catching P2002 from `create()`, this never raises a constraint error,
 * so PostgreSQL does NOT abort the surrounding transaction (25P02).
 * Returns true iff a new row was inserted.
 */
export async function createXpEventSkipDuplicates(
  input: CreateXpEventInput,
  db: XpDbClient = prisma,
): Promise<boolean> {
  const result = await db.xpEvent.createMany({
    data: [
      {
        userId: input.userId,
        eventType: input.eventType,
        points: input.points,
        idempotencyKey: input.idempotencyKey,
        ...(input.referenceId !== undefined ? { referenceId: input.referenceId } : {}),
      },
    ],
    skipDuplicates: true,
  });
  return result.count === 1;
}

export async function findByKey(
  idempotencyKey: string,
  db: XpDbClient = prisma,
) {
  return db.xpEvent.findUnique({ where: { idempotencyKey } });
}

export async function sumXpForUser(
  userId: string,
  db: XpDbClient = prisma,
): Promise<number> {
  const result = await db.xpEvent.aggregate({
    where: { userId },
    _sum: { points: true },
  });
  return result._sum.points ?? 0;
}
