import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodTypeAny } from "zod";
import { ApiError } from "../lib/ApiError";

interface Schemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

function describe(error: ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

/**
 * Parses body, query and params. Every schema in this app is `.strict()`, so an
 * unknown key is a 400 rather than a silently stripped field. That is the
 * difference between "we ignored your `role: owner`" and "we told you no": the
 * first is one refactor away from being honoured.
 *
 * The parsed value replaces the raw one, so handlers only ever see data that
 * matched a schema.
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      if (schemas.params) req.params = schemas.params.parse(req.params);
      if (schemas.query) req.query = schemas.query.parse(req.query);
      if (schemas.body) req.body = schemas.body.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(ApiError.badRequest("Invalid request", describe(error)));
        return;
      }
      next(error);
    }
  };
}
