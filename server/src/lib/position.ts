import type { Model, Types, FilterQuery } from "mongoose";

/** Distance between two freshly numbered neighbours. */
export const POSITION_GAP = 1024;

/**
 * Once two neighbours are closer than this, a float midpoint stops producing a
 * value strictly between them and ordering breaks. We renumber before that.
 * Doubles have ~15-16 significant digits, so 1e-6 leaves a wide margin.
 */
export const MIN_GAP = 1e-6;

type Positioned = { _id: Types.ObjectId; position: number };

/**
 * Position for an item dropped between `prev` and `next`.
 * `undefined` means "there is no neighbour on that side".
 */
export function midpoint(prev: number | undefined, next: number | undefined): number {
  if (prev === undefined && next === undefined) return POSITION_GAP;
  if (prev === undefined) return next! - POSITION_GAP;
  if (next === undefined) return prev + POSITION_GAP;
  return (prev + next) / 2;
}

/** True when a midpoint between these neighbours would no longer be safe. */
export function gapTooSmall(prev: number | undefined, next: number | undefined): boolean {
  if (prev === undefined || next === undefined) return false;
  return next - prev < MIN_GAP;
}

/** Rewrites every sibling to an evenly spaced position. O(n) writes, rare. */
export async function rebalance<T extends Positioned>(
  model: Model<any>,
  filter: FilterQuery<any>,
): Promise<void> {
  const siblings = (await model
    .find(filter, { position: 1 })
    .sort({ position: 1, _id: 1 })
    .lean()) as unknown as T[];

  if (siblings.length === 0) return;

  await model.bulkWrite(
    siblings.map((sibling, index) => ({
      updateOne: {
        filter: { _id: sibling._id },
        update: { $set: { position: (index + 1) * POSITION_GAP } },
      },
    })),
  );
}

/**
 * Position that places an item at `index` among its siblings.
 *
 * A drag therefore rewrites exactly one document. `movingId` is excluded from
 * the neighbour calculation so that moving an item within its own list uses
 * the indices the client sees (the item removed, then reinserted).
 */
export async function positionForIndex(
  model: Model<any>,
  filter: FilterQuery<any>,
  index: number,
  movingId?: Types.ObjectId,
): Promise<number> {
  const compute = async (): Promise<{ position: number; collided: boolean }> => {
    const siblings = (await model
      .find(filter, { position: 1 })
      .sort({ position: 1, _id: 1 })
      .lean()) as unknown as Positioned[];

    const others = movingId
      ? siblings.filter((sibling) => String(sibling._id) !== String(movingId))
      : siblings;

    const clamped = Math.max(0, Math.min(index, others.length));
    const prev = others[clamped - 1]?.position;
    const next = others[clamped]?.position;

    return { position: midpoint(prev, next), collided: gapTooSmall(prev, next) };
  };

  const first = await compute();
  if (!first.collided) return first.position;

  await rebalance(model, filter);
  const second = await compute();
  return second.position;
}

/** Position that appends to the end of the sibling set. */
export async function positionForAppend(
  model: Model<any>,
  filter: FilterQuery<any>,
): Promise<number> {
  const last = (await model
    .findOne(filter, { position: 1 })
    .sort({ position: -1, _id: -1 })
    .lean()) as Positioned | null;

  return last ? last.position + POSITION_GAP : POSITION_GAP;
}
