/** A line carries the reader's « written in a turned direction » fact (`PositionedItem.isRotated`) when one of its items
 *  does: the alignment of its block reads it (`paragraphs/alignment-families/rotated-text.ts`, 15/12/2026). */
import { describe, expect, it } from "vitest";

import { linesFromGroups } from "./pdf-lines";

const item = (text: string, x: number, isRotated?: true) => ({
  text,
  x,
  y: 100,
  width: 10,
  fontSize: 10,
  ...(isRotated ? { isRotated } : {}),
});

describe("a line made of turned items says so", () => {
  it("one turned item makes the line turned", () => {
    // Failure value: undefined (the fact lost between the items and the line).
    expect(linesFromGroups([[item("Date", 0, true), item("Taux", 20, true)]])[0]!.isRotated).toBe(true);
  });

  it("a horizontal line carries no such field", () => {
    // Failure value: false or true written on every line.
    expect(linesFromGroups([[item("Date", 0), item("Taux", 20)]])[0]).not.toHaveProperty("isRotated");
  });
});
