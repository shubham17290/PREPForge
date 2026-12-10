import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearQueryCache,
  invalidateQueries,
  peekQuery,
  runQuery,
  setQueryData,
  subscribeQueryEvents,
} from "./query-cache";

function stubBrowser() {
  const listeners = new Map<string, () => void>();
  const doc = {
    visibilityState: "visible",
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
  };
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", doc);
  return {
    triggerVisibility(state: "visible" | "hidden") {
      doc.visibilityState = state;
      listeners.get("visibilitychange")?.();
    },
  };
}

describe("query-cache", () => {
  beforeEach(() => {
    stubBrowser();
    clearQueryCache();
  });

  afterEach(() => {
    clearQueryCache();
    vi.unstubAllGlobals();
  });

  it("evicts entries older than the 10-minute hard TTL even if unused", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    setQueryData("ttl:ancient", () => "old");
    vi.setSystemTime(1_000_000 + 10 * 60 * 1000 + 1);
    expect(peekQuery("ttl:ancient", Number.MAX_SAFE_INTEGER)).toBeNull();
    // Re-set, confirm the reaper also clears in-flight bookkeeping, not just peeks.
    setQueryData("ttl:ancient2", () => "old2");
    vi.setSystemTime(1_000_000 + (10 * 60 * 1000 + 1) * 2);
    let resolve!: (v: string) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<string>((r) => {
          resolve = r;
        }),
    );
    const pending = runQuery("ttl:ancient2", fetcher);
    resolve("fresh");
    await pending;
    expect(peekQuery("ttl:ancient2", Number.MAX_SAFE_INTEGER)?.data).toBe("fresh");
    vi.useRealTimers();
  });

  it("deduplicates concurrent in-flight requests for the same key", async () => {
    let resolve!: (v: string) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<string>((r) => {
          resolve = r;
        }),
    );
    const p1 = runQuery("dash:summary", fetcher);
    const p2 = runQuery("dash:summary", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolve("ok");
    await expect(p1).resolves.toBe("ok");
    await expect(p2).resolves.toBe("ok");
    expect(peekQuery("dash:summary", 20_000)?.data).toBe("ok");
  });

  it("tracks freshness via staleTime and invalidates only matching prefixes without dropping data", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    setQueryData("dash:summary", () => ({ total: 3 }));
    setQueryData("perf:overview", () => ({ attempts: 9 }));

    expect(peekQuery("dash:summary", 20_000)?.stale).toBe(false);
    vi.setSystemTime(1_000_000 + 21_000);
    expect(peekQuery("dash:summary", 20_000)?.stale).toBe(true);

    setQueryData("dash:summary", () => ({ total: 3 }));
    const events: string[] = [];
    const unsub = subscribeQueryEvents((e) => {
      if (e.type === "invalidate") events.push(e.prefix);
    });
    invalidateQueries("dash:");
    expect(events).toEqual(["dash:"]);
    expect(peekQuery("dash:summary", 60_000)?.stale).toBe(true);
    expect(peekQuery("dash:summary", 60_000)?.data).toEqual({ total: 3 });
    expect(peekQuery("perf:overview", 60_000)?.stale).toBe(false);
    unsub();
    vi.useRealTimers();
  });

  it("clears inFlight on rejection so retries can proceed", async () => {
    await expect(runQuery("k", () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(runQuery("k", () => Promise.resolve(42))).resolves.toBe(42);
    expect(peekQuery("k", 20_000)?.data).toBe(42);
  });

  it("evicts least-recently-used entries beyond 150 items", () => {
    for (let i = 0; i < 150; i++) setQueryData(`k:${i}`, () => i);
    // Touch k:0 so k:1 becomes the oldest entry.
    expect(peekQuery("k:0", 60_000)?.data).toBe(0);
    setQueryData("k:150", () => 150);
    expect(peekQuery("k:0", 60_000)?.data).toBe(0);
    expect(peekQuery("k:1", 60_000)).toBeNull();
    expect(peekQuery("k:150", 60_000)?.data).toBe(150);
  });

  it("is a complete no-op on the server (no window)", async () => {
    vi.unstubAllGlobals();
    setQueryData("secret", () => "server-must-not-store");
    expect(peekQuery("secret", 60_000)).toBeNull();
    await expect(runQuery("secret", () => Promise.resolve(1))).resolves.toBe(1);
    expect(peekQuery("secret", 60_000)).toBeNull();
  });

  it("never repopulates cleared user data when a pre-logout in-flight request resolves", async () => {
    let resolveOld!: (v: { owner: string }) => void;
    const oldRequest = runQuery(
      "dash:summary",
      () =>
        new Promise<{ owner: string }>((resolve) => {
          resolveOld = resolve;
        }),
    );

    // User A logs out (or switches account) while User A's query is still in flight.
    clearQueryCache();
    resolveOld({ owner: "user-A-secret" });
    await expect(oldRequest).resolves.toEqual({ owner: "user-A-secret" });

    expect(peekQuery("dash:summary", 60_000)).toBeNull();

    // User B's subsequent query caches normally in the new epoch.
    await expect(
      runQuery("dash:summary", () => Promise.resolve({ owner: "user-B" })),
    ).resolves.toEqual({
      owner: "user-B",
    });
    expect(peekQuery("dash:summary", 60_000)?.data).toEqual({ owner: "user-B" });
  });
});
