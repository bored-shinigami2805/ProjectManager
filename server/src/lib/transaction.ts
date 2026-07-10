import mongoose, { type ClientSession } from "mongoose";

/**
 * Cascading deletes span four collections. Without a transaction a failure
 * halfway through leaves cards pointing at a board that no longer exists, and
 * those cards are then unreachable by any authorization check, which is a
 * quiet way to lose data.
 *
 * Transactions need a replica set. Atlas is one; a local standalone mongod is
 * not, so local development should run a single node replica set (see README).
 */
export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(fn);
  } finally {
    await session.endSession();
  }
}
