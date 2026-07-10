import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { CardModel } from "../src/models/Card";
import {
  MIN_GAP,
  POSITION_GAP,
  gapTooSmall,
  midpoint,
  positionForIndex,
  rebalance,
} from "../src/lib/position";
import { clearDb, startTestDb, stopTestDb } from "./helpers";

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearDb);

describe("midpoint", () => {
  it("returns a value strictly between two neighbours", () => {
    expect(midpoint(10, 20)).toBe(15);
  });

  it("steps down below the first item when there is no left neighbour", () => {
    expect(midpoint(undefined, 1000)).toBe(1000 - POSITION_GAP);
  });

  it("steps up past the last item when there is no right neighbour", () => {
    expect(midpoint(1000, undefined)).toBe(1000 + POSITION_GAP);
  });

  it("seeds the first position in an empty set", () => {
    expect(midpoint(undefined, undefined)).toBe(POSITION_GAP);
  });
});

describe("gapTooSmall", () => {
  it("is false for a healthy gap", () => {
    expect(gapTooSmall(10, 20)).toBe(false);
  });

  it("is true once neighbours are within MIN_GAP", () => {
    expect(gapTooSmall(1, 1 + MIN_GAP / 2)).toBe(true);
  });

  it("is false when a neighbour is missing", () => {
    expect(gapTooSmall(undefined, 5)).toBe(false);
    expect(gapTooSmall(5, undefined)).toBe(false);
  });
});

const listId = new Types.ObjectId();
const boardId = new Types.ObjectId();

async function makeCard(title: string, position: number) {
  return CardModel.create({ boardId, listId, title, position });
}

async function positionsInOrder(): Promise<number[]> {
  const cards = await CardModel.find({ listId }).sort({ position: 1 }).lean();
  return cards.map((card) => card.position);
}

describe("positionForIndex against real documents", () => {
  it("computes a midpoint when dropping between two cards", async () => {
    await makeCard("a", 1000);
    await makeCard("b", 2000);
    // Insert at index 1 (between a and b).
    const position = await positionForIndex(CardModel, { listId }, 1);
    expect(position).toBe(1500);
  });

  it("appends past the end", async () => {
    await makeCard("a", 1000);
    await makeCard("b", 2000);
    const position = await positionForIndex(CardModel, { listId }, 2);
    expect(position).toBeGreaterThan(2000);
  });

  it("prepends before the start", async () => {
    await makeCard("a", 1000);
    const position = await positionForIndex(CardModel, { listId }, 0);
    expect(position).toBeLessThan(1000);
  });

  it("excludes the moving card so an in-list move uses the visible order", async () => {
    const a = await makeCard("a", 1000);
    await makeCard("b", 2000);
    await makeCard("c", 3000);
    // Move a to the end (index 2 among the other two).
    const position = await positionForIndex(CardModel, { listId }, 2, a._id);
    expect(position).toBeGreaterThan(3000);
  });
});

describe("rebalance when the gap collapses", () => {
  it("renumbers siblings onto evenly spaced integers", async () => {
    // Two cards a hair apart: a midpoint between them would be unsafe.
    await makeCard("a", 1);
    await makeCard("b", 1 + MIN_GAP / 4);

    expect(gapTooSmall(1, 1 + MIN_GAP / 4)).toBe(true);

    await rebalance(CardModel, { listId });
    const positions = await positionsInOrder();

    expect(positions).toEqual([POSITION_GAP, POSITION_GAP * 2]);
  });

  it("positionForIndex triggers a rebalance and still returns a usable slot", async () => {
    // Neighbours too close to split.
    await makeCard("a", 5);
    await makeCard("b", 5 + MIN_GAP / 8);

    // Ask to drop between them. The first midpoint is unsafe, so the routine
    // rebalances and recomputes.
    const position = await positionForIndex(CardModel, { listId }, 1);
    const positions = await positionsInOrder();

    // Every stored position is distinct and the new one fits strictly between
    // the (now respaced) neighbours.
    const sorted = [...positions].sort((x, y) => x - y);
    expect(new Set(sorted).size).toBe(sorted.length);
    expect(position).toBeGreaterThan(sorted[0]!);
    expect(position).toBeLessThan(sorted[1]!);
  });

  it("preserves order through the rebalance", async () => {
    await makeCard("first", 100);
    await makeCard("second", 100 + MIN_GAP / 4);
    await makeCard("third", 100 + MIN_GAP / 2);

    await rebalance(CardModel, { listId });
    const cards = await CardModel.find({ listId }).sort({ position: 1 }).lean();
    expect(cards.map((card) => card.title)).toEqual(["first", "second", "third"]);
  });
});
