import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CardTile } from "../board/CardTile";
import type { Card } from "../lib/types";

/**
 * The stored-XSS guard. A hostile board member sets a card title to an image
 * tag with an onerror handler; it must reach every other member's screen as
 * inert text, never as a live DOM node. React's default escaping does this as
 * long as nothing calls dangerouslySetInnerHTML, and this test is what keeps it
 * that way if someone reaches for it later.
 */
function makeCard(overrides: Partial<Card>): Card {
  return {
    id: "c1",
    listId: "l1",
    title: "",
    description: "",
    dueDate: null,
    labels: [],
    checklist: [],
    position: 1,
    ...overrides,
  };
}

describe("card rendering is XSS-safe", () => {
  it("renders an HTML payload in the title as text, not markup", () => {
    const payload = '<img src=x onerror="alert(1)">';
    render(
      <ul>
        <CardTile card={makeCard({ title: payload })} editable={false} onOpen={() => {}} />
      </ul>,
    );

    // The exact string is present as text content.
    expect(screen.getByText(payload)).toBeInTheDocument();
    // And no actual <img> element was created from it.
    expect(document.querySelector("img")).toBeNull();
  });

  it("renders a script tag in a label as text", () => {
    const payload = "<script>alert(1)</script>";
    render(
      <ul>
        <CardTile card={makeCard({ title: "ok", labels: [payload] })} editable={false} onOpen={() => {}} />
      </ul>,
    );

    expect(screen.getByText(payload)).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });
});
