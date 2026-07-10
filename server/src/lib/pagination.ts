import type { FilterQuery, Model } from "mongoose";
import type { Pagination } from "../schemas/common";

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Keyset pagination on _id. ObjectIds are monotonic enough to order by, and a
 * keyset cursor does not drift when documents are inserted mid-scan the way
 * skip/limit does. Every list endpoint goes through here; there is no
 * unbounded find() in this codebase.
 */
export async function paginateById<T extends { _id: unknown }>(
  model: Model<any>,
  filter: FilterQuery<any>,
  { limit, cursor }: Pagination,
  direction: "asc" | "desc" = "asc",
): Promise<Page<T>> {
  const ascending = direction === "asc";
  const cursorFilter = cursor ? { _id: ascending ? { $gt: cursor } : { $lt: cursor } } : {};

  const docs = (await model
    .find({ ...filter, ...cursorFilter })
    .sort({ _id: ascending ? 1 : -1 })
    // One extra row tells us whether another page exists without a count().
    .limit(limit + 1)
    .lean()) as unknown as T[];

  const hasMore = docs.length > limit;
  const items = hasMore ? docs.slice(0, limit) : docs;
  const last = items[items.length - 1];

  return { items, nextCursor: hasMore && last ? String(last._id) : null };
}
