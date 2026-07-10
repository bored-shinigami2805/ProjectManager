import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../lib/ApiError";
import { ACCESS_COOKIE } from "../lib/cookies";
import { verifyAccessToken } from "../lib/tokens";
import { UserModel } from "../models/User";

/**
 * Verifies the access token *and* re-reads tokenVersion from the database on
 * every request. A JWT is a bearer credential with a 15 minute life; without
 * this check, logging out or changing a password would leave a stolen token
 * working for up to 15 more minutes.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.[ACCESS_COOKIE];

  if (typeof token !== "string" || token.length === 0) {
    next(ApiError.unauthorized());
    return;
  }

  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    next(ApiError.unauthorized());
    return;
  }

  const user = await UserModel.findById(claims.sub).select({ tokenVersion: 1 }).lean();

  if (!user || user.tokenVersion !== claims.tokenVersion) {
    next(ApiError.unauthorized());
    return;
  }

  req.user = { id: String(user._id), tokenVersion: user.tokenVersion };
  next();
}
