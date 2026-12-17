/** Word's cell shading edges folded onto the painted rule (`./shading-edges.ts`). Positions of report 19 p18 (Word,
 *  09/12/2026): rules at 66.5 and 121.7, shading strips from 72.0 to 116.4, the next cell's strips from 127.2. */
import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment } from "../../layout";
import { foldGridRowEdges, foldGridShadingEdges, foldShadingEdges } from "./shading-edges";

describe("foldShadingEdges", () => {
  it("folds the empty slivers a shading strip leaves beside each rule onto that rule", () => {
    const boundaries = [66.6, 72.0, 116.4, 122.0, 127.2, 251.1, 256.6, 261.9];
    const centres = [94, 190];
    expect(foldShadingEdges(boundaries, centres, [66.5, 121.7, 256.4])).toEqual([66.6, 122.0, 256.6]);
  });

  it("keeps a narrow column that holds text", () => {
    expect(foldShadingEdges([66.6, 72.0, 116.4], [69, 94], [66.5])).toEqual([66.6, 72.0, 116.4]);
  });

  it("keeps a chain with no rule in it: a table drawn by its shading alone", () => {
    expect(foldShadingEdges([66.6, 72.0, 116.4], [94], [])).toEqual([66.6, 72.0, 116.4]);
  });

  it("keeps a chain with two rules in it: an empty spacer column drawn between two rules", () => {
    expect(foldShadingEdges([60, 66.6, 72.0, 116.4], [94], [66.5, 72.0])).toEqual([60, 66.6, 72.0, 116.4]);
  });

  it("keeps a gap wider than a sliver, empty or not", () => {
    expect(foldShadingEdges([66.6, 90, 116.4], [100], [66.5])).toEqual([66.6, 90, 116.4]);
  });

  it("abstains when the fold would leave one column: a frame around the page is no table (10 p38)", () => {
    const grid = { colBoundaries: [72.1, 77.3, 517.7, 522.7], rowBoundaries: [742.2, 56.5] };
    const rules = [
      { orientation: "vertical" as const, x: 71.7, yMin: 56, yMax: 743, thickness: 0.5 },
      { orientation: "vertical" as const, x: 522.5, yMin: 56, yMax: 743, thickness: 0.5 },
    ];
    expect(foldGridShadingEdges(grid, rules, [300])).toEqual([72.1, 77.3, 517.7, 522.7]);
  });
});

// leeds p107 (Excel, 09/12/2026): rules at y 795.7 and 785.2 drawn one piece per cell, grey cell fills with a strip per
// text line whose edge (791.0) became a row boundary through « Completed », baseline 789.24, 4.56-pt text.
describe("foldGridRowEdges", () => {
  const rule = (y: number, xMin: number, xMax: number): ClassifiedLine => ({
    orientation: "horizontal",
    y,
    xMin,
    xMax,
    thickness: 0.48,
  });
  const word = (text: string, x: number, y: number): Fragment => ({ text, x, y, width: 24, height: 4.56 });
  const rules = [rule(795.7, 31, 55), rule(795.7, 56, 104), rule(785.2, 31, 55), rule(785.2, 56, 104)];
  const grid = { colBoundaries: [31, 55.5, 104.4], rowBoundaries: [795.6, 791.0, 785.5, 780.4, 775.0] };
  const words = [word("Completed", 68.4, 789.24), word("Completed", 68.4, 778.68)];

  it("drops a row boundary no rule backs and a letter crosses: a shading strip's edge", () => {
    // Failure value: the five boundaries kept, the table refused for letters straddling a row.
    expect(foldGridRowEdges(grid, [...rules, rule(774.7, 31, 104)], words).rowBoundaries).toEqual([
      795.6, 785.5, 775.0,
    ]);
  });

  it("keeps a row boundary no rule backs when no letter crosses it: a table ruled by its shading alone", () => {
    const between = [word("Completed", 68.4, 787), word("Completed", 68.4, 776.5)];
    expect(foldGridRowEdges(grid, rules, between).rowBoundaries).toEqual(grid.rowBoundaries);
  });

  it("keeps a row boundary on a rule even when a letter crosses it", () => {
    const crossing = [word("Completed", 68.4, 784.0)];
    expect(foldGridRowEdges(grid, rules, crossing).rowBoundaries).toContain(785.5);
  });

  it("drops the edge of an empty padding strip that fills a sliver beside a rule (282-dsfa p9, 17/12/2026)", () => {
    // Word shades each cell of the risk matrix with a 5.6-pt strip above and below its text; the strip's edge read as a
    // row boundary, and the matrix got empty rows. Rules at 341.7 and 319.0; the strip spans 319.1 to 324.7.
    // A fill reaches the grid as its edges, each carrying the fill's smaller side as its thickness.
    const stripEdge = (y: number): ClassifiedLine => ({
      orientation: "horizontal",
      y,
      xMin: 31,
      xMax: 104,
      thickness: 5.6,
    });
    const strip = [stripEdge(319.1), stripEdge(324.7)];
    const matrix = { colBoundaries: [31, 55.5, 104.4], rowBoundaries: [341.7, 324.8, 319.0, 296.2] };
    const ruled = [rule(341.7, 31, 104), rule(319.0, 31, 104), rule(296.2, 31, 104)];
    const text = [word("Gering", 40, 330.4)];
    // FAILS WITH (17/12/2026): expected [ 341.7, 324.8, 319, 296.2 ] to deeply equal [ 341.7, 319, 296.2 ]
    expect(foldGridRowEdges(matrix, [...ruled, ...strip], text).rowBoundaries).toEqual([341.7, 319.0, 296.2]);
    // The same sliver with no strip filling it, or with a word in it, stays a row.
    expect(foldGridRowEdges(matrix, ruled, text).rowBoundaries).toEqual(matrix.rowBoundaries);
    expect(foldGridRowEdges(matrix, [...ruled, ...strip], [...text, word("x", 40, 320)]).rowBoundaries).toEqual(
      matrix.rowBoundaries,
    );
  });

  it("never drops the outer boundaries", () => {
    const top = [word("Title", 40, 793.5)];
    expect(foldGridRowEdges({ ...grid, rowBoundaries: [795.6, 785.5] }, [], top).rowBoundaries).toEqual([795.6, 785.5]);
  });
});

describe("shading edges: bounded against a hostile page (review 10/12/2026)", () => {
  it("folds 5 000 boundaries among 50 000 word centres and 5 000 rules in a few milliseconds", () => {
    const boundaries = Array.from({ length: 5000 }, (_, i) => i * 10);
    const centres = Array.from({ length: 50_000 }, (_, i) => 100_000 + i);
    const rules = Array.from({ length: 5000 }, (_, i) => i * 10 + 3);
    const started = performance.now();
    const folded = foldShadingEdges(boundaries, centres, rules);
    // Failure value: every boundary against every centre, 250 million tests.
    expect(performance.now() - started).toBeLessThan(80);
    expect(folded).toHaveLength(5000);
  });

  it("drops row edges of a grid of 3 000 rows among 30 000 words in a few milliseconds", () => {
    const grid = { rowBoundaries: Array.from({ length: 3000 }, (_, i) => 30_000 - i * 10), colBoundaries: [0, 100] };
    const words = Array.from({ length: 30_000 }, (_, i) => ({ text: "w", x: 10, y: 50_000 + i, width: 5, height: 10 }));
    const lines = Array.from({ length: 3000 }, (_, i) => ({
      orientation: "horizontal" as const,
      y: 30_000 - i * 10 + 5,
      xMin: 0,
      xMax: 100,
      thickness: 0.5,
    }));
    const started = performance.now();
    foldGridRowEdges(grid, lines, words);
    // Failure value: every row against every line and word, 99 million tests.
    expect(performance.now() - started).toBeLessThan(300);
  });
});
