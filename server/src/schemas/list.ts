import { z } from "zod";
import { objectId } from "./common";

const title = z.string().trim().min(1, "Title is required").max(120);

/** The index the item should occupy after the move, not a raw position. */
const index = z.number().int().min(0).max(10_000);

export const listParams = z.object({ boardId: objectId, listId: objectId }).strict();

export const createListBody = z.object({ title }).strict();

export const updateListBody = z.object({ title }).strict();

/**
 * The client never sends a `position`. It sends where the item landed and the
 * server computes the float, so a client cannot write a position that collides
 * with, or sorts ahead of, a document it is not allowed to touch.
 */
export const moveListBody = z.object({ index }).strict();
