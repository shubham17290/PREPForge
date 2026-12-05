// Prisma 7 client factory + type re-exports.
// Uses the official `pg` driver adapter (`@prisma/adapter-pg`) with the
// Rust-free TypeScript client generated into `src/generated/prisma`.
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool, type PoolConfig } from "pg";
import { PrismaClient, type Prisma } from "../../generated/prisma/client";

export * from "../../generated/prisma/client";

export interface CreatePrismaClientOptions {
  log?: Prisma.PrismaClientOptions["log"];
  poolConfig?: Omit<PoolConfig, "connectionString">;
}

export function defaultPrismaLog(): Prisma.PrismaClientOptions["log"] {
  return process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"];
}

export function createPrismaClient(
  databaseUrl?: string,
  options: CreatePrismaClientOptions = {},
): PrismaClient {
  const connectionString = (databaseUrl ?? process.env.DATABASE_URL)?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to initialize PrismaClient.");
  }

  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...options.poolConfig,
  });
  // Prevent idle-pool socket errors from crashing the Node process; Prisma
  // surfaces query failures through its own error handling.
  pool.on("error", () => undefined);

  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return new PrismaClient({
    adapter,
    log: options.log ?? defaultPrismaLog(),
  });
}
