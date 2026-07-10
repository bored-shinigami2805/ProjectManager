import { z } from "zod";
import { objectId } from "./common";

const title = z.string().trim().min(1, "Title is required").max(200);
const index = z.number().int().min(0).max(10_000);

const label = z.string().trim().min(1).max(24);
const checklistItem = z
  .object({ text: z.string().trim().min(1).max(200), done: z.boolean() })
  .strict();

export const cardParams = z.object({ boardId: objectId, cardId: objectId }).strict();

export const createCardBody = z.object({ listId: objectId, title }).strict();

/**
 * A partial update, but an explicit one: `listId` and `position` are not here.
 * Moving a card is its own route, so a PATCH cannot smuggle a card into a list
 * on a board the caller cannot reach.
 */
export const updateCardBody = z
  .object({
    title: title.optional(),
    description: z.string().max(5000).optional(),
    dueDate: z.string().datetime().nullable().optional(),
    labels: z.array(label).max(8).optional(),
    checklist: z.array(checklistItem).max(50).optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update" });

export const moveCardBody = z.object({ listId: objectId, index }).strict();
