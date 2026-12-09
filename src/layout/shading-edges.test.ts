/** Word's cell shading edges folded onto the painted rule (`./shading-edges.ts`). Positions of report 19 p18 (Word,
 *  09/12/2026): rules at 66.5 and 121.7, shading strips from 72.0 to 116.4, the next cell's strips from 127.2. */
import { describe, expect, it } from "vitest";

import { foldGridShadingEdges, foldShadingEdges } from "./shading-edges";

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
