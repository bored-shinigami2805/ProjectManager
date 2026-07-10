import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../lib/ApiError";
import { isProduction } from "../env";

export const attachRequestId: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
};

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(ApiError.notFound("Not found"));
};

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

function isPayloadTooLarge(error: unknown): boolean {
  const candidate = error as BodyParserError;
  return candidate?.type === "entity.too.large";
}

/**
 * The only place an error reaches the wire.
 *
 * Known errors (ApiError) carry messages written here, so they are returned.
 * Everything else gets a fixed string and a request id; the real error goes to
 * the server log under that id. A Mongoose CastError echoed back tells an
 * attacker which field they hit and what type it wanted, and a stack trace
 * tells them the directory layout and the dependency versions.
 */
export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId = req.requestId ?? "unknown";

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: error.message,
      ...(error.details ? { details: error.details } : {}),
      requestId,
    });
    return;
  }

  if (isPayloadTooLarge(error)) {
    res.status(413).json({ error: "Request body too large", requestId });
    return;
  }

  // eslint-disable-next-line no-console
  console.error(
    JSON.stringify({
      level: "error",
      requestId,
      method: req.method,
      path: req.path,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }),
  );

  const body: Record<string, unknown> = {
    error: "Something went wrong",
    requestId,
  };

  // Outside production the message is useful and the audience is the developer.
  if (!isProduction && error instanceof Error) {
    body.debug = error.message;
  }

  res.status(500).json(body);
};
