// G1 — XP ledger repository integration (isolated TEST_DATABASE_URL only).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma, type PrismaClient } from "../core/repositories/prisma-client";
import { createTestPrismaClient } from "./helpers/test-db";
import { createXpEvent, findByKey, sumXpForUser } from "../core/repositories/gamification.repo";

const RUN = Date.now().toString(36).slice(-6);
const USER_A = `g1-user-a-${RUN}`;
const USER_B = `g1-user-b-${RUN}`;
const KEY_PREFIX = `g1:${RUN}`;

let db: PrismaClient;

beforeAll(async () => {
  db = createTestPrismaClient();
  await db.$connect();

  await db.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  const role = await db.role.findUniqueOrThrow({ where: { code: "student" } });
  const roleId = role.id;

  await ensureUserWithRole(USER_A, `g1-a-${RUN}@test.local`, roleId);
  await ensureUserWithRole(USER_B, `g1-b-${RUN}@test.local`, roleId);
});

async function ensureUserWithRole(id: string, email: string, roleId: string): Promise<void> {
  await db.user.upsert({
    where: { id },
    update: {},
    create: {
      id,
      email,
      passwordHash: "test-hash-not-used",
      roleId,
      fullName: `G1 ${id}`,
    },
  });
}

afterAll(async () => {
  await db.xpEvent.deleteMany({
    where: {
      idempotencyKey: { startsWith: KEY_PREFIX },
      userId: { in: [USER_A, USER_B] },
    },
  });
  await db.user.deleteMany({ where: { id: { in: [USER_A, USER_B] } } });
  await db.$disconnect();
});

describe("G1 gamification.repo integration — isolated TEST_DATABASE_URL", () => {
  it("9. createXpEvent persists row with all fields", async () => {
    const key = `${KEY_PREFIX}:persist`;
    const created = await createXpEvent(
      {
        userId: USER_A,
        eventType: "first_correct",
        points: 2,
        idempotencyKey: key,
        referenceId: "attempt-abc",
      },
      db,
    );

    expect(created.id).toBeTruthy();
    expect(created.userId).toBe(USER_A);
    expect(created.eventType).toBe("first_correct");
    expect(created.points).toBe(2);
    expect(created.idempotencyKey).toBe(key);
    expect(created.referenceId).toBe("attempt-abc");
    expect(created.grantedAt).toBeInstanceOf(Date);

    const loaded = await db.xpEvent.findUnique({ where: { id: created.id } });
    expect(loaded).not.toBeNull();
    expect(loaded?.idempotencyKey).toBe(key);
  });

  it("10. Unique constraint on idempotencyKey blocks duplicate insert", async () => {
    const key = `${KEY_PREFIX}:unique`;
    await createXpEvent(
      { userId: USER_A, eventType: "session_complete", points: 5, idempotencyKey: key },
      db,
    );

    await expect(
      createXpEvent(
        { userId: USER_A, eventType: "session_complete", points: 5, idempotencyKey: key },
        db,
      ),
    ).rejects.toMatchObject({ code: "P2002" });

    const found = await findByKey(key, db);
    expect(found).not.toBeNull();
  });

  it("11. sumXpForUser aggregates correctly across multiple events", async () => {
    const before = await sumXpForUser(USER_A, db);
    await createXpEvent(
      {
        userId: USER_A,
        eventType: "first_correct",
        points: 2,
        idempotencyKey: `${KEY_PREFIX}:sum-1`,
      },
      db,
    );
    await createXpEvent(
      {
        userId: USER_A,
        eventType: "session_complete",
        points: 5,
        idempotencyKey: `${KEY_PREFIX}:sum-2`,
      },
      db,
    );
    await createXpEvent(
      {
        userId: USER_A,
        eventType: "daily_mission",
        points: 5,
        idempotencyKey: `${KEY_PREFIX}:sum-3`,
      },
      db,
    );

    const total = await sumXpForUser(USER_A, db);
    expect(total - before).toBe(12);
    expect(total).toBeGreaterThanOrEqual(12);
  });

  it("12. User isolation: User A total excludes User B rows", async () => {
    const totalABefore = await sumXpForUser(USER_A, db);
    await createXpEvent(
      {
        userId: USER_B,
        eventType: "first_correct",
        points: 2,
        idempotencyKey: `${KEY_PREFIX}:iso-b`,
      },
      db,
    );

    const totalA = await sumXpForUser(USER_A, db);
    const totalB = await sumXpForUser(USER_B, db);

    expect(totalB).toBe(2);
    expect(totalA).toBe(totalABefore);
    const bOnly = await db.xpEvent.findMany({
      where: { userId: USER_B, idempotencyKey: { startsWith: KEY_PREFIX } },
    });
    expect(bOnly.every((row) => row.userId === USER_B)).toBe(true);
    const aHasBKey = await db.xpEvent.findFirst({
      where: { userId: USER_A, idempotencyKey: `${KEY_PREFIX}:iso-b` },
    });
    expect(aHasBKey).toBeNull();
  });

  it("13. Concurrent insert with same key → exactly one succeeds, one throws unique violation", async () => {
    const key = `${KEY_PREFIX}:concurrent`;
    const payload = {
      userId: USER_A,
      eventType: "streak_day" as const,
      points: 1,
      idempotencyKey: key,
    };

    const results = await Promise.allSettled([
      createXpEvent(payload, db),
      createXpEvent(payload, db),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const rejection = rejected[0] as PromiseRejectedResult;
    expect(
      rejection.reason instanceof Prisma.PrismaClientKnownRequestError &&
        rejection.reason.code === "P2002",
    ).toBe(true);

    const rows = await db.xpEvent.findMany({ where: { idempotencyKey: key } });
    expect(rows).toHaveLength(1);
  });
});
