import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { createApp } from "../src/app";
import {
  clearDb,
  registerUser,
  startTestDb,
  stopTestDb,
  type TestClient,
} from "./helpers";

/**
 * The cross-user matrix. For every mutating (and every reading) route, user B
 * aims the operation at user A's object and must be turned away with 404 or
 * 403. A 404 is preferred where confirming existence would itself leak; a 403
 * is correct once B is already a member but lacks the role.
 *
 * This file is the reason the project exists. If it passes, broken object level
 * authorization, the most common flaw in apps like this, is not present.
 */
const app = createApp();

let alice: TestClient;
let bob: TestClient;

// Ids of Alice's objects that Bob will try to reach.
let boardId: string;
let listId: string;
let cardId: string;

async function seedAliceBoard(): Promise<void> {
  const board = await alice.agent
    .post("/api/boards")
    .set("X-CSRF-Token", alice.csrf)
    .send({ title: "Alice private board" });
  boardId = board.body.board.id;

  const list = await alice.agent
    .post(`/api/boards/${boardId}/lists`)
    .set("X-CSRF-Token", alice.csrf)
    .send({ title: "Todo" });
  listId = list.body.list.id;

  const card = await alice.agent
    .post(`/api/boards/${boardId}/cards`)
    .set("X-CSRF-Token", alice.csrf)
    .send({ listId, title: "Alice secret card" });
  cardId = card.body.card.id;
}

beforeAll(startTestDb);
afterAll(stopTestDb);

beforeEach(async () => {
  await clearDb();
  alice = await registerUser(app, "alice@example.com");
  bob = await registerUser(app, "bob@example.com");
  await seedAliceBoard();
});

/** Helper: Bob issues a request with his own valid CSRF token. */
function bobReq(method: "get" | "post" | "patch" | "delete", path: string) {
  return bob.agent[method](path).set("X-CSRF-Token", bob.csrf);
}

describe("a non-member cannot see the board", () => {
  it("GET board -> 404", async () => {
    expect((await bobReq("get", `/api/boards/${boardId}`)).status).toBe(404);
  });

  it("GET lists -> 404", async () => {
    expect((await bobReq("get", `/api/boards/${boardId}/lists`)).status).toBe(404);
  });

  it("GET cards -> 404", async () => {
    expect((await bobReq("get", `/api/boards/${boardId}/cards`)).status).toBe(404);
  });

  it("GET activity -> 404", async () => {
    expect((await bobReq("get", `/api/boards/${boardId}/activity`)).status).toBe(404);
  });
});

describe("a non-member cannot mutate the board", () => {
  it("PATCH board -> 404", async () => {
    expect((await bobReq("patch", `/api/boards/${boardId}`).send({ title: "hijack" })).status).toBe(
      404,
    );
  });

  it("DELETE board -> 404", async () => {
    expect((await bobReq("delete", `/api/boards/${boardId}`)).status).toBe(404);
  });

  it("POST list -> 404", async () => {
    expect(
      (await bobReq("post", `/api/boards/${boardId}/lists`).send({ title: "x" })).status,
    ).toBe(404);
  });

  it("POST member -> 404", async () => {
    expect(
      (
        await bobReq("post", `/api/boards/${boardId}/members`).send({
          email: "bob@example.com",
          role: "editor",
        })
      ).status,
    ).toBe(404);
  });
});

describe("a non-member cannot reach nested list and card routes", () => {
  it("PATCH list -> 404", async () => {
    expect(
      (await bobReq("patch", `/api/boards/${boardId}/lists/${listId}`).send({ title: "x" })).status,
    ).toBe(404);
  });

  it("PATCH list move -> 404", async () => {
    expect(
      (await bobReq("patch", `/api/boards/${boardId}/lists/${listId}/move`).send({ index: 0 }))
        .status,
    ).toBe(404);
  });

  it("DELETE list -> 404", async () => {
    expect((await bobReq("delete", `/api/boards/${boardId}/lists/${listId}`)).status).toBe(404);
  });

  it("PATCH card -> 404", async () => {
    expect(
      (await bobReq("patch", `/api/boards/${boardId}/cards/${cardId}`).send({ title: "x" })).status,
    ).toBe(404);
  });

  it("PATCH card move -> 404", async () => {
    expect(
      (
        await bobReq("patch", `/api/boards/${boardId}/cards/${cardId}/move`).send({
          listId,
          index: 0,
        })
      ).status,
    ).toBe(404);
  });

  it("DELETE card -> 404", async () => {
    expect((await bobReq("delete", `/api/boards/${boardId}/cards/${cardId}`)).status).toBe(404);
  });
});

describe("the confused deputy: Bob's own board cannot borrow Alice's ids", () => {
  let bobBoardId: string;
  let bobListId: string;

  beforeEach(async () => {
    const board = await bobReq("post", "/api/boards").send({ title: "Bob board" });
    bobBoardId = board.body.board.id;
    const list = await bobReq("post", `/api/boards/${bobBoardId}/lists`).send({ title: "Bob list" });
    bobListId = list.body.list.id;
  });

  it("moving Alice's card via Bob's board url is 404, not a cross-board move", async () => {
    // The board in the URL is Bob's (he passes authorization) but the card id
    // is Alice's. The scoped lookup { _id: cardId, boardId: bobBoard } misses.
    const res = await bobReq("patch", `/api/boards/${bobBoardId}/cards/${cardId}/move`).send({
      listId: bobListId,
      index: 0,
    });
    expect(res.status).toBe(404);
  });

  it("creating a card into Alice's list from Bob's board is 404", async () => {
    const res = await bobReq("post", `/api/boards/${bobBoardId}/cards`).send({
      listId, // Alice's list
      title: "smuggled",
    });
    expect(res.status).toBe(404);
  });

  it("Alice's card is untouched afterwards", async () => {
    await bobReq("patch", `/api/boards/${bobBoardId}/cards/${cardId}/move`).send({
      listId: bobListId,
      index: 0,
    });
    const check = await alice.agent.get(`/api/boards/${boardId}/cards`);
    expect(check.body.cards).toHaveLength(1);
    expect(check.body.cards[0].listId).toBe(listId);
  });
});

describe("the viewer role is read-only, enforced server-side", () => {
  let viewer: TestClient;

  beforeEach(async () => {
    viewer = await registerUser(app, "viewer@example.com");
    await alice.agent
      .post(`/api/boards/${boardId}/members`)
      .set("X-CSRF-Token", alice.csrf)
      .send({ email: "viewer@example.com", role: "viewer" });
  });

  function viewerReq(method: "get" | "post" | "patch" | "delete", path: string) {
    return viewer.agent[method](path).set("X-CSRF-Token", viewer.csrf);
  }

  it("a viewer can read the board", async () => {
    expect((await viewerReq("get", `/api/boards/${boardId}`)).status).toBe(200);
  });

  it("a viewer cannot create a card -> 403", async () => {
    const res = await viewerReq("post", `/api/boards/${boardId}/cards`).send({
      listId,
      title: "nope",
    });
    expect(res.status).toBe(403);
  });

  it("a viewer cannot move a card -> 403", async () => {
    const res = await viewerReq("patch", `/api/boards/${boardId}/cards/${cardId}/move`).send({
      listId,
      index: 0,
    });
    expect(res.status).toBe(403);
  });

  it("a viewer cannot delete the board -> 403", async () => {
    expect((await viewerReq("delete", `/api/boards/${boardId}`)).status).toBe(403);
  });

  it("a viewer cannot add members -> 403", async () => {
    const res = await viewerReq("post", `/api/boards/${boardId}/members`).send({
      email: "bob@example.com",
      role: "editor",
    });
    expect(res.status).toBe(403);
  });
});

describe("the editor role can edit but not administer", () => {
  let editor: TestClient;

  beforeEach(async () => {
    editor = await registerUser(app, "editor@example.com");
    await alice.agent
      .post(`/api/boards/${boardId}/members`)
      .set("X-CSRF-Token", alice.csrf)
      .send({ email: "editor@example.com", role: "editor" });
  });

  function editorReq(method: "get" | "post" | "patch" | "delete", path: string) {
    return editor.agent[method](path).set("X-CSRF-Token", editor.csrf);
  }

  it("an editor can create a card -> 201", async () => {
    const res = await editorReq("post", `/api/boards/${boardId}/cards`).send({
      listId,
      title: "editor card",
    });
    expect(res.status).toBe(201);
  });

  it("an editor cannot delete the board (owner only) -> 403", async () => {
    expect((await editorReq("delete", `/api/boards/${boardId}`)).status).toBe(403);
  });

  it("an editor cannot add members (owner only) -> 403", async () => {
    const res = await editorReq("post", `/api/boards/${boardId}/members`).send({
      email: "bob@example.com",
      role: "viewer",
    });
    expect(res.status).toBe(403);
  });
});

describe("unauthenticated and malformed ids", () => {
  it("an unauthenticated request is 401", async () => {
    const { default: supertest } = await import("supertest");
    const res = await supertest(app).get(`/api/boards/${boardId}`);
    expect(res.status).toBe(401);
  });

  it("a well-formed but nonexistent board id is 404", async () => {
    const ghost = new Types.ObjectId().toString();
    expect((await bobReq("get", `/api/boards/${ghost}`)).status).toBe(404);
  });

  it("a malformed board id is 400 from validation", async () => {
    expect((await bobReq("get", `/api/boards/not-an-id`)).status).toBe(400);
  });
});
