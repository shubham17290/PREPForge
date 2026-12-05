// PHASE 8 — Prisma client singleton (Phase 4 §13 core/repositories)
import { createPrismaClient, type PrismaClient } from "./prisma-client";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

let cached: PrismaClient | undefined = global.__prisma;

/** Lazily initialized so importing modules without DATABASE_URL stays safe. */
export function getPrisma(): PrismaClient {
  if (!cached) {
    cached = createPrismaClient();
    if (process.env.NODE_ENV !== "production") global.__prisma = cached;
  }
  return cached;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrisma() as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(client, prop, client);
    if (typeof value === "function") return value.bind(client);
    return Reflect.get(client, prop, receiver);
  },
});
