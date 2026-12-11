/** The cost of looking for a caption on a hostile page: one run per glyph, a column of text under a narrow image. */
import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { findCaption } from "./pdf-captions";
import type { PdfTextRun } from "../extractor/pdf-source";

const toBlocks = (segment: PdfTextRun[][]): IRBlock[] =>
  segment.map((line) => ({ kind: "paragraph", inlines: [{ text: line.map((run) => run.text).join("") }] }));

describe("findCaption on a page set one glyph per run", () => {
  it("widens 60 lines of 1 000 glyphs, in scrambled order, under a 50 pt image in under 1.5 s, full suite running alongside (review of 07/12/2026)", () => {
    // 0.2 s alone. Failure value: 2.8 s alone (the widening re-scanned every neighbour of the line for each run it
    // added, with a linear membership test inside: cubic in the line's runs, 0.16 s at 300 glyphs a line, 5.8 s at
    // 1 200). Kept at 1 000 so its own load does not starve the suite's other timing tests (`pdf-page-copy`).
    const glyphs: PdfTextRun[] = [];
    for (let line = 0; line < 60; line += 1)
      for (let glyph = 0; glyph < 1000; glyph += 1)
        glyphs.push({
          text: "e",
          x: 50 + ((glyph * 137) % 1000) * 0.5,
          y: 690 - line * 12,
          width: 1.6,
          height: 10,
          fontSize: 10,
          fontId: "body",
        } as PdfTextRun);
    const anchor = { top: 800, bottom: 700, xMin: 100, xMax: 150, blocks: [] };
    const started = performance.now();
    expect(findCaption(anchor, glyphs, Number.NEGATIVE_INFINITY, toBlocks)).toHaveLength(60);
    expect(performance.now() - started).toBeLessThan(1500);
  });
});
