// Development-seed target guard.
//
// prisma/seed.ts creates a known-credential development account and
// development questions, so it must never run against production or a
// remote database by accident (a local .env can resolve DATABASE_URL to a
// hosted database). Local and CI targets (localhost / 127.0.0.1 / ::1)
// work unchanged; anything else — or NODE_ENV=production — is refused
// unless the operator explicitly sets PREPFORGE_ALLOW_REMOTE_SEED=1.
// Pure and synchronous: it inspects configuration only, never connects,
// and never echoes the connection string.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export interface SeedGuardEnv {
  DATABASE_URL?: string;
  NODE_ENV?: string;
  PREPFORGE_ALLOW_REMOTE_SEED?: string;
}

export function assertSeedTargetAllowed(env: SeedGuardEnv): void {
  const override = env.PREPFORGE_ALLOW_REMOTE_SEED?.trim().toLowerCase();
  if (override === "1" || override === "true") return;

  const refuse = (reason: string): never => {
    throw new Error(
      `Refusing to run the development seed: ${reason}. ` +
        "The seed creates a development account and development questions. " +
        "Point DATABASE_URL at a local database, or set " +
        "PREPFORGE_ALLOW_REMOTE_SEED=1 if this target is really intended.",
    );
  };

  if (env.NODE_ENV === "production") refuse("NODE_ENV is production");

  const raw = env.DATABASE_URL?.trim();
  if (!raw) refuse("DATABASE_URL is not set");

  let host: string;
  try {
    host = new URL(raw as string).hostname.toLowerCase();
  } catch {
    return refuse("DATABASE_URL could not be parsed");
  }
  if (!LOCAL_HOSTS.has(host)) {
    refuse(`DATABASE_URL host "${host || "(none)"}" is not local`);
  }
}
