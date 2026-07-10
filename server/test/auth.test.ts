import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import { createApp } from "../src/app";
import { authLimiter, setRateLimiting } from "../src/middleware/rateLimit";
import { PASSWORD, clearDb, csrfFromResponse, registerUser, startTestDb, stopTestDb } from "./helpers";

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearDb);

/** The refresh cookie is scoped to /api/auth/refresh; it is also a mutating
 * POST, so it needs the CSRF header like any other. */
async function refresh(agent: supertest.Agent, csrf: string) {
  return agent.post("/api/auth/refresh").set("X-CSRF-Token", csrf).send();
}

/** Logs a second, independent client in as an already-registered user. */
async function loginAs(email: string) {
  const agent = supertest.agent(app);
  const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));
  const res = await agent
    .post("/api/auth/login")
    .set("X-CSRF-Token", csrf)
    .send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return { agent, csrf };
}

function cookieValue(setCookie: string | string[] | undefined, name: string): string {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const cookie of cookies) {
    const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(cookie);
    if (match?.[1]) return match[1];
  }
  throw new Error(`cookie ${name} not found`);
}

describe("registration and login", () => {
  it("keeps tokens out of the response body", async () => {
    const { agent } = await registerUser(app, "a@example.com");
    const res = await agent.get("/api/auth/me");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("user");
    expect(JSON.stringify(res.body)).not.toMatch(/kanbo_at|kanbo_rt|eyJ/);
  });

  it("rejects a weak (too short) password", async () => {
    const agent = supertest.agent(app);
    const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .send({ email: "weak@example.com", name: "weak", password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects a common password even when long enough", async () => {
    const agent = supertest.agent(app);
    const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      // 12 chars, so it passes the length rule; it is in the common list.
      .send({ email: "common@example.com", name: "c", password: "unbelievable" });
    expect(res.status).toBe(400);
  });

  it("returns an identical generic error for unknown email and wrong password", async () => {
    await registerUser(app, "real@example.com");
    const agent = supertest.agent(app);
    const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));

    const unknown = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", csrf)
      .send({ email: "ghost@example.com", password: "whatever-they-typed" });
    const wrong = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", csrf)
      .send({ email: "real@example.com", password: "wrong-but-long-enough" });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error).toBe(wrong.body.error);
    expect(unknown.body.error).toBe("Invalid email or password");
  });

  it("does not confirm existence when registering an existing email", async () => {
    await registerUser(app, "taken@example.com");
    const agent = supertest.agent(app);
    const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .send({ email: "taken@example.com", name: "x", password: "a-brand-new-strong-passphrase" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid email or password");
  });
});

describe("refresh token rotation", () => {
  it("issues a new refresh token and retires the old one", async () => {
    const { agent, csrf } = await registerUser(app, "rot@example.com");
    expect((await refresh(agent, csrf)).status).toBe(200);
    // Agent now carries the rotated cookie; refreshing again still works.
    expect((await refresh(agent, csrf)).status).toBe(200);
  });

  it("treats reuse of a spent refresh token as compromise and kills every session", async () => {
    await registerUser(app, "reuse@example.com");
    const { agent, csrf } = await loginAs("reuse@example.com");

    // Capture the current refresh token, then rotate so it becomes spent.
    const captured = await refresh(agent, csrf);
    const spent = cookieValue(captured.headers["set-cookie"], "kanbo_rt");
    await refresh(agent, csrf);

    // Replaying the spent token is rejected...
    const replay = await supertest(app)
      .post("/api/auth/refresh")
      .set("X-CSRF-Token", "x")
      .set("Cookie", `kanbo_rt=${spent}; csrfToken=x`)
      .send();
    expect(replay.status).toBe(401);

    // ...and the legitimate holder is locked out too, because reuse bumped
    // tokenVersion for the whole account.
    expect((await refresh(agent, csrf)).status).toBe(401);
  });
});

describe("tokenVersion invalidation", () => {
  it("logout invalidates the session immediately", async () => {
    const { agent, csrf } = await registerUser(app, "out@example.com");
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    expect((await agent.post("/api/auth/logout").set("X-CSRF-Token", csrf).send()).status).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("changing password invalidates other outstanding sessions", async () => {
    const { agent, csrf } = await registerUser(app, "pw@example.com");
    const other = await loginAs("pw@example.com");
    expect((await other.agent.get("/api/auth/me")).status).toBe(200);

    const change = await agent
      .patch("/api/users/me/password")
      .set("X-CSRF-Token", csrf)
      .send({ currentPassword: PASSWORD, newPassword: "an-entirely-different-passphrase-9" });
    expect(change.status).toBe(204);

    // The other session's access token now fails the tokenVersion check.
    expect((await other.agent.get("/api/auth/me")).status).toBe(401);
    // The session that changed it keeps working (it was re-issued).
    expect((await agent.get("/api/auth/me")).status).toBe(200);
  });
});

describe("CSRF", () => {
  it("rejects a mutating request with no CSRF header", async () => {
    const { agent } = await registerUser(app, "csrf@example.com");
    expect((await agent.post("/api/boards").send({ title: "x" })).status).toBe(403);
  });

  it("rejects a mutating request whose header does not match the cookie", async () => {
    const { agent } = await registerUser(app, "csrf2@example.com");
    const res = await agent.post("/api/boards").set("X-CSRF-Token", "0".repeat(64)).send({ title: "x" });
    expect(res.status).toBe(403);
  });

  it("allows a safe method with no CSRF header", async () => {
    const { agent } = await registerUser(app, "csrf3@example.com");
    expect((await agent.get("/api/boards")).status).toBe(200);
  });
});

describe("rate limiting", () => {
  afterEach(() => setRateLimiting(false));

  it("returns 429 after 5 attempts in the window", async () => {
    setRateLimiting(true);
    const mini = express();
    mini.set("trust proxy", 1);
    mini.post("/try", authLimiter, (_req, res) => res.status(200).json({ ok: true }));

    const client = supertest.agent(mini);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await client.post("/try").send()).status);
    }

    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);
  });
});
