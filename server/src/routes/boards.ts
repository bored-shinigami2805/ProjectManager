import { Router } from "express";
import { Types } from "mongoose";
import { ApiError } from "../lib/ApiError";
import { logActivity } from "../lib/activity";
import { asyncHandler } from "../lib/asyncHandler";
import { paginateById } from "../lib/pagination";
import { withTransaction } from "../lib/transaction";
import { authorizeBoard } from "../middleware/authorizeBoard";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { ActivityModel } from "../models/Activity";
import { BoardModel, type Role } from "../models/Board";
import { CardModel } from "../models/Card";
import { ListModel } from "../models/List";
import { UserModel } from "../models/User";
import {
  addMemberBody,
  boardParams,
  createBoardBody,
  memberParams,
  updateBoardBody,
  updateMemberBody,
} from "../schemas/board";
import { pagination } from "../schemas/common";

export const boardsRouter = Router();

boardsRouter.use(requireAuth);

interface BoardSummary {
  id: string;
  title: string;
  ownerId: string;
  role: Role;
  memberCount: number;
  createdAt: Date;
}

type BoardLike = {
  _id: unknown;
  title: string;
  ownerId: unknown;
  members: { userId: unknown; role: string }[];
  createdAt: Date;
};

function summarise(board: BoardLike, userId: string): BoardSummary {
  const membership = board.members.find((member) => String(member.userId) === userId);
  return {
    id: String(board._id),
    title: board.title,
    ownerId: String(board.ownerId),
    role: (membership?.role ?? "viewer") as Role,
    memberCount: board.members.length,
    createdAt: board.createdAt,
  };
}

/** Boards the caller is a member of. Never "all boards, then filter". */
boardsRouter.get(
  "/",
  validate({ query: pagination }),
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;

    const page = await paginateById<BoardLike & { _id: Types.ObjectId }>(
      BoardModel,
      { "members.userId": userId },
      req.query as never,
      "desc",
    );

    res.json({
      boards: page.items.map((board) => summarise(board, userId)),
      nextCursor: page.nextCursor,
    });
  }),
);

boardsRouter.post(
  "/",
  validate({ body: createBoardBody }),
  asyncHandler(async (req, res) => {
    const { title } = req.body as { title: string };
    const userId = req.user!.id;

    const board = await BoardModel.create({
      title,
      ownerId: userId,
      // The owner is a member too, so authorization has exactly one code path.
      members: [{ userId, role: "owner" }],
    });

    await logActivity({
      boardId: board._id,
      actorId: userId,
      verb: "created",
      targetType: "board",
      targetId: board._id,
      meta: { title: board.title },
    });

    res.status(201).json({ board: summarise(board, userId) });
  }),
);

boardsRouter.get(
  "/:boardId",
  validate({ params: boardParams }),
  authorizeBoard("viewer"),
  asyncHandler(async (req, res) => {
    const board = req.board!;

    const users = await UserModel.find({
      _id: { $in: board.members.map((member) => member.userId) },
    })
      .select({ name: 1, email: 1 })
      .lean();

    const byId = new Map(users.map((user) => [String(user._id), user]));

    res.json({
      board: {
        id: String(board._id),
        title: board.title,
        ownerId: String(board.ownerId),
        createdAt: board.createdAt,
        role: req.boardRole,
        members: board.members.map((member) => {
          const user = byId.get(String(member.userId));
          return {
            userId: String(member.userId),
            role: member.role,
            name: user?.name ?? "Removed user",
            email: user?.email ?? "",
          };
        }),
      },
    });
  }),
);

boardsRouter.patch(
  "/:boardId",
  validate({ params: boardParams, body: updateBoardBody }),
  authorizeBoard("editor"),
  asyncHandler(async (req, res) => {
    const { title } = req.body as { title: string };
    const board = req.board!;

    board.title = title;
    await board.save();

    await logActivity({
      boardId: board._id,
      actorId: req.user!.id,
      verb: "updated",
      targetType: "board",
      targetId: board._id,
      meta: { title },
    });

    res.json({ board: summarise(board, req.user!.id) });
  }),
);

boardsRouter.delete(
  "/:boardId",
  validate({ params: boardParams }),
  authorizeBoard("owner"),
  asyncHandler(async (req, res) => {
    const boardId = req.board!._id;

    await withTransaction(async (session) => {
      await CardModel.deleteMany({ boardId }, { session });
      await ListModel.deleteMany({ boardId }, { session });
      await ActivityModel.deleteMany({ boardId }, { session });
      await BoardModel.deleteOne({ _id: boardId }, { session });
    });

    res.status(204).end();
  }),
);

boardsRouter.post(
  "/:boardId/members",
  validate({ params: boardParams, body: addMemberBody }),
  authorizeBoard("owner"),
  asyncHandler(async (req, res) => {
    const { email, role } = req.body as { email: string; role: "editor" | "viewer" };
    const board = req.board!;

    const invitee = await UserModel.findOne({ email }).select({ _id: 1, name: 1 }).lean();

    // Not "no such user": that would turn the invite box into an account
    // directory for anyone who can create a board.
    if (!invitee) throw ApiError.badRequest("Could not add that member");
    if (String(invitee._id) === String(board.ownerId)) {
      throw ApiError.badRequest("Could not add that member");
    }

    // The $ne filter is the actual duplicate guard: it makes the read and the
    // write one atomic operation, so two concurrent invites cannot both pass.
    const result = await BoardModel.updateOne(
      { _id: board._id, "members.userId": { $ne: invitee._id } },
      { $push: { members: { userId: invitee._id, role } } },
    );

    if (result.modifiedCount === 0) throw ApiError.conflict("That person is already a member");

    await logActivity({
      boardId: board._id,
      actorId: req.user!.id,
      verb: "joined",
      targetType: "member",
      targetId: invitee._id,
      meta: { name: invitee.name, role },
    });

    res.status(201).json({ member: { userId: String(invitee._id), role, name: invitee.name } });
  }),
);

boardsRouter.patch(
  "/:boardId/members/:userId",
  validate({ params: memberParams, body: updateMemberBody }),
  authorizeBoard("owner"),
  asyncHandler(async (req, res) => {
    const { role } = req.body as { role: "editor" | "viewer" };
    const board = req.board!;
    const targetId = req.params.userId!;

    if (targetId === String(board.ownerId)) {
      throw ApiError.badRequest("The owner's role cannot be changed");
    }

    const result = await BoardModel.updateOne(
      { _id: board._id, "members.userId": targetId },
      { $set: { "members.$.role": role } },
    );

    if (result.matchedCount === 0) throw ApiError.notFound("Member not found");

    res.json({ member: { userId: targetId, role } });
  }),
);

boardsRouter.delete(
  "/:boardId/members/:userId",
  validate({ params: memberParams }),
  authorizeBoard("owner"),
  asyncHandler(async (req, res) => {
    const board = req.board!;
    const targetId = req.params.userId!;

    if (targetId === String(board.ownerId)) {
      throw ApiError.badRequest("The owner cannot be removed");
    }

    const result = await BoardModel.updateOne(
      { _id: board._id },
      { $pull: { members: { userId: new Types.ObjectId(targetId) } } },
    );

    if (result.modifiedCount === 0) throw ApiError.notFound("Member not found");

    await logActivity({
      boardId: board._id,
      actorId: req.user!.id,
      verb: "left",
      targetType: "member",
      targetId: new Types.ObjectId(targetId),
    });

    res.status(204).end();
  }),
);

boardsRouter.get(
  "/:boardId/activity",
  validate({ params: boardParams, query: pagination }),
  authorizeBoard("viewer"),
  asyncHandler(async (req, res) => {
    const page = await paginateById<any>(
      ActivityModel,
      { boardId: req.board!._id },
      req.query as never,
      "desc",
    );

    const actorIds = [...new Set(page.items.map((item) => String(item.actorId)))];
    const actors = await UserModel.find({ _id: { $in: actorIds } })
      .select({ name: 1 })
      .lean();
    const nameById = new Map(actors.map((actor) => [String(actor._id), actor.name]));

    res.json({
      activity: page.items.map((item) => ({
        id: String(item._id),
        actor: nameById.get(String(item.actorId)) ?? "Removed user",
        verb: item.verb,
        targetType: item.targetType,
        meta: item.meta ?? {},
        createdAt: item.createdAt,
      })),
      nextCursor: page.nextCursor,
    });
  }),
);
