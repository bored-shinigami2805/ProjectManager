/**
 * An error whose message was authored here and is therefore safe to send to a
 * client. Anything thrown that is *not* an ApiError is treated as unknown and
 * gets a generic message, because unknown errors leak: driver errors carry
 * connection strings, Mongoose validation errors carry field internals.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }

  static badRequest(message = "Invalid request", details?: unknown): ApiError {
    return new ApiError(400, message, details);
  }

  static unauthorized(message = "Not authenticated"): ApiError {
    return new ApiError(401, message);
  }

  static forbidden(message = "Not allowed"): ApiError {
    return new ApiError(403, message);
  }

  /**
   * Used both for genuinely missing documents and for documents the caller is
   * not a member of. A 403 on someone else's board id confirms the board
   * exists; a 404 says nothing.
   */
  static notFound(message = "Not found"): ApiError {
    return new ApiError(404, message);
  }

  static conflict(message = "Conflict"): ApiError {
    return new ApiError(409, message);
  }

  static payloadTooLarge(message = "Request body too large"): ApiError {
    return new ApiError(413, message);
  }
}
