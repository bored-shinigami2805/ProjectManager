import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../env";

const ISSUER = "kanbo";
export const ACCESS_TTL = "15m";
export const REFRESH_TTL = "7d";

export interface AccessClaims {
  sub: string;
  tokenVersion: number;
}

export interface RefreshClaims extends AccessClaims {
  /** Identifies this individual refresh token so rotation can retire it. */
  jti: string;
}

export function signAccessToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ tokenVersion }, env.JWT_SECRET, {
    subject: userId,
    issuer: ISSUER,
    expiresIn: ACCESS_TTL,
  });
}

export function signRefreshToken(userId: string, tokenVersion: number): {
  token: string;
  jti: string;
} {
  const jti = randomUUID();
  const token = jwt.sign({ tokenVersion }, env.REFRESH_SECRET, {
    subject: userId,
    issuer: ISSUER,
    jwtid: jti,
    expiresIn: REFRESH_TTL,
  });
  return { token, jti };
}

function asClaims(payload: string | jwt.JwtPayload): AccessClaims {
  if (typeof payload === "string" || !payload.sub || typeof payload.tokenVersion !== "number") {
    throw new Error("Malformed token payload");
  }
  return { sub: payload.sub, tokenVersion: payload.tokenVersion };
}

export function verifyAccessToken(token: string): AccessClaims {
  return asClaims(jwt.verify(token, env.JWT_SECRET, { issuer: ISSUER }));
}

export function verifyRefreshToken(token: string): RefreshClaims {
  const payload = jwt.verify(token, env.REFRESH_SECRET, { issuer: ISSUER });
  const claims = asClaims(payload);
  const jti = typeof payload !== "string" ? payload.jti : undefined;
  if (!jti) throw new Error("Refresh token has no id");
  return { ...claims, jti };
}
