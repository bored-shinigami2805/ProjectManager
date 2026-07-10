/**
 * Local development without an Atlas connection: boots an in-memory MongoDB
 * replica set (a replica set, so transactions work) and starts the API against
 * it. Data is lost on exit. Not used in production; see README for Atlas.
 *
 * Run with: npm run dev:mem
 */
import { MongoMemoryReplSet } from "mongodb-memory-server";

async function main() {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replSet.getUri();
  process.env.JWT_SECRET ??= "dev-only-jwt-secret-not-for-production-000";
  process.env.REFRESH_SECRET ??= "dev-only-refresh-secret-not-for-production-1";
  process.env.CLIENT_ORIGIN ??= "http://localhost:5173";
  process.env.NODE_ENV ??= "development";

  // Imported after env is set so env.ts validates the values above.
  const { createApp } = await import("./app");
  const { connectDb } = await import("./db");
  const { env } = await import("./env");

  await connectDb(env.MONGODB_URI);
  createApp().listen(env.PORT, () => {
    console.log(`kanbo api (in-memory mongo) on :${env.PORT}`);
  });

  const shutdown = async () => {
    await replSet.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
