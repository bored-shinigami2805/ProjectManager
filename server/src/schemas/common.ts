import { Types } from "mongoose";
import { z } from "zod";

/**
 * `z.string()` first, then the shape check. Order matters: an attacker sending
 * { "id": { "$ne": null } } fails at z.string() before Mongoose ever sees an
 * object, which is the cheap half of the NoSQL injection defense.
 */
export const objectId = z
  .string()
  .refine((value) => Types.ObjectId.isValid(value) && String(new Types.ObjectId(value)) === value, {
    message: "Must be a valid id",
  });

export const email = z.string().trim().toLowerCase().email().max(254);

export const MAX_PAGE_SIZE = 100;

/** Every list endpoint takes these. There is no unbounded find() in this app. */
export const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  cursor: objectId.optional(),
});

export type Pagination = z.infer<typeof pagination>;
