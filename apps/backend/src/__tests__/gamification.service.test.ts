import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../core/repositories/prisma-client";

vi.mock("../core/repositories/gamification.repo", () => ({
  createXpEvent: vi.fn(),
  findByKey: vi.fn(),
  sumXpForUser: vi.fn(),
}));

import * as gamificationRepo from "../core/repositories/gamification.repo";
import { grantXp, sumXpForUser, XP_EVENT_TYPES } from "../core/services/gamification.service";

const createXpEventMock = vi.mocked(gamificationRepo.createXpEvent);
const sumXpForUserMock = vi.mocked(gamificationRepo.sumXpForUser);

const baseGrant = {
  userId: "user-1",
  eventType: "first_correct",
  points: 2,
  idempotencyKey: "first_correct:user-1:q-1",
  referenceId: "attempt-1",
};

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "xp-1",
    userId: "user-1",
    eventType: "first_correct",
    points: 2,
    idempotencyKey: "first_correct:user-1:q-1",
    grantedAt: new Date("2026-09-24T12:00:00Z"),
    referenceId: "attempt-1",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("G1 grantXp — unit", () => {
  it("1. Valid first grant → granted=true, event returned", async () => {
    createXpEventMock.mockResolvedValue(makeEvent() as never);

    const result = await grantXp(baseGrant);

    expect(result.granted).toBe(true);
    expect(result.event).not.toBeNull();
    expect(result.event?.idempotencyKey).toBe("first_correct:user-1:q-1");
    expect(createXpEventMock).toHaveBeenCalledWith(
      {
        userId: "user-1",
        eventType: "first_correct",
        points: 2,
        idempotencyKey: "first_correct:user-1:q-1",
        referenceId: "attempt-1",
      },
      undefined,
    );
  });

  it("2. Same idempotencyKey second call → granted=false, no new row", async () => {
    createXpEventMock.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "5.19.1",
      }),
    );

    const result = await grantXp(baseGrant);

    expect(result.granted).toBe(false);
    expect(result.event).toBeNull();
    expect(result.reason).toBe("DUPLICATE_IDEMPOTENCY_KEY");
    expect(createXpEventMock).toHaveBeenCalledTimes(1);
  });

  it("3. Different key → granted=true, second row", async () => {
    createXpEventMock
      .mockResolvedValueOnce(makeEvent() as never)
      .mockResolvedValueOnce(
        makeEvent({
          id: "xp-2",
          idempotencyKey: "first_correct:user-1:q-2",
          referenceId: "attempt-2",
        }) as never,
      );

    const first = await grantXp(baseGrant);
    const second = await grantXp({ ...baseGrant, idempotencyKey: "first_correct:user-1:q-2", referenceId: "attempt-2" });

    expect(first.granted).toBe(true);
    expect(second.granted).toBe(true);
    expect(second.event?.id).toBe("xp-2");
    expect(createXpEventMock).toHaveBeenCalledTimes(2);
  });

  it("4. Unknown eventType → throws validation error", async () => {
    await expect(
      grantXp({ ...baseGrant, eventType: "leaderboard_bonus" }),
    ).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      details: expect.arrayContaining([
        expect.objectContaining({ field: "eventType", code: "XP_INVALID_EVENT_TYPE" }),
      ]),
    });
    expect(createXpEventMock).not.toHaveBeenCalled();
  });

  it("5. Non-positive points (0 / -1) → throws", async () => {
    await expect(grantXp({ ...baseGrant, points: 0 })).rejects.toMatchObject({
      status: 422,
      details: expect.arrayContaining([
        expect.objectContaining({ code: "XP_INVALID_POINTS" }),
      ]),
    });
    await expect(grantXp({ ...baseGrant, points: -1 })).rejects.toMatchObject({
      status: 422,
      details: expect.arrayContaining([
        expect.objectContaining({ code: "XP_INVALID_POINTS" }),
      ]),
    });
    expect(createXpEventMock).not.toHaveBeenCalled();
  });

  it("6. Empty idempotencyKey → throws", async () => {
    await expect(grantXp({ ...baseGrant, idempotencyKey: "  " })).rejects.toMatchObject({
      status: 422,
      details: expect.arrayContaining([
        expect.objectContaining({ code: "XP_INVALID_IDEMPOTENCY_KEY" }),
      ]),
    });
    expect(createXpEventMock).not.toHaveBeenCalled();
  });

  it("7. Empty userId → throws", async () => {
    await expect(grantXp({ ...baseGrant, userId: "" })).rejects.toMatchObject({
      status: 422,
      details: expect.arrayContaining([
        expect.objectContaining({ code: "XP_INVALID_USER_ID" }),
      ]),
    });
    expect(createXpEventMock).not.toHaveBeenCalled();
  });
});

describe("G1 sumXpForUser — unit", () => {
  it("8. sumXpForUser returns 0 for user with no events", async () => {
    sumXpForUserMock.mockResolvedValue(0);
    const total = await sumXpForUser("user-empty");
    expect(total).toBe(0);
    expect(sumXpForUserMock).toHaveBeenCalledWith("user-empty", undefined);
  });
});

describe("G1 XP_EVENT_TYPES lock", () => {
  it("exposes exactly the six locked event types", () => {
    expect([...XP_EVENT_TYPES].sort()).toEqual(
      [
        "daily_mission",
        "first_correct",
        "recovery_correct",
        "session_complete",
        "streak_day",
        "weekly_mission",
      ].sort(),
    );
  });
});
