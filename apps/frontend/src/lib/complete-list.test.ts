import { describe, expect, it, vi } from "vitest";
import { fetchCompleteList } from "./complete-list";
import type { Paginated } from "@/types/api";

function pageOf<T>(items: T[], page: number, pageSize: number, total: number): Paginated<T> {
  return { items, meta: { page, page_size: pageSize, total } };
}

describe("fetchCompleteList", () => {
  it("returns a single page untouched when it already holds every row", async () => {
    const fetchPage = vi.fn(async (page: number, pageSize: number) =>
      pageOf([1, 2, 3], page, pageSize, 3),
    );
    const result = await fetchCompleteList(fetchPage, 100);
    expect(result.items).toEqual([1, 2, 3]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(1, 100);
  });

  it("walks every page until the reported total is collected (>100 rows)", async () => {
    const total = 250;
    const fetchPage = vi.fn(async (page: number, pageSize: number) => {
      const start = (page - 1) * pageSize;
      const items = Array.from(
        { length: Math.max(0, Math.min(pageSize, total - start)) },
        (_, i) => start + i + 1,
      );
      return pageOf(items, page, pageSize, total);
    });
    const result = await fetchCompleteList(fetchPage, 100);
    expect(result.items).toHaveLength(250);
    expect(result.items[0]).toBe(1);
    expect(result.items[249]).toBe(250);
    expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([1, 2, 3]);
    expect(result.meta).toEqual({ page: 1, page_size: 100, total: 250 });
  });

  it("stops on a short/empty page even if meta.total disagrees (no infinite loop)", async () => {
    const fetchPage = vi.fn(async (page: number, pageSize: number) =>
      page === 1 ? pageOf([1, 2], page, pageSize, 999) : pageOf([], page, pageSize, 999),
    );
    const result = await fetchCompleteList(fetchPage, 2);
    expect(result.items).toEqual([1, 2]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("falls back to the first page when meta is absent", async () => {
    const fetchPage = vi.fn(async (): Promise<Paginated<number>> => ({ items: [7, 8] }));
    const result = await fetchCompleteList(fetchPage, 100);
    expect(result.items).toEqual([7, 8]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
