/** The family « label, spaces, value » on synthetic rows with the geometry of signed_verified p1, and the rows it must
 *  leave side by side. */
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "../../model";
import { gridSections } from "../pdf-grid-rows";

const item = (text: string, x: number, width: number, y: number): PositionedItem => ({
  text,
  x,
  y,
  width,
  fontSize: 11,
});
const row = (y: number, label: string, labelWidth: number, valueLeft: number, left = 50): PositionedItem[] => [
  item(label, left, labelWidth, y),
  item(" ", left + labelWidth, valueLeft - left - labelWidth, y),
  item("GREEN check", valueLeft, 150, y),
];
/** How many cells each section has. */
const cellsOf = (rows: PositionedItem[][]): number[] =>
  gridSections(rows).map((section) => (Array.isArray(section) ? section.length : 0));

describe("label, spaces, value", () => {
  it("« Banner: » between two label lines in one piece is a line too", () => {
    const rows = [
      row(636, "Toolbar icon:", 63.6, 125.8),
      row(624, "Banner:", 38.5, 119.1),
      row(612, "Status row:", 55, 123.4),
    ];
    // FAILS WITH (18/12/2026): AssertionError: expected [ 1, 2, 1 ] to deeply equal [ 1, 1 ]
    expect(cellsOf(rows)).toEqual([1, 1]);
    // A sibling on one side is enough.
    expect(cellsOf(rows.slice(1))).toEqual([1]);
  });

  it.each([
    ["no label line next to it", [row(624, "Banner:", 38.5, 119.1)]],
    ["no colon (a page foot)", [row(636, "Toolbar icon:", 63.6, 125.8), row(624, "Banner", 38.5, 119.1)]],
    [
      "the sibling's value on the same x: a column",
      [row(636, "Toolbar icon:", 63.6, 119.1), row(624, "Banner:", 38.5, 119.1)],
    ],
    ["another left edge", [row(636, "Toolbar icon:", 63.6, 125.8, 56), row(624, "Banner:", 38.5, 119.1)]],
    ["a paragraph apart", [row(660, "Toolbar icon:", 63.6, 125.8), row(624, "Banner:", 38.5, 119.1)]],
  ])("side by side: %s", (_, rows) => {
    expect(cellsOf(rows).at(-1)).toBe(2);
  });

  it("labels whose values all stand apart keep their columns", () => {
    expect(cellsOf([row(636, "Date:", 30, 140), row(624, "Banner:", 38.5, 150)])).toEqual([2, 2]);
  });
});
