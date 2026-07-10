import rateLimit from "express-rate-limit";
import { isTest } from "../env";

const tooMany = { error: "Too many requests. Try again later." };

/**
 * Rate limiting is real in every environment except the test suite, where
 * hundreds of requests share one loopback IP and would trip the limiter
 * immediately. The dedicated rate-limit test flips this on to exercise the
 * genuine limiter, so the behaviour is still covered.
 */
let enabled = !isTest;

export function setRateLimiting(on: boolean): void {
  enabled = on;
}

const skip = () => !enabled;

/** 100 requests per minute per IP across the whole API. */
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: tooMany,
  skip,
});

/**
 * 5 attempts per 15 minutes per IP on the two endpoints where a wrong answer
 * is worth guessing. Failed *and* successful attempts count: counting only
 * failures lets an attacker reset the window with a login they control.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: tooMany,
  skip,
});
