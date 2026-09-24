// G1 — XP event ledger repository (append-only; no update/delete paths).
import type { Prisma, PrismaClient } from "@prisma/client";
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
