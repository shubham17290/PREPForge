import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../core/repositories/analytics.repo", () => ({
  attemptFactsForUser: vi.fn(),
  lastSessionForUser: vi.fn(),
}));

vi.mock("../core/repositories/taxonomy.repo", () => ({
  topicInfoMap: vi.fn(),
  subjectNamesByIds: vi.fn().mockResolvedValue(
    new Map([
      ["subj-1", { id: "subj-1", code: "cs", name: "Computer Science" }],
      ["subj-2", { id: "subj-2", code: "ma", name: "Mathematics" }],
    ]),
  ),
}));

import {
  dashboardWeakTopics,
  performanceByType,
  performanceDifficulty,
  performanceOverview,
  performanceSubjects,
  performanceTopics,
  performanceTrend,
} from "../core/services/analytics.service";
import { attemptFactsForUser, lastSessionForUser } from "../core/repositories/analytics.repo";
import { topicInfoMap } from "../core/repositories/taxonomy.repo";
import type { AttemptFactRow } from "../core/repositories/analytics.repo";

const attemptFactsMock = vi.mocked(attemptFactsForUser);
const lastSessionMock = vi.mocked(lastSessionForUser);
const topicInfoMock = vi.mocked(topicInfoMap);

function makeFact(overrides: Partial<AttemptFactRow> = {}): AttemptFactRow {
  return {
    isCorrect: true,
    timeTakenSeconds: 60,
    answeredAt: new Date("2026-03-10T10:00:00Z"),
    subjectId: "subj-1",
    topicId: "topic-1",
    questionId: "q-1",
    difficulty: "easy",
    questionTypeCode: "mcq",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  lastSessionMock.mockResolvedValue(null);
  topicInfoMock.mockResolvedValue(new Map());
});

describe("Analytics service — baseline (existing)", () => {
  it("1. performanceOverview returns total_attempts, accuracy, avg_time_s, streak_days, last_session", async () => {
    attemptFactsMock.mockResolvedValue([
      makeFact({
        isCorrect: true,
        timeTakenSeconds: 30,
        answeredAt: new Date("2026-03-10T10:00:00Z"),
      }),
      makeFact({
        isCorrect: false,
        timeTakenSeconds: 90,
        answeredAt: new Date("2026-03-10T11:00:00Z"),
      }),
    ]);
    lastSessionMock.mockResolvedValue({
      id: "sess-1",
      status: "completed",
      startedAt: new Date("2026-03-10T09:00:00Z"),
      endedAt: new Date(),
      modeCode: "topic",
    });

    const result = await performanceOverview("user-1");

    expect(result.total_attempts).toBe(2);
    expect(result.accuracy).toBe(0.5);
    expect(result.avg_time_s).toBe(60);
    expect(result.last_session).not.toBeNull();
    expect(result.last_session!.id).toBe("sess-1");
    expect(typeof result.streak_days).toBe("number");
  });

  it("2. performanceSubjects paginated, per-subject accuracy correct", async () => {
    attemptFactsMock.mockResolvedValue([
      makeFact({ subjectId: "subj-1", isCorrect: true, timeTakenSeconds: 30 }),
      makeFact({ subjectId: "subj-1", isCorrect: true, timeTakenSeconds: 30 }),
      makeFact({ subjectId: "subj-1", isCorrect: false, timeTakenSeconds: 60 }),
      makeFact({ subjectId: "subj-2", isCorrect: true, timeTakenSeconds: 20 }),
    ]);
    // mock prisma.subject.findMany inside performanceSubjects
    const { prisma } = await import("../core/repositories/prisma");
    vi.spyOn(prisma.subject, "findMany").mockResolvedValueOnce([
      { id: "subj-1", name: "Subject 1" },
      { id: "subj-2", name: "Subject 2" },
    ] as never);

    const result = await performanceSubjects("user-1", 1, 20);

    expect(result.meta.total).toBe(2);
    const s1 = result.items.find((s) => s.subject_id === "subj-1")!;
    expect(s1.attempts).toBe(3);
    expect(s1.correct).toBe(2);
    expect(s1.accuracy).toBe(0.67);
    expect(s1.avg_time_s).toBe(40);
    const s2 = result.items.find((s) => s.subject_id === "subj-2")!;
    expect(s2.accuracy).toBe(1);
    expect(result.items.length).toBe(2);
  });

  it("3. performanceTopics paginated, weak flag correct for accuracy <0.45 and attempts >=5", async () => {
    const facts: AttemptFactRow[] = [];
    // topic-weak: 5 attempts, 2 correct => 0.4 -> weak true
    for (let i = 0; i < 2; i++)
      facts.push(makeFact({ topicId: "topic-weak", isCorrect: true, timeTakenSeconds: 30 }));
    for (let i = 0; i < 3; i++)
      facts.push(makeFact({ topicId: "topic-weak", isCorrect: false, timeTakenSeconds: 30 }));
    // topic-not-weak: 5 attempts, 3 correct => 0.6 -> not weak
    for (let i = 0; i < 3; i++)
      facts.push(makeFact({ topicId: "topic-ok", isCorrect: true, timeTakenSeconds: 30 }));
    for (let i = 0; i < 2; i++)
      facts.push(makeFact({ topicId: "topic-ok", isCorrect: false, timeTakenSeconds: 30 }));
    // topic-small: 2 attempts, 0 correct => 0.0 but attempts <5 -> not weak
    for (let i = 0; i < 2; i++)
      facts.push(makeFact({ topicId: "topic-small", isCorrect: false, timeTakenSeconds: 30 }));
    attemptFactsMock.mockResolvedValue(facts);
    topicInfoMock.mockResolvedValue(
      new Map([
        ["topic-weak", { id: "topic-weak", name: "Weak", subjectId: "subj-1", subjectName: "S1" }],
        ["topic-ok", { id: "topic-ok", name: "Ok", subjectId: "subj-1", subjectName: "S1" }],
        [
          "topic-small",
          { id: "topic-small", name: "Small", subjectId: "subj-1", subjectName: "S1" },
        ],
      ]),
    );

    const result = await performanceTopics("user-1", 1, 20);
    const weak = result.items.find((t) => t.topic_id === "topic-weak")!;
    expect(weak.weak).toBe(true);
    expect(weak.accuracy).toBe(0.4);
    const ok = result.items.find((t) => t.topic_id === "topic-ok")!;
    expect(ok.weak).toBe(false);
    const small = result.items.find((t) => t.topic_id === "topic-small")!;
    expect(small.weak).toBe(false);
  });

  it("4. dashboardWeakTopics only weak topics, sorted by priority, capped by limit", async () => {
    const facts: AttemptFactRow[] = [];
    // make 3 weak topics with different accuracy / recency
    for (let i = 0; i < 5; i++)
      facts.push(
        makeFact({
          topicId: "t1",
          isCorrect: i < 1,
          answeredAt: new Date("2026-03-10T10:00:00Z"),
          timeTakenSeconds: 30,
        }),
      ); // 0.2
    for (let i = 0; i < 5; i++)
      facts.push(
        makeFact({
          topicId: "t2",
          isCorrect: i < 2,
          answeredAt: new Date("2026-03-09T10:00:00Z"),
          timeTakenSeconds: 30,
        }),
      ); // 0.4
    for (let i = 0; i < 5; i++)
      facts.push(
        makeFact({ topicId: "t3", isCorrect: true, answeredAt: new Date(), timeTakenSeconds: 30 }),
      ); // 1.0 not weak
    attemptFactsMock.mockResolvedValue(facts);
    topicInfoMock.mockResolvedValue(
      new Map([
        ["t1", { id: "t1", name: "T1", subjectId: "s1", subjectName: "S1" }],
        ["t2", { id: "t2", name: "T2", subjectId: "s1", subjectName: "S1" }],
        ["t3", { id: "t3", name: "T3", subjectId: "s1", subjectName: "S1" }],
      ]),
    );

    const result = await dashboardWeakTopics("user-1", 1);
    expect(result.length).toBe(1);
    expect(result[0].topic_id).toBe("t1"); // most weak (lowest accuracy) first
    const all = await dashboardWeakTopics("user-1", 10);
    expect(all.every((x) => x.weak)).toBe(true);
    expect(all.length).toBe(2);
  });
});

describe("Analytics service — T24.3 new", () => {
  it("5. performanceDifficulty groups by difficulty, accuracy = correct/attempts, avg_time_s rounded", async () => {
    attemptFactsMock.mockResolvedValue([
      makeFact({ difficulty: "easy", isCorrect: true, timeTakenSeconds: 30 }),
      makeFact({ difficulty: "easy", isCorrect: false, timeTakenSeconds: 90 }),
      makeFact({ difficulty: "hard", isCorrect: true, timeTakenSeconds: 60 }),
    ]);

    const result = await performanceDifficulty("user-1");
    expect(result.meta.total).toBe(2);
    const easy = result.items.find((d) => d.difficulty === "easy")!;
    expect(easy.attempts).toBe(2);
    expect(easy.correct).toBe(1);
    expect(easy.accuracy).toBe(0.5);
    expect(easy.avg_time_s).toBe(60);
    const hard = result.items.find((d) => d.difficulty === "hard")!;
    expect(hard.accuracy).toBe(1);
  });

  it("6. performanceByType groups by MCQ/MSQ/NAT, same shape", async () => {
    attemptFactsMock.mockResolvedValue([
      makeFact({ questionTypeCode: "mcq", isCorrect: true, timeTakenSeconds: 20 }),
      makeFact({ questionTypeCode: "mcq", isCorrect: false, timeTakenSeconds: 40 }),
      makeFact({ questionTypeCode: "nat", isCorrect: true, timeTakenSeconds: 60 }),
    ]);

    const result = await performanceByType("user-1");
    const mcq = result.items.find((t) => t.type_code === "mcq")!;
    expect(mcq.attempts).toBe(2);
    expect(mcq.accuracy).toBe(0.5);
    expect(mcq.avg_time_s).toBe(30);
    const nat = result.items.find((t) => t.type_code === "nat")!;
    expect(nat.attempts).toBe(1);
    expect(nat.accuracy).toBe(1);
  });

  it("7. performanceTrend buckets by ISO week, returns oldest→newest, weeks param respected", async () => {
    attemptFactsMock.mockResolvedValue([
      makeFact({ answeredAt: new Date("2026-01-05T10:00:00Z"), isCorrect: true }), // 2026-W02
      makeFact({ answeredAt: new Date("2026-01-06T10:00:00Z"), isCorrect: false }), // same week
      makeFact({ answeredAt: new Date("2026-01-12T10:00:00Z"), isCorrect: true }), // 2026-W03
    ]);

    const all = await performanceTrend("user-1", 12);
    expect(all.points.length).toBe(2);
    expect(all.points[0].week < all.points[1].week).toBe(true);
    expect(all.points[0].attempts).toBe(2);
    expect(all.points[1].attempts).toBe(1);

    const one = await performanceTrend("user-1", 1);
    expect(one.points.length).toBe(1);
    expect(one.points[0].week).toBe(all.points[1].week);
  });

  it("8. N+1 prevention: attemptFactsForUser called ONCE per service call", async () => {
    attemptFactsMock.mockResolvedValue([makeFact()]);
    await performanceDifficulty("user-1");
    expect(attemptFactsMock).toHaveBeenCalledTimes(1);
    vi.clearAllMocks();
    attemptFactsMock.mockResolvedValue([makeFact()]);
    await performanceByType("user-1");
    expect(attemptFactsMock).toHaveBeenCalledTimes(1);
    vi.clearAllMocks();
    attemptFactsMock.mockResolvedValue([makeFact()]);
    await performanceTrend("user-1", 12);
    expect(attemptFactsMock).toHaveBeenCalledTimes(1);
  });

  it("9. Ownership: all three take userId and never query another user", async () => {
    attemptFactsMock.mockResolvedValue([]);
    await performanceDifficulty("user-A");
    expect(attemptFactsMock).toHaveBeenCalledWith("user-A");
    await performanceByType("user-A");
    expect(attemptFactsMock).toHaveBeenCalledWith("user-A");
    await performanceTrend("user-A", 12);
    expect(attemptFactsMock).toHaveBeenCalledWith("user-A");
    expect(attemptFactsMock).not.toHaveBeenCalledWith("user-B");
  });

  it("10. Empty user returns empty items/points, not error", async () => {
    attemptFactsMock.mockResolvedValue([]);
    const d = await performanceDifficulty("new-user");
    expect(d.items).toEqual([]);
    expect(d.meta.total).toBe(0);
    const t = await performanceByType("new-user");
    expect(t.items).toEqual([]);
    const tr = await performanceTrend("new-user", 12);
    expect(tr.points).toEqual([]);
  });
});
