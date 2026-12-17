/** Turned text in the margin beside a grid is not the grid's (17/12/2026, `47-GrandSoissons` pp. 29-40: « Offre
 *  Contractuelle n° 138624 Emprunteur n° 000202293 » runs up the left margin, 17 pt left of the table, across its
 *  rows; its glyphs fell in no cell and the table was refused). */
import { describe, expect, it } from "vitest";

import type { TableGrid } from "doc-ir/internal";
import type { GlyphFragment } from "../../extractor/glyph-positions";
import { withoutTurnedTextBeside } from "./turned-margin";

const glyph = (text: string, x: number, y: number, up: boolean): GlyphFragment => ({
  text,
  x,
  y,
  width: up ? 6 : 5,
  height: up ? 5 : 9,
  matrix: up ? { a: 0, b: 6, c: -6, d: 0, e: x, f: y } : { a: 9, b: 0, c: 0, d: 9, e: x, f: y },
  runId: 1,
  isSpace: false,
  paintCount: 1,
  isStroked: false,
});

/** The grid of 47 p29, rounded: 9 columns from 56.8 to 779.3, rows from 283.8 down to 119.4. */
const grid: TableGrid = {
  colBoundaries: [56.8, 127.5, 198.4, 269.3, 354.3, 439.3, 524.4, 609.4, 694.4, 779.3],
  rowBoundaries: [283.8, 246.1, 230.1, 214.3, 198.4, 182.6, 166.8, 150.9, 135.1, 119.4],
};
const band = { top: 283.8, bottom: 119.4 };
/** The margin line as the page reads it: one turned run whose origin is at the foot of the page. */
const marginRun = { y: 25.3, height: 6, isRotated: true };
const cell = glyph("1", 89.6, 234.9, false);
const margin = [glyph("E", 33.3, 130, true), glyph("m", 33.3, 136, true)];

describe("withoutTurnedTextBeside", () => {
  it("leaves out the turned glyphs wholly beside the grid, keeps the cells' glyphs", () => {
    // FAILS WITH (17/12/2026): Cannot find module './turned-margin' (the margin glyphs stayed in the table's band and
    // the grid was refused: 14 glyphs outside its cells).
    expect(withoutTurnedTextBeside([cell, ...margin], grid, band, [marginRun])).toEqual([cell]);
  });

  it("keeps everything when a turned line of the page would be swallowed by the band: its words would be lost", () => {
    // The prose drops a run whose centre lies in a table's band (`images/pdf-region-order.ts#interleaveRegions`).
    const glyphs = [cell, ...margin];
    expect(withoutTurnedTextBeside(glyphs, grid, band, [{ y: 125, height: 6, isRotated: true }])).toBe(glyphs);
  });

  it("keeps upright text beside the grid, and turned text inside it", () => {
    const uprightBeside = glyph("x", 20, 200, false);
    const turnedInside = glyph("H", 100, 260, true);
    const glyphs = [cell, uprightBeside, turnedInside];
    expect(withoutTurnedTextBeside(glyphs, grid, band, [marginRun])).toEqual(glyphs);
  });

  it("keeps a turned glyph that reaches the grid's edge", () => {
    const touching = glyph("T", 52, 200, true);
    expect(withoutTurnedTextBeside([touching], grid, band, [marginRun])).toEqual([touching]);
  });
});
