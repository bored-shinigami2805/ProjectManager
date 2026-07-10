import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./env";
import { attachRequestId, errorHandler, notFoundHandler } from "./middleware/error";
import { issueCsrfCookie, verifyCsrf } from "./middleware/csrf";
import { globalLimiter } from "./middleware/rateLimit";
import { authRouter } from "./routes/auth";
import { healthRouter } from "./routes/health";

export function createApp(): Express {
  const app = express();

  // Render terminates TLS at one proxy. Without this, every client shares the
  // proxy's IP and the rate limiter becomes a global counter. `true` would be
  // worse: it trusts a client-supplied X-Forwarded-For outright.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(attachRequestId);
  app.use(helmet());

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

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.use("/api/health", healthRouter);

  app.use(globalLimiter);
  app.use(issueCsrfCookie);
  app.use(verifyCsrf);

  app.use("/api/auth", authRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
