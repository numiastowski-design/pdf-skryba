import { describe, expect, it } from "vitest";

import { findRunGlyphs, sortByBaseline, type GlyphWindowOptions } from "./glyph-window";
import type { GlyphFragment } from "../extractor/glyph-positions";

/** The two windows the callers name, written here by value: each caller holds its own (`links/pdf-links.ts`,
 *  `letter-spacing/pdf-letter-spacing.ts`; their wiring is held by `./glyph-window.sites.test.ts`). */
const CENTRE_WINDOW: GlyphWindowOptions = {
  baselineEm: 0.25,
  anchor: "centre",
  leftSlackEm: 0,
  rightTrimEm: 0,
  maxBandGlyphs: 10_000,
};
const START_WINDOW: GlyphWindowOptions = {
  baselineEm: 0.25,
  anchor: "start",
  leftSlackEm: 0.25,
  rightTrimEm: 0.1,
  maxBandGlyphs: 10_000,
};

const FONT = 20;
const RUN = { x: 100, y: 700, width: 100, fontSize: FONT };

const glyph = (text: string, x: number, width = 10, y = 700): GlyphFragment => ({
  text,
  x,
  y,
  width,
  height: FONT,
  matrix: { a: FONT, b: 0, c: 0, d: FONT, e: x, f: y },
  runId: 0,
  isSpace: text === " ",
  paintCount: 1,
  isStroked: false,
});

const textOf = (gs: readonly GlyphFragment[]): string => gs.map((g) => g.text).join("");

describe("glyphsOfRun — one baseline selection, two windows", () => {
  it("keeps the glyphs on the baseline (|dy| < 0.25 em), left to right", () => {
    const glyphs = [
      glyph("b", 120),
      glyph("a", 110),
      glyph("x", 130, 10, 704),
      glyph("far", 140, 10, 720),
      glyph("edge", 150, 10, 695),
    ];
    expect(textOf(findRunGlyphs(RUN, sortByBaseline(glyphs), CENTRE_WINDOW))).toBe("abx");
  });

  it("a glyph starting in the run's last 0.1 em: the start window leaves it to the next run, the centre window takes it", () => {
    // Starts at 199 (run ends at 200, 0.1 em = 2) with a centre at 199.25: inside for a centre, the next run's for a start.
    const wide = glyph("w", 199, 0.5);
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([wide]), START_WINDOW))).toBe("");
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([wide]), CENTRE_WINDOW))).toBe("w");
  });

  it("a glyph starting just before the run: the start window takes it up to 0.25 em, the centre window only by its centre", () => {
    const before = glyph("p", 96, 10); // start 4 pt before the run (< 5 pt = 0.25 em), centre at 101
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([before]), START_WINDOW))).toBe("p");
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([before]), CENTRE_WINDOW))).toBe("p");
    const narrow = glyph("n", 96, 6); // centre at 99, outside
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([narrow]), START_WINDOW))).toBe("n");
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([narrow]), CENTRE_WINDOW))).toBe("");
  });

  it("the centre window keeps the run's right edge, the start window excludes it", () => {
    const atEdge = glyph("e", 200, 0); // centre exactly on the right edge
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([atEdge]), CENTRE_WINDOW))).toBe("e");
    expect(textOf(findRunGlyphs(RUN, sortByBaseline([atEdge]), START_WINDOW))).toBe("");
  });
});

describe("findRunGlyphs — the band scan is bounded (review of 12/12/2026)", () => {
  // A hostile page sets 100 000 glyphs on one baseline, cut into runs of « a b »: each run scanned the whole band, a
  // quadratic cost. Past the caller's cap the window abstains: no glyph, the run keeps its text.
  it("a band holding more glyphs than the cap gives no glyph", () => {
    const band = Array.from({ length: 30 }, (_, index) => glyph("a", 10 * index));
    expect(findRunGlyphs(RUN, sortByBaseline(band), { ...START_WINDOW, maxBandGlyphs: 20 })).toEqual([]);
  });

  it("counter-proof: under the cap the run's glyphs come back", () => {
    const band = Array.from({ length: 30 }, (_, index) => glyph("a", 10 * index));
    expect(findRunGlyphs(RUN, sortByBaseline(band), { ...START_WINDOW, maxBandGlyphs: 40 }).length).toBeGreaterThan(0);
  });
});
