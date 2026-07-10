import { Router } from "express";
import { ApiError } from "../lib/ApiError";
import { asyncHandler } from "../lib/asyncHandler";
import {
  REFRESH_COOKIE,
  clearAuthCookies,
  setAccessCookie,
  setRefreshCookie,
} from "../lib/cookies";
import { decoyHashPassword, decoyVerify, hashPassword, verifyPassword } from "../lib/password";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../lib/tokens";
import { authLimiter } from "../middleware/rateLimit";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { UserModel, type UserDoc } from "../models/User";
import { loginBody, registerBody } from "../schemas/auth";

export const authRouter = Router();

/**
 * One message for "no such account" and one for "wrong password". Anything
 * else turns the login form into an account directory.
 */
const GENERIC_CREDENTIALS_ERROR = "Invalid email or password";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}

export function toPublicUser(user: UserDoc): PublicUser {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

/** Mints an access token and a fresh refresh token, retiring the previous one. */
export async function issueSession(res: import("express").Response, user: UserDoc): Promise<void> {
  const refresh = signRefreshToken(String(user._id), user.tokenVersion);
  user.refreshTokenId = refresh.jti;
  await user.save();

  setAccessCookie(res, signAccessToken(String(user._id), user.tokenVersion));
  setRefreshCookie(res, refresh.token);
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;
}

authRouter.post(
  "/register",
  authLimiter,
  validate({ body: registerBody }),
  asyncHandler(async (req, res) => {
    // Destructured, never spread. `UserModel.create(req.body)` would let a
    // request set tokenVersion or passwordHash directly.
    const { email, name, password } = req.body as {
      email: string;
      name: string;
      password: string;
    };

    const existing = await UserModel.findOne({ email }).select({ _id: 1 }).lean();

    if (existing) {
      // Same work, same wall-clock cost, same message as a successful branch.
      await decoyHashPassword(password);
      throw ApiError.badRequest(GENERIC_CREDENTIALS_ERROR);
    }

    const passwordHash = await hashPassword(password);

    let user: UserDoc;
    try {
      user = await UserModel.create({ email, name, passwordHash });
    } catch (error) {
      // Lost the race against a concurrent registration of the same address.
      if (isDuplicateKeyError(error)) throw ApiError.badRequest(GENERIC_CREDENTIALS_ERROR);
      throw error;
    }

    await issueSession(res, user);
    res.status(201).json({ user: toPublicUser(user) });
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  validate({ body: loginBody }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as { email: string; password: string };

    const user = await UserModel.findOne({ email });

    if (!user) {
      await decoyVerify(password);
      throw ApiError.unauthorized(GENERIC_CREDENTIALS_ERROR);
    }

    if (!(await verifyPassword(password, user.passwordHash))) {
      throw ApiError.unauthorized(GENERIC_CREDENTIALS_ERROR);
    }

    await issueSession(res, user);
    res.json({ user: toPublicUser(user) });
  }),
);

/**
 * Rotation. The presented refresh token must be the one we last handed out.
 * If it is not, but it still verifies, the token was replayed: the copy we
 * issued has already been exchanged. That means it leaked, so every session
 * for the user dies, not just this one.
 */
authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];

    if (typeof token !== "string" || token.length === 0) {
      clearAuthCookies(res);
      throw ApiError.unauthorized("Session expired");
    }

    let claims;
    try {
      claims = verifyRefreshToken(token);
    } catch {
      clearAuthCookies(res);
      throw ApiError.unauthorized("Session expired");
    }

    const next = signRefreshToken(claims.sub, claims.tokenVersion);

    const user = await UserModel.findOneAndUpdate(
      { _id: claims.sub, tokenVersion: claims.tokenVersion, refreshTokenId: claims.jti },
      { $set: { refreshTokenId: next.jti } },
      { new: true },
    );

    if (!user) {
      // Either the version moved (logout, password change) or this jti is spent.
      await UserModel.updateOne(
        { _id: claims.sub },
        { $inc: { tokenVersion: 1 }, $set: { refreshTokenId: null } },
      );
      clearAuthCookies(res);
      throw ApiError.unauthorized("Session expired");
    }

    setAccessCookie(res, signAccessToken(String(user._id), user.tokenVersion));
    setRefreshCookie(res, next.token);
    res.json({ user: toPublicUser(user) });
  }),
);

authRouter.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    await UserModel.updateOne(
      { _id: req.user!.id },
      { $inc: { tokenVersion: 1 }, $set: { refreshTokenId: null } },
    );
    clearAuthCookies(res);
    res.status(204).end();
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.user!.id);
    if (!user) throw ApiError.unauthorized();
    res.json({ user: toPublicUser(user) });
  }),
);

/** Boot endpoint for the client: the response carries the csrfToken cookie. */
authRouter.get("/csrf", (_req, res) => {
  res.status(204).end();
});
