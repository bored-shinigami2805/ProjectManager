import { z } from "zod";

/**
 * There is deliberately no `process.env.X || "dev-secret"` anywhere in this
 * file. A fallback secret is a secret: it ships to production the first time
 * someone forgets to set the real one, and nothing fails loudly enough to
 * notice. Missing or weak configuration stops the process instead.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().max(65535).default(4000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    REFRESH_SECRET: z.string().min(32, "REFRESH_SECRET must be at least 32 characters"),
    /** Comma separated list of origins allowed to send credentialed requests. */
    CLIENT_ORIGIN: z.string().min(1, "CLIENT_ORIGIN is required"),
  })
  .superRefine((value, ctx) => {
    if (value.JWT_SECRET === value.REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REFRESH_SECRET"],
        message: "REFRESH_SECRET must differ from JWT_SECRET",
      });
    }
  });

export type Env = z.infer<typeof envSchema> & { allowedOrigins: string[] };

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Refusing to start: the environment is not configured.\n${problems}\n` +
        `See server/.env.example. Generate secrets with: openssl rand -base64 48`,
    );
  }

  const allowedOrigins = parsed.data.CLIENT_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return { ...parsed.data, allowedOrigins };
}

export const env: Env = loadEnv();
export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
