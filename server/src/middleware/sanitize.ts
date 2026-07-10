import type { NextFunction, Request, RequestHandler, Response } from "express";
import mongoSanitize from "express-mongo-sanitize";
import { ApiError } from "../lib/ApiError";

const POLLUTING_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function hasPollutingKey(value: unknown, depth = 0): boolean {
  if (depth > 12 || value === null || typeof value !== "object") return false;

  if (Array.isArray(value)) {
    return value.some((item) => hasPollutingKey(item, depth + 1));
  }

  // JSON.parse makes "__proto__" an *own* property rather than invoking the
  // setter, so Object.keys sees it. That is what makes this check possible,
  // and what makes a later Object.assign or lodash.merge dangerous.
  for (const key of Object.keys(value)) {
    if (POLLUTING_KEYS.has(key)) return true;
    if (hasPollutingKey((value as Record<string, unknown>)[key], depth + 1)) return true;
  }

  return false;
}

/**
 * Rejects rather than strips. A body carrying __proto__ is not a typo, and a
 * request that has to be cleaned before it is safe should not be served.
 */
export function rejectPrototypePollution(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (hasPollutingKey(req.body) || hasPollutingKey(req.query) || hasPollutingKey(req.params)) {
    next(ApiError.badRequest("Request contains a forbidden key"));
    return;
  }
  next();
}

/**
 * Strips keys starting with `$` or containing `.` from body, query and params,
 * so `{ "email": { "$gt": "" } }` cannot reach a query builder.
 *
 * This is the second of two defenses and on its own it would not be enough:
 * stripping turns a hostile object into an absent field, and an absent field in
 * a filter is its own bug. The first defense is the zod schemas, which assert
 * z.string() and reject the object outright with a 400.
 */
export const sanitizeMongoOperators: RequestHandler = mongoSanitize({
  onSanitize: ({ key }) => {
    console.warn(JSON.stringify({ level: "warn", message: "stripped mongo operator", key }));
  },
});
