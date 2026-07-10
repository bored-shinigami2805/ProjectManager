import { z } from "zod";
import { email, objectId } from "./common";

const title = z.string().trim().min(1, "Title is required").max(120);

export const boardParams = z.object({ boardId: objectId }).strict();

export const memberParams = z.object({ boardId: objectId, userId: objectId }).strict();

export const createBoardBody = z.object({ title }).strict();

export const updateBoardBody = z.object({ title }).strict();

/**
 * "owner" is deliberately absent. Ownership transfer is not a feature, and an
 * enum that omits it cannot be talked into granting it.
 */
const assignableRole = z.enum(["editor", "viewer"]);

export const addMemberBody = z.object({ email, role: assignableRole }).strict();

export const updateMemberBody = z.object({ role: assignableRole }).strict();
