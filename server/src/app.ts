import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./env";
import { attachRequestId, errorHandler, notFoundHandler } from "./middleware/error";
import { issueCsrfCookie, verifyCsrf } from "./middleware/csrf";
import { globalLimiter } from "./middleware/rateLimit";
import { rejectPrototypePollution, sanitizeMongoOperators } from "./middleware/sanitize";
import { authRouter } from "./routes/auth";
import { boardsRouter } from "./routes/boards";
import { cardsRouter } from "./routes/cards";
import { healthRouter } from "./routes/health";
import { listsRouter } from "./routes/lists";
import { usersRouter } from "./routes/users";

export function createApp(): Express {
  const app = express();

  // Render terminates TLS at one proxy. Without this, every client shares the
  // proxy's IP and the rate limiter becomes a global counter. `true` would be
  // worse: it trusts a client-supplied X-Forwarded-For outright.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(attachRequestId);

  app.use(
    helmet({
      // This process serves JSON, not documents, but a browser that is talked
      // into rendering a response should find nothing in it that it may execute.
      // No 'unsafe-inline' anywhere: the client is a built bundle and needs none.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "connect-src": ["'self'"],
          "font-src": ["'self'"],
          "object-src": ["'none'"],
          "base-uri": ["'none'"],
          "form-action": ["'none'"],
          "frame-ancestors": ["'none'"],
        },
      },
      hsts: { maxAge: 31_536_000, includeSubDomains: true, preload: true },
      referrerPolicy: { policy: "strict-origin" },
      // X-Content-Type-Options: nosniff is helmet's noSniff default.
    }),
  );

  app.use(
    cors({
      // An allowlist, never `origin: true`. Reflecting the request origin while
      // credentials are enabled means any site can read authenticated responses.
      origin(origin, callback) {
        if (!origin) return callback(null, true); // curl, health checks, same-origin
        callback(null, env.allowedOrigins.includes(origin));
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
      maxAge: 600,
    }),
  );

  // Anything larger is refused by body-parser with a 413 before it is buffered.
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.use(rejectPrototypePollution);
  app.use(sanitizeMongoOperators);

  app.use("/api/health", healthRouter);

  app.use(globalLimiter);
  app.use(issueCsrfCookie);
  app.use(verifyCsrf);

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  // Lists and cards are nested under a board so that authorizeBoard runs before
  // any handler can see them. There is no /api/cards/:id.
  app.use("/api/boards/:boardId/lists", listsRouter);
  app.use("/api/boards/:boardId/cards", cardsRouter);
  app.use("/api/boards", boardsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
