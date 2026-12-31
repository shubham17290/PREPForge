import type { Paginated } from "@/types/api";

/**
 * Fetch every page of a list endpoint and return it as one Paginated result.
 *
 * Views that render a list as complete (analytics/dashboard subject+topic
 * lists, admin dropdowns) previously requested a single page at the backend
 * page_size maximum (100) and silently truncated anything beyond it. This
 * walks pages until the reported total is collected. It stops on a
 * short/empty page even if meta.total disagrees, and caps the walk so a
 * misbehaving endpoint cannot loop forever.
 */
const MAX_COMPLETE_LIST_PAGES = 100;

export async function fetchCompleteList<T>(
  fetchPage: (page: number, pageSize: number) => Promise<Paginated<T>>,
  pageSize: number,
): Promise<Paginated<T>> {
  const first = await fetchPage(1, pageSize);
  const total = first.meta?.total;
  if (total === undefined || first.items.length >= total || first.items.length === 0) {
    return first;
  }

  const items: T[] = [...first.items];
  for (let page = 2; page <= MAX_COMPLETE_LIST_PAGES && items.length < total; page += 1) {
    const next = await fetchPage(page, pageSize);
    if (next.items.length === 0) break;
    items.push(...next.items);
    if (next.items.length < pageSize) break;
  }

  return { items, meta: { page: 1, page_size: pageSize, total } };
}
