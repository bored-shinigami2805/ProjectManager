import { Router } from "express";
import { Types } from "mongoose";
import { ApiError } from "../lib/ApiError";
import { asyncHandler } from "../lib/asyncHandler";
import { clearAuthCookies } from "../lib/cookies";
import { hashPassword, verifyPassword } from "../lib/password";
import { withTransaction } from "../lib/transaction";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { ActivityModel } from "../models/Activity";
import { BoardModel } from "../models/Board";
import { CardModel } from "../models/Card";
import { ListModel } from "../models/List";
import { UserModel } from "../models/User";
import { changePasswordBody, deleteAccountBody } from "../schemas/auth";
import { issueSession } from "./auth";

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.patch(
  "/me/password",
  validate({ body: changePasswordBody }),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as {
      currentPassword: string;
      newPassword: string;
    };

    const user = await UserModel.findById(req.user!.id);
    if (!user) throw ApiError.unauthorized();

    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw ApiError.badRequest("Current password is incorrect");
    }

    user.passwordHash = await hashPassword(newPassword);
    // Bumping the version kills every access and refresh token in existence,
    // including any an attacker took while they had the old password.
    user.tokenVersion += 1;
    await user.save();

    // The caller keeps their session; everyone else holding a token loses theirs.
    await issueSession(res, user);

    res.status(204).end();
  }),
);

usersRouter.delete(
  "/me",
  validate({ body: deleteAccountBody }),
  asyncHandler(async (req, res) => {
    const { password } = req.body as { password: string };

    const user = await UserModel.findById(req.user!.id);
    if (!user) throw ApiError.unauthorized();

    if (!(await verifyPassword(password, user.passwordHash))) {
      throw ApiError.badRequest("Password is incorrect");
    }

    const userId = new Types.ObjectId(req.user!.id);

    await withTransaction(async (session) => {
      const owned = await BoardModel.find({ ownerId: userId }, { _id: 1 })
        .session(session)
        .lean();
      const boardIds = owned.map((board) => board._id);

      if (boardIds.length > 0) {
        await CardModel.deleteMany({ boardId: { $in: boardIds } }, { session });
        await ListModel.deleteMany({ boardId: { $in: boardIds } }, { session });
        await ActivityModel.deleteMany({ boardId: { $in: boardIds } }, { session });
        await BoardModel.deleteMany({ _id: { $in: boardIds } }, { session });
      }

      // Boards owned by other people keep existing; this user stops being a member.
      await BoardModel.updateMany(
        { "members.userId": userId },
        { $pull: { members: { userId } } },
        { session },
      );

      await UserModel.deleteOne({ _id: userId }, { session });
    });

    clearAuthCookies(res);
    res.status(204).end();
  }),
);
