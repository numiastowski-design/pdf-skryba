/**
 * A tracked WORD read as a run of the page flow (sd-3764044 p2, 12/12/2026): PowerPoint writes « peut » and « être » as
 * runs of their own, letters 0.066 to 0.103 em apart, in a line set tight. The run builder's word gap (0.1 em) wrote
 * « p e ut » and « êtr e ». Geometry below is the document's, read glyph by glyph (height 10.6 pt).
 */

import { describe, expect, it } from "vitest";

import type { GlyphFragment } from "../extractor/glyph-positions";
import type { PdfTextRun } from "../extractor/pdf-source";
import { respaceLetterSpacedRuns } from "./pdf-letter-spacing";

const SIZE = 10.6;
const Y = 452.58;

const glyph = (text: string, x: number, width: number): GlyphFragment => ({
  text,
  x,
  y: Y,
  width,
  height: SIZE,
  matrix: { a: SIZE, b: 0, c: 0, d: SIZE, e: x, f: Y },
  runId: 0,
  isSpace: text === " ",
  paintCount: 1,
  isStroked: false,
});

const run = (text: string, x: number, end: number): PdfTextRun => ({
  text,
  x,
  y: Y,
  width: end - x,
  height: SIZE,
  fontSize: SIZE,
  matrix: { a: SIZE, b: 0, c: 0, d: SIZE, e: x, f: Y },
  fontId: undefined,
  weight: "normal",
  isRotated: false,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});

/** « … rendue peut être fixé », as painted. */
const LINE: GlyphFragment[] = [
  glyph("u", 308.29, 5.89),
  glyph("e", 313.89, 5.89),
  glyph("p", 323.92, 5.89),
  glyph("e", 330.91, 5.89),
  glyph("u", 337.89, 5.89),
  glyph("t", 344.48, 2.95),
  glyph("ê", 352.93, 5.89),
  glyph("t", 359.72, 2.95),
  glyph("r", 363.71, 3.53),
  glyph("e", 368.3, 5.89),
  glyph("f", 379.52, 2.8),
  glyph("i", 382.32, 2.21),
];

/** Words one after the other, `gap` points apart, letters touching, each word its own run. */
const tightRuns = (words: string[], gap: number): { runs: PdfTextRun[]; glyphs: GlyphFragment[] } => {
  const runs: PdfTextRun[] = [];
  const glyphs: GlyphFragment[] = [];
  let x = 100;
  for (const word of words) {
    const start = x;
    for (const ch of word) {
      glyphs.push({ ...glyph(ch, x, 5), y: 700, matrix: { a: 10, b: 0, c: 0, d: 10, e: x, f: 700 }, height: 10 });
      x += 5;
    }
    runs.push({ ...run(word, start, x), y: 700, height: 10, fontSize: 10 });
    x += gap;
  }
  return { runs, glyphs };
};

describe("respaceLetterSpacedRuns — a tracked word in a tight line", () => {
  it("evenly spaced letters bounded by wider gaps are one word: « p e ut » → « peut », « êtr e » → « être »", () => {
    const runs = [run("p e ut", 323.92, 347.43), run("êtr e", 352.93, 374.19)];
    expect(respaceLetterSpacedRuns(runs, LINE).map((r) => r.text)).toEqual(["peut", "être"]);
  });

  it("counter-proof: a run whose letters touch is left alone", () => {
    const { runs, glyphs } = tightRuns(["rendue", "fixé"], 5);
    expect(respaceLetterSpacedRuns(runs, glyphs)).toEqual(runs);
  });

  it("counter-proof: one-letter words in ONE run, set tight between touching letters, keep their spaces: « il y a nous »", () => {
    const { glyphs } = tightRuns(["il", "y", "a", "nous"], 1.06);
    const line = run("il y a nous", 100, glyphs.at(-1)!.x + 5);
    expect(respaceLetterSpacedRuns([{ ...line, y: 700, height: 10, fontSize: 10 }], glyphs)[0]!.text).toBe(
      "il y a nous",
    );
  });
});
