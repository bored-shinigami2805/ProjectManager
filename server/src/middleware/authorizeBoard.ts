import type { RequestHandler } from "express";
import { ApiError } from "../lib/ApiError";
import { asyncHandler } from "../lib/asyncHandler";
import { BoardModel, ROLE_RANK, type Role } from "../models/Board";

/**
 * The single gate in front of every board, list and card route.
 *
 * Three properties matter here.
 *
 * 1. The board is loaded with the caller's membership baked into the query
 *    (`"members.userId": callerId`), not loaded and then checked. There is no
 *    window where a handler holds a board the caller cannot see.
 *
 * 2. A caller who is not a member gets 404, not 403. A 403 on a board id you
 *    guessed is a confirmation that the board exists. A member whose role is
 *    too low gets 403, because they already know it exists.
 *
 * 3. Nothing downstream reads a board id from a request body. List and card
 *    routes are nested under /boards/:boardId and their own lookups are scoped
 *    with `{ _id, boardId: req.board._id }`, so a card id belonging to another
 *    board simply does not match. That is why sending
 *    { cardId: <victim's card> } under a board you own returns 404 rather than
 *    quietly operating on the victim's card.
 */
export function authorizeBoard(minRole: Role): RequestHandler {
  return asyncHandler(async (req, _res, next) => {
    const userId = req.user?.id;
    const boardId = req.params.boardId;

    if (!userId) throw ApiError.unauthorized();
    if (!boardId) throw ApiError.notFound("Board not found");

    const board = await BoardModel.findOne({ _id: boardId, "members.userId": userId });

    if (!board) throw ApiError.notFound("Board not found");

    const membership = board.members.find((member) => String(member.userId) === userId);

    if (!membership) throw ApiError.notFound("Board not found");

    if (ROLE_RANK[membership.role as Role] < ROLE_RANK[minRole]) {
      throw ApiError.forbidden(`This action needs the ${minRole} role`);
    }

    req.board = board;
    req.boardRole = membership.role as Role;
    next();
  });
}
