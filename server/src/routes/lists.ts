import { Router } from "express";
import { ApiError } from "../lib/ApiError";
import { logActivity } from "../lib/activity";
import { asyncHandler } from "../lib/asyncHandler";
import { paginateById } from "../lib/pagination";
import { positionForAppend, positionForIndex } from "../lib/position";
import { withTransaction } from "../lib/transaction";
import { authorizeBoard } from "../middleware/authorizeBoard";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { CardModel } from "../models/Card";
import { ListModel, type ListDoc } from "../models/List";
import { boardParams } from "../schemas/board";
import { pagination } from "../schemas/common";
import { createListBody, listParams, moveListBody, updateListBody } from "../schemas/list";

export const listsRouter = Router({ mergeParams: true });

listsRouter.use(requireAuth);

function view(list: { _id: unknown; title: string; position: number }) {
  return { id: String(list._id), title: list.title, position: list.position };
}

/**
 * Every lookup is `{ _id, boardId: req.board._id }`. The board id comes from
 * the authorized board on the request, never from the body, so a list id from
 * another board matches nothing and the caller gets 404.
 */
async function loadList(req: import("express").Request): Promise<ListDoc> {
  const list = await ListModel.findOne({ _id: req.params.listId, boardId: req.board!._id });
  if (!list) throw ApiError.notFound("List not found");
  return list;
}

listsRouter.get(
  "/",
  validate({ params: boardParams, query: pagination }),
  authorizeBoard("viewer"),
  asyncHandler(async (req, res) => {
    const page = await paginateById<any>(
      ListModel,
      { boardId: req.board!._id },
      req.query as never,
      "asc",
    );
    res.json({ lists: page.items.map(view), nextCursor: page.nextCursor });
  }),
);

listsRouter.post(
  "/",
  validate({ params: boardParams, body: createListBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { title } = req.body as { title: string };
    const boardId = req.board!._id;

    const list = await ListModel.create({
      boardId,
      title,
      position: await positionForAppend(ListModel, { boardId }),
    });

    await logActivity({
      boardId,
      actorId: req.user!.id,
      verb: "created",
      targetType: "list",
      targetId: list._id,
      meta: { title: list.title },
    });

    res.status(201).json({ list: view(list) });
  }),
);

listsRouter.patch(
  "/:listId",
  validate({ params: listParams, body: updateListBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { title } = req.body as { title: string };
    const list = await loadList(req);

    list.title = title;
    await list.save();

    await logActivity({
      boardId: req.board!._id,
      actorId: req.user!.id,
      verb: "updated",
      targetType: "list",
      targetId: list._id,
      meta: { title },
    });

    res.json({ list: view(list) });
  }),
);

listsRouter.patch(
  "/:listId/move",
  validate({ params: listParams, body: moveListBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { index } = req.body as { index: number };
    const list = await loadList(req);
    const boardId = req.board!._id;

    list.position = await positionForIndex(ListModel, { boardId }, index, list._id);
    await list.save();

    await logActivity({
      boardId,
      actorId: req.user!.id,
      verb: "moved",
      targetType: "list",
      targetId: list._id,
      meta: { title: list.title },
    });

    res.json({ list: view(list) });
  }),
);

listsRouter.delete(
  "/:listId",
  validate({ params: listParams }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const list = await loadList(req);
    const boardId = req.board!._id;

    await withTransaction(async (session) => {
      await CardModel.deleteMany({ listId: list._id, boardId }, { session });
      await ListModel.deleteOne({ _id: list._id, boardId }, { session });
    });

    await logActivity({
      boardId,
      actorId: req.user!.id,
      verb: "deleted",
      targetType: "list",
      targetId: list._id,
      meta: { title: list.title },
    });

    res.status(204).end();
  }),
);
