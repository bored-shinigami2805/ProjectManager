import rateLimit from "express-rate-limit";

const tooMany = { error: "Too many requests. Try again later." };

/** 100 requests per minute per IP across the whole API. */
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: tooMany,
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
});
