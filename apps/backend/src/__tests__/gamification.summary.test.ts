// G3 — getLevelSummary service unit tests (mocked repo, no DB).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../core/repositories/gamification.repo", () => ({
  createXpEvent: vi.fn(),
  findByKey: vi.fn(),
  sumXpForUser: vi.fn(),
}));

import * as gamificationRepo from "../core/repositories/gamification.repo";
import { getLevelSummary } from "../core/services/gamification.service";
import { LEVEL_THRESHOLDS } from "../core/config/levels";

const sumXpForUserMock = vi.mocked(gamificationRepo.sumXpForUser);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("G3 getLevelSummary — unit", () => {
  it("16. Zero XP → L1, current_xp 0", async () => {
    sumXpForUserMock.mockResolvedValue(0);
    await expect(getLevelSummary("user-1")).resolves.toEqual({
      level: 1,
      current_xp: 0,
      next_threshold_xp: LEVEL_THRESHOLDS[1],
    });
  });

  it("17. Multiple XP events summed → correct level", async () => {
    // 325 total → L5 (start 320), current 5, next 450.
    sumXpForUserMock.mockResolvedValue(325);
    await expect(getLevelSummary("user-1")).resolves.toEqual({
      level: 5,
      current_xp: 5,
      next_threshold_xp: 450,
    });
  });

  it("18. sumXpForUser called once per request (no N+1)", async () => {
    sumXpForUserMock.mockResolvedValue(10);
    await getLevelSummary("user-1");
    expect(sumXpForUserMock).toHaveBeenCalledTimes(1);
  });

  it("19. sumXpForUser called with correct userId", async () => {
    sumXpForUserMock.mockResolvedValue(0);
    await getLevelSummary("user-9");
    expect(sumXpForUserMock).toHaveBeenCalledWith("user-9", undefined);
  });

  it("20. Max-level user → next_threshold_xp null", async () => {
    sumXpForUserMock.mockResolvedValue(5000);
    await expect(getLevelSummary("user-1")).resolves.toEqual({
      level: 20,
      current_xp: 5000 - LEVEL_THRESHOLDS[19],
      next_threshold_xp: null,
    });
  });
});
