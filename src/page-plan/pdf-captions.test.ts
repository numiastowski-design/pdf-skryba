/** The cost of looking for a caption on a hostile page: one run per glyph, a column of text under a narrow image. */
import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { findCaption } from "./pdf-captions";
import type { PdfTextRun } from "../extractor/pdf-source";
import { growthOverFourfoldSize, MAX_LINEAR_GROWTH_OVER_FOURFOLD } from "../growth.test.support";

const toBlocks = (segment: PdfTextRun[][]): IRBlock[] =>
  segment.map((line) => ({ kind: "paragraph", inlines: [{ text: line.map((run) => run.text).join("") }] }));

const LINES = 60;

/** 60 lines of `glyphsPerLine` one-glyph runs, 0.5 pt apart, in scrambled order (137 is prime to both sizes used). */
const hostilePage = (glyphsPerLine: number): PdfTextRun[] => {
  const glyphs: PdfTextRun[] = [];
  for (let line = 0; line < LINES; line += 1)
    for (let glyph = 0; glyph < glyphsPerLine; glyph += 1)
      glyphs.push({
        text: "e",
        x: 50 + ((glyph * 137) % glyphsPerLine) * 0.5,
        y: 690 - line * 12,
        width: 1.6,
        height: 10,
        fontSize: 10,
        fontId: "body",
      } as PdfTextRun);
  return glyphs;
};

const anchor = { top: 800, bottom: 700, xMin: 100, xMax: 150, blocks: [] };

describe("findCaption on a page set one glyph per run", () => {
  it("widens 60 scrambled lines under a 50 pt image in time linear in the line's glyphs (review of 07/12/2026)", () => {
    // Measured as growth from 250 to 1 000 glyphs a line, not as a time against a number: the 1.5 s limit it replaces
    // failed whenever the machine was busy (14/12/2026). Failure value: the widening re-scanned every neighbour of the
    // line for each run it added, with a linear membership test inside, cubic in the line's runs (0.16 s at 300
    // glyphs a line, 5.8 s at 1 200: ×36 for ×4).
    expect(findCaption(anchor, hostilePage(1000), Number.NEGATIVE_INFINITY, toBlocks)).toHaveLength(LINES);
    const growth = growthOverFourfoldSize(250, hostilePage, (glyphs) =>
      findCaption(anchor, glyphs, Number.NEGATIVE_INFINITY, toBlocks),
    );
    expect(growth).toBeLessThan(MAX_LINEAR_GROWTH_OVER_FOURFOLD);
  });
});
