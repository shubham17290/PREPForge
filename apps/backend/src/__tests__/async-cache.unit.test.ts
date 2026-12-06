import { describe, expect, it, vi } from "vitest";
import { createSingleFlightCache } from "../core/utils/async-cache";
import { Validator } from "../core/validation/schema";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createSingleFlightCache", () => {
  it("deduplicates concurrent loads for the same key into one loader call", async () => {
    const cache = createSingleFlightCache<string, number>({ ttlMs: 0 });
    const d = deferred<number>();
    const loader = vi.fn().mockReturnValue(d.promise);

    const a = cache.get("u1", loader);
    const b = cache.get("u1", loader);
    d.resolve(42);

    await expect(Promise.all([a, b])).resolves.toEqual([42, 42]);
    expect(loader).toHaveBeenCalledTimes(1);

    // ttlMs=0 caches nothing after settle.
    await cache.get("u1", vi.fn().mockResolvedValue(7));
    expect(cache.size).toBe(0);
  });

  it("serves fresh values within TTL and reloads after expiry", async () => {
    let now = 1_000;
    const cache = createSingleFlightCache<string, string>({ ttlMs: 50, now: () => now });
    let calls = 0;
    const loader = vi.fn(async () => `v${++calls}`);

    await expect(cache.get("k", loader)).resolves.toBe("v1");
    now += 49;
    await expect(cache.get("k", loader)).resolves.toBe("v1");
    expect(loader).toHaveBeenCalledTimes(1);

    now += 2;
    await expect(cache.get("k", loader)).resolves.toBe("v2");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not repopulate a key that was invalidated while its load was in flight", async () => {
    const now = 0;
    const cache = createSingleFlightCache<string, string>({ ttlMs: 1_000, now: () => now });
    const d = deferred<string>();
    const first = cache.get("k", () => d.promise);
    cache.invalidate("k");
    d.resolve("stale");
    await expect(first).resolves.toBe("stale");

    await expect(cache.get("k", async () => "fresh")).resolves.toBe("fresh");
    await expect(cache.get("k", async () => "unused")).resolves.toBe("fresh");
  });

  it("evicts failed loads so the next call can retry", async () => {
    const cache = createSingleFlightCache<string, string>({ ttlMs: 1_000 });
    await expect(
      cache.get("k", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(cache.size).toBe(0);
    await expect(cache.get("k", async () => "ok")).resolves.toBe("ok");
  });

  it("bounds stored entries to maxEntries", async () => {
    const cache = createSingleFlightCache<number, number>({ ttlMs: 1_000, maxEntries: 3 });
    for (let i = 0; i < 10; i++) await cache.get(i, async (k) => k * 2);
    expect(cache.size).toBeLessThanOrEqual(3);
  });
});

describe("Validator.uuidList", () => {
  const U1 = "11111111-1111-4111-8111-111111111111";
  const U2 = "22222222-2222-4222-8222-222222222222";

  it("accepts repeated params and comma-separated lists, deduplicating", () => {
    const v1 = new Validator({ question_ids: [U1, U2] });
    expect(v1.uuidList("question_ids")).toEqual([U1, U2]);
    const v2 = new Validator({ question_ids: `${U1}, ${U2},${U1}` });
    expect(v2.uuidList("question_ids")).toEqual([U1, U2]);
    expect(new Validator({}).uuidList("question_ids")).toBeUndefined();
  });

  it("rejects non-UUIDs, empty lists, and oversized lists", () => {
    for (const input of [
      { question_ids: "nope" },
      { question_ids: "" },
      { question_ids: [U1, U2] },
    ]) {
      const v = new Validator(input);
      v.uuidList("question_ids", { maxItems: 1 });
      expect(() => v.finish()).toThrow();
    }
  });
});
