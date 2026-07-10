import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import supertest from "supertest";
import type { Express } from "express";

/**
 * A one node replica set, not a bare mongod: the cascade deletes use
 * transactions and transactions need a replica set. Nothing here touches the
 * network, so `npm test` works offline.
 */
let replSet: MongoMemoryReplSet | undefined;

export async function startTestDb(): Promise<void> {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri());
}

export async function stopTestDb(): Promise<void> {
  await mongoose.disconnect();
  await replSet?.stop();
}

export async function clearDb(): Promise<void> {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
}

export interface TestClient {
  agent: supertest.Agent;
  csrf: string;
  user: { id: string; email: string; name: string };
}

const PASSWORD = "correct horse battery staple";

/** Registers a user and returns an agent that carries their cookies and CSRF. */
export async function registerUser(app: Express, email: string): Promise<TestClient> {
  const agent = supertest.agent(app);

  // Prime the csrfToken cookie, then read it back to echo in the header. The
  // agent keeps the cookie in its jar for subsequent requests; we only need the
  // value to put in the X-CSRF-Token header.
  const primer = await agent.get("/api/auth/csrf");
  const csrf = csrfFromResponse(primer);

  const res = await agent
    .post("/api/auth/register")
    .set("X-CSRF-Token", csrf)
    .send({ email, name: email.split("@")[0], password: PASSWORD });

  if (res.status !== 201) {
    throw new Error(`register failed (${res.status}): ${JSON.stringify(res.body)}`);
  }

  return { agent, csrf, user: res.body.user };
}

/** Pulls the csrfToken value out of a response's Set-Cookie header. */
export function csrfFromResponse(res: supertest.Response): string {
  const raw = res.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const cookie of cookies) {
    const match = /(?:^|;\s*)csrfToken=([^;]+)/.exec(cookie);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  throw new Error("no csrfToken cookie was set");
}

export { PASSWORD };
