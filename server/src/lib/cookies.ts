import type { CookieOptions, Response } from "express";
import { env } from "../env";

export const ACCESS_COOKIE = "kanbo_at";
export const REFRESH_COOKIE = "kanbo_rt";
export const CSRF_COOKIE = "csrfToken";

/**
 * The refresh token is only ever sent to the one endpoint that consumes it.
 * Every other request carries the access token and nothing else, so an XSS
 * that could read cookies (it cannot, they are httpOnly) or a leak in a proxy
 * log still would not hand over a seven day credential.
 */
export const REFRESH_COOKIE_PATH = "/api/auth/refresh";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

/**
 * Secure is set whenever the transport is https, which is every real
 * deployment. It is dropped for local development and for the test suite, both
 * of which speak plain http and would otherwise never see the cookie come back.
 */
const secure = env.NODE_ENV === "production";

const base: CookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "strict",
  path: "/",
};

export function setAccessCookie(res: Response, token: string): void {
  res.cookie(ACCESS_COOKIE, token, { ...base, maxAge: FIFTEEN_MINUTES });
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...base,
    path: REFRESH_COOKIE_PATH,
    maxAge: SEVEN_DAYS,
  });
}

/** Readable by JavaScript on purpose: the client echoes it back in a header. */
export function setCsrfCookie(res: Response, token: string): void {
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: SEVEN_DAYS,
  });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE, { ...base });
  res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_COOKIE_PATH });
}
