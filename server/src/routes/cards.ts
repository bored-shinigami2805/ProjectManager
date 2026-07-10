import { Router } from "express";
import { Types } from "mongoose";
import { ApiError } from "../lib/ApiError";
import { logActivity } from "../lib/activity";
import { asyncHandler } from "../lib/asyncHandler";
import { paginateById } from "../lib/pagination";
import { positionForAppend, positionForIndex } from "../lib/position";
import { authorizeBoard } from "../middleware/authorizeBoard";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { CardModel, type CardDoc } from "../models/Card";
import { ListModel } from "../models/List";
import { boardParams } from "../schemas/board";
import { cardParams, createCardBody, moveCardBody, updateCardBody } from "../schemas/card";
import { pagination } from "../schemas/common";

export const cardsRouter = Router({ mergeParams: true });

cardsRouter.use(requireAuth);

type CardLike = {
  _id: unknown;
  listId: unknown;
  title: string;
  description: string;
  dueDate?: Date | null;
  labels: string[];
  checklist: { text: string; done: boolean }[];
  position: number;
};

function view(card: CardLike) {
  return {
    id: String(card._id),
    listId: String(card.listId),
    title: card.title,
    description: card.description,
    dueDate: card.dueDate ?? null,
    labels: card.labels,
    checklist: card.checklist.map((item) => ({ text: item.text, done: item.done })),
    position: card.position,
  };
}

/** Scoped to the authorized board. A card id from another board is a 404. */
async function loadCard(req: import("express").Request): Promise<CardDoc> {
  const card = await CardModel.findOne({ _id: req.params.cardId, boardId: req.board!._id });
  if (!card) throw ApiError.notFound("Card not found");
  return card;
}

/** Same rule for the destination list of a create or a move. */
async function requireListOnBoard(listId: string, boardId: unknown): Promise<void> {
  const exists = await ListModel.exists({ _id: listId, boardId });
  if (!exists) throw ApiError.notFound("List not found");
}

cardsRouter.get(
  "/",
  validate({ params: boardParams, query: pagination }),
  authorizeBoard("viewer"),
  asyncHandler(async (req, res) => {
    const page = await paginateById<any>(
      CardModel,
      { boardId: req.board!._id },
      req.query as never,
      "asc",
    );
    res.json({ cards: page.items.map(view), nextCursor: page.nextCursor });
  }),
);

cardsRouter.post(
  "/",
  validate({ params: boardParams, body: createCardBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { listId, title } = req.body as { listId: string; title: string };
    const boardId = req.board!._id;

    await requireListOnBoard(listId, boardId);

    const card = await CardModel.create({
      boardId,
      listId,
      title,
      position: await positionForAppend(CardModel, { listId, boardId }),
    });

    await logActivity({
      boardId,
      actorId: req.user!.id,
      verb: "created",
      targetType: "card",
      targetId: card._id,
      meta: { title: card.title },
    });

    res.status(201).json({ card: view(card) });
  }),
);

cardsRouter.patch(
  "/:cardId",
  validate({ params: cardParams, body: updateCardBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      title?: string;
      description?: string;
      dueDate?: string | null;
      labels?: string[];
      checklist?: { text: string; done: boolean }[];
    };

    const card = await loadCard(req);

    // Field by field. Object.assign(card, req.body) would let a body that
    // slipped past validation write boardId, listId or position.
    if (body.title !== undefined) card.title = body.title;
    if (body.description !== undefined) card.description = body.description;
    if (body.dueDate !== undefined) card.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.labels !== undefined) card.labels = body.labels;
    if (body.checklist !== undefined) card.set("checklist", body.checklist);

    await card.save();

    await logActivity({
      boardId: req.board!._id,
      actorId: req.user!.id,
      verb: "updated",
      targetType: "card",
      targetId: card._id,
      meta: { title: card.title },
    });

    res.json({ card: view(card) });
  }),
);

cardsRouter.patch(
  "/:cardId/move",
  validate({ params: cardParams, body: moveCardBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { listId, index } = req.body as { listId: string; index: number };
    const boardId = req.board!._id;

    const card = await loadCard(req);
    await requireListOnBoard(listId, boardId);

    const movingWithinList = String(card.listId) === listId;
    card.position = await positionForIndex(
      CardModel,
      { listId, boardId },
      index,
      movingWithinList ? card._id : undefined,
    );
    card.listId = new Types.ObjectId(listId);
    await card.save();

    await logActivity({
      boardId,
      actorId: req.user!.id,
      verb: "moved",
      targetType: "card",
      targetId: card._id,
      meta: { title: card.title },
    });

    res.json({ card: view(card) });
  }),
);

cardsRouter.delete(
  "/:cardId",
  validate({ params: cardParams }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const card = await loadCard(req);

    await CardModel.deleteOne({ _id: card._id, boardId: req.board!._id });

    await logActivity({
      boardId: req.board!._id,
      actorId: req.user!.id,
      verb: "deleted",
      targetType: "card",
      targetId: card._id,
      meta: { title: card.title },
    });

    res.status(204).end();
  }),
);
