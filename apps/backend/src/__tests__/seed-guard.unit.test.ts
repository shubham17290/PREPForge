// Development-seed target guard: pure configuration checks, no database
// is ever contacted (remote-looking hosts below are strings only).
import { describe, expect, it } from "vitest";
import { assertSeedTargetAllowed } from "../core/utils/seed-guard";

const local = (host: string) => `postgresql://user:pass@${host}:5432/prepforge_test`;

describe("assertSeedTargetAllowed", () => {
  it("allows local and CI targets", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(() =>
        assertSeedTargetAllowed({ DATABASE_URL: local(host), NODE_ENV: "test" }),
      ).not.toThrow();
      expect(() => assertSeedTargetAllowed({ DATABASE_URL: local(host) })).not.toThrow();
    }
  });

  it("refuses remote hosts without echoing the connection string", () => {
    let message = "";
    try {
      assertSeedTargetAllowed({
        DATABASE_URL: "postgresql://user:SECRETVALUE@db.example.com:5432/prod",
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("Refusing to run the development seed");
    expect(message).toContain("db.example.com");
    expect(message).not.toContain("SECRETVALUE");
  });

  it("refuses production, missing, and unparseable targets", () => {
    expect(() =>
      assertSeedTargetAllowed({ DATABASE_URL: local("127.0.0.1"), NODE_ENV: "production" }),
    ).toThrow(/production/);
    expect(() => assertSeedTargetAllowed({})).toThrow(/DATABASE_URL is not set/);
    expect(() => assertSeedTargetAllowed({ DATABASE_URL: "not a url" })).toThrow(
      /could not be parsed/,
    );
  });

  it("honours only the explicit override", () => {
    const remote = { DATABASE_URL: "postgresql://user:pass@db.example.com:5432/prod" };
    expect(() =>
      assertSeedTargetAllowed({ ...remote, PREPFORGE_ALLOW_REMOTE_SEED: "1" }),
    ).not.toThrow();
    expect(() =>
      assertSeedTargetAllowed({ ...remote, PREPFORGE_ALLOW_REMOTE_SEED: "true" }),
    ).not.toThrow();
    expect(() => assertSeedTargetAllowed({ ...remote, PREPFORGE_ALLOW_REMOTE_SEED: "0" })).toThrow(
      /Refusing/,
    );
    expect(() =>
      assertSeedTargetAllowed({ ...remote, PREPFORGE_ALLOW_REMOTE_SEED: "yes" }),
    ).toThrow(/Refusing/);
  });
});
