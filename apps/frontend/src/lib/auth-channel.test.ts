import { afterEach, describe, expect, it, vi } from "vitest";
import { publishAuthEvent, subscribeAuthEvents, type AuthChannelEvent } from "./auth-channel";

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  onmessage: ((ev: MessageEvent<unknown>) => void) | null = null;
  closed = false;
  constructor(readonly name: string) {
    FakeBroadcastChannel.instances.push(this);
  }
  postMessage(data: unknown) {
    for (const peer of FakeBroadcastChannel.instances) {
      if (peer !== this && !peer.closed && peer.name === this.name) {
        peer.onmessage?.({ data } as MessageEvent<unknown>);
      }
    }
  }
  close() {
    this.closed = true;
  }
}

type StorageListener = (event: StorageEvent) => void;

function stubBrowser({ withBroadcast = true }: { withBroadcast?: boolean } = {}) {
  const store = new Map<string, string>();
  const storageListeners = new Set<StorageListener>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const oldValue = store.get(k) ?? null;
      store.set(k, v);
      // Simulate sibling-document delivery (never fires in the publisher itself).
      for (const listener of storageListeners) {
        listener({ key: k, oldValue, newValue: v } as StorageEvent);
      }
    },
  };
  const win = {
    localStorage,
    addEventListener: (type: string, fn: StorageListener) => {
      if (type === "storage") storageListeners.add(fn);
    },
    removeEventListener: (type: string, fn: StorageListener) => {
      if (type === "storage") storageListeners.delete(fn);
    },
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("BroadcastChannel", withBroadcast ? FakeBroadcastChannel : undefined);
  return { store, storageListeners };
}

describe("auth-channel", () => {
  afterEach(() => {
    FakeBroadcastChannel.instances = [];
    vi.unstubAllGlobals();
  });

  it("deduplicates the same envelope delivered over BOTH BroadcastChannel and storage", () => {
    stubBrowser({ withBroadcast: true });
    const received: AuthChannelEvent[] = [];
    const unsub = subscribeAuthEvents((event) => received.push(event));

    publishAuthEvent("signed-out");
    publishAuthEvent("signed-in");
    expect(received).toEqual(["signed-out", "signed-in"]);

    publishAuthEvent("profile-updated");
    expect(received).toEqual(["signed-out", "signed-in", "profile-updated"]);

    unsub();
    publishAuthEvent("signed-out");
    expect(received).toEqual(["signed-out", "signed-in", "profile-updated"]);
  });

  it("falls back to the storage event when BroadcastChannel is unavailable", () => {
    const { storageListeners } = stubBrowser({ withBroadcast: false });
    const received: AuthChannelEvent[] = [];
    const unsub = subscribeAuthEvents((event) => received.push(event));
    expect(storageListeners.size).toBe(1);

    publishAuthEvent("signed-out");
    expect(received).toEqual(["signed-out"]);

    unsub();
    expect(storageListeners.size).toBe(0);
  });

  it("ignores malformed storage JSON, unrelated keys, and PII payloads", () => {
    const { storageListeners } = stubBrowser({ withBroadcast: false });
    const received: AuthChannelEvent[] = [];
    subscribeAuthEvents((event) => received.push(event));
    const fire = (key: string, newValue: string) => {
      for (const listener of storageListeners) listener({ key, newValue } as StorageEvent);
    };

    fire("prepforge-auth-sync", "{not-json");
    fire("theme-preference", JSON.stringify({ v: 1, id: "x", event: "signed-out" }));
    fire(
      "prepforge-auth-sync",
      JSON.stringify({ v: 1, id: "x", event: "signed-out", user: "pii", bad: true }),
    );
    fire("prepforge-auth-sync", JSON.stringify({ event: "signed-out" }));
    fire("prepforge-auth-sync", JSON.stringify({ v: 1, id: "valid-1", event: "unknown" }));
    expect(received).toEqual([]);

    fire("prepforge-auth-sync", JSON.stringify({ v: 1, id: "valid-2", event: "signed-out" }));
    fire("prepforge-auth-sync", JSON.stringify({ v: 1, id: "valid-3", event: "profile-updated" }));
    expect(received).toEqual(["signed-out", "profile-updated"]);
  });

  it("still accepts bare intent strings on BroadcastChannel and ignores unknown payloads", () => {
    stubBrowser({ withBroadcast: true });
    const received: AuthChannelEvent[] = [];
    const unsub = subscribeAuthEvents((event) => received.push(event));
    const subscriber = FakeBroadcastChannel.instances[0]!;

    subscriber.onmessage?.({ data: { user: "pii-must-be-ignored" } } as MessageEvent<unknown>);
    subscriber.onmessage?.({ data: "unknown-event" } as MessageEvent<unknown>);
    subscriber.onmessage?.({ data: "signed-out" } as MessageEvent<unknown>);

    expect(received).toEqual(["signed-out"]);
    unsub();
    expect(subscriber.closed).toBe(true);
  });

  it("is a safe no-op on the server or when both transports are blocked", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() => publishAuthEvent("signed-out")).not.toThrow();
    const unsub = subscribeAuthEvents(() => {});
    expect(() => unsub()).not.toThrow();

    vi.unstubAllGlobals();
    expect(() => publishAuthEvent("signed-in")).not.toThrow();
  });
});
