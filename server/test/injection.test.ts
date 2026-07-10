import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import { createApp } from "../src/app";
import { UserModel } from "../src/models/User";
import { clearDb, csrfFromResponse, registerUser, startTestDb, stopTestDb } from "./helpers";

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearDb);

async function freshCsrf() {
  const agent = supertest.agent(app);
  const csrf = csrfFromResponse(await agent.get("/api/auth/csrf"));
  return { agent, csrf };
}

describe("NoSQL operator injection", () => {
  it("rejects an operator object where a string email is expected", async () => {
    await registerUser(app, "victim@example.com");
    const { agent, csrf } = await freshCsrf();

    // The classic auth bypass: { email: { $gt: "" } } matches any user.
    const res = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", csrf)
      .send({ email: { $gt: "" }, password: "anything-long-enough" });

    // 400 from zod's z.string(), never a successful login.
    expect(res.status).toBe(400);
  });

  it("does not authenticate anyone when the operator is stripped", async () => {
    await registerUser(app, "victim2@example.com");
    const { agent, csrf } = await freshCsrf();

    const res = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", csrf)
      .send({ email: { $ne: null }, password: { $ne: null } });

    expect(res.status).toBe(400);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("mass assignment", () => {
  it("rejects an unknown field like role on register (.strict)", async () => {
    const { agent, csrf } = await freshCsrf();
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .send({
        email: "mass@example.com",
        name: "mass",
        password: "a-perfectly-fine-passphrase",
        role: "owner",
      });
    expect(res.status).toBe(400);
  });

  it("rejects tokenVersion smuggled into a register body", async () => {
    const { agent, csrf } = await freshCsrf();
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .send({
        email: "mass2@example.com",
        name: "mass",
        password: "a-perfectly-fine-passphrase",
        tokenVersion: 999,
      });
    expect(res.status).toBe(400);
  });

  it("a card cannot set its own position or boardId through update", async () => {
    const { agent, csrf } = await registerUser(app, "owner@example.com");

    const board = await agent.post("/api/boards").set("X-CSRF-Token", csrf).send({ title: "b" });
    const boardId = board.body.board.id;
    const list = await agent
      .post(`/api/boards/${boardId}/lists`)
      .set("X-CSRF-Token", csrf)
      .send({ title: "l" });
    const listId = list.body.list.id;
    const card = await agent
      .post(`/api/boards/${boardId}/cards`)
      .set("X-CSRF-Token", csrf)
      .send({ listId, title: "c" });
    const cardId = card.body.card.id;

    const res = await agent
      .patch(`/api/boards/${boardId}/cards/${cardId}`)
      .set("X-CSRF-Token", csrf)
      .send({ title: "renamed", position: 0.0001, boardId: "aaaaaaaaaaaaaaaaaaaaaaaa" });

    // The whole body is rejected because position/boardId are not in the schema.
    expect(res.status).toBe(400);
  });
});

describe("prototype pollution", () => {
  it("rejects __proto__ anywhere in the body", async () => {
    const { agent, csrf } = await freshCsrf();
    // A hand-written JSON string, not an object literal: `{ __proto__: ... }`
    // in JS sets the prototype and JSON.stringify drops it, so the only way to
    // put __proto__ on the wire as a real key is to write the bytes directly.
    // After JSON.parse it becomes an *own* property, which is exactly the
    // shape that pollutes a later merge.
    const body =
      '{"email":"proto@example.com","name":"p",' +
      '"password":"a-perfectly-fine-passphrase","__proto__":{"role":"owner"}}';
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .set("Content-Type", "application/json")
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Request contains a forbidden key");
  });

  it("rejects a nested constructor key", async () => {
    const { agent, csrf } = await freshCsrf();
    const body =
      '{"email":"proto2@example.com","name":"p",' +
      '"password":"a-perfectly-fine-passphrase","nested":{"constructor":{"bad":true}}}';
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .set("Content-Type", "application/json")
      .send(body);
    expect(res.status).toBe(400);
  });

  it("did not pollute Object.prototype", () => {
    expect(({} as Record<string, unknown>).role).toBeUndefined();
  });
});

describe("payload size", () => {
  it("rejects a body over 100kb with 413", async () => {
    const { agent, csrf } = await freshCsrf();
    const huge = "a".repeat(200 * 1024);
    const res = await agent
      .post("/api/auth/register")
      .set("X-CSRF-Token", csrf)
      .send({ email: "big@example.com", name: huge, password: "a-fine-passphrase-here" });
    expect(res.status).toBe(413);
  });
});

describe("email lookups still work for honest input", () => {
  it("a normal string email registers and logs in", async () => {
    const { agent } = await registerUser(app, "honest@example.com");
    const stored = await UserModel.findOne({ email: "honest@example.com" });
    expect(stored).not.toBeNull();
    expect((await agent.get("/api/auth/me")).status).toBe(200);
  });
});
