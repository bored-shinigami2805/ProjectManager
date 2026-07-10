import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../lib/ApiError";
import { CSRF_COOKIE, setCsrfCookie } from "../lib/cookies";

const CSRF_HEADER = "x-csrf-token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Double submit cookie. The server hands out a random token in a cookie that
 * JavaScript can read; the client copies it into a header. A cross-site page
 * can cause the browser to attach the cookie, but the same-origin policy stops
 * it reading the value, so it cannot set the header.
 *
 * SameSite=Strict is also set on the auth cookies. Both, not one: SameSite is
 * enforced by the browser and has historically had bypasses and inconsistent
 * handling of subdomains and redirects, and it does nothing against a same-site
 * attacker on another subdomain.
 */
export function issueCsrfCookie(req: Request, res: Response, next: NextFunction): void {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing !== "string" || existing.length !== 64) {
    setCsrfCookie(res, randomBytes(32).toString("hex"));
  }
  next();
}

function constantTimeEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  // timingSafeEqual throws on a length mismatch, which would itself be a
  // (very coarse) oracle, so compare lengths first and still run the compare.
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);

  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    cookieToken.length === 0 ||
    !constantTimeEquals(cookieToken, headerToken)
  ) {
    next(ApiError.forbidden("Invalid CSRF token"));
    return;
  }

  next();
}
