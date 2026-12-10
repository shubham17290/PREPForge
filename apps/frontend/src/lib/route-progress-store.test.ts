import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  onRouteProgressStart,
  pushWithProgress,
  replaceWithProgress,
  startRouteProgress,
} from "./route-progress-store";

describe("route-progress-store", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is a no-op on the server (no window)", () => {
    const push = vi.fn();
    const router = { push, replace: vi.fn() } as unknown as AppRouterInstance;
    expect(() => startRouteProgress("/dashboard")).not.toThrow();
    pushWithProgress(router, "/dashboard");
    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  it("signals active listeners before programmatic push/replace and stops after unsubscribe", () => {
    vi.stubGlobal("window", {});
    const order: string[] = [];
    const push = vi.fn(() => order.push("push"));
    const replace = vi.fn(() => order.push("replace"));
    const router = { push, replace } as unknown as AppRouterInstance;

    const unsub = onRouteProgressStart((href) => order.push(`signal:${href}`));
    pushWithProgress(router, "/practice/abc");
    replaceWithProgress(router, "/login?next=%2Fpractice");
    expect(order).toEqual([
      "signal:/practice/abc",
      "push",
      "signal:/login?next=%2Fpractice",
      "replace",
    ]);

    unsub();
    startRouteProgress("/history");
    pushWithProgress(router, "/history");
    expect(order).toEqual([
      "signal:/practice/abc",
      "push",
      "signal:/login?next=%2Fpractice",
      "replace",
      "push",
    ]);
  });
});
