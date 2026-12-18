/** The bounds of the grid refinements against a hostile page (18/12/2026): counted on the reads, never on a clock. */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import type { PaintedBox } from "../detect/hidden-repaints";
import { withPartialSeparators } from "./partial-separators";
import { withoutHighlightRows } from "./highlight-rows";

const horizontal = (y: number): ClassifiedLine => ({ orientation: "horizontal", y, xMin: 0, xMax: 500, thickness: 1 });

describe("the refinements of a grid are bounded", () => {
  it("🔴 a highlight edge is not looked for in a grid of too many rows and fills: the grid is left as it is", () => {
    const rowBoundaries = Array.from({ length: 2_500 }, (_, index) => 100_000 - index * 5);
    const grid: TableGrid = { rowBoundaries, colBoundaries: [0, 250, 500] };
    const fills = Array.from({ length: 2_500 }, (): PaintedBox => ({
      color: "#ffff00",
      xMin: 10,
      xMax: 20,
      yMin: rowBoundaries[2]!,
      yMax: rowBoundaries[1]!,
    }));
    const word = { text: "a", x: 10, y: rowBoundaries[2]! + 1, width: 10, height: 2, fontSize: 8 } as Fragment;
    const lines = [horizontal(rowBoundaries[0]!), horizontal(rowBoundaries.at(-1)!)];
    expect(withoutHighlightRows([grid], fills, [word], lines)[0]).toBe(grid);
    // The same highlight in a small grid is dropped.
    const small = { ...grid, rowBoundaries: [...rowBoundaries.slice(0, 4), rowBoundaries.at(-1)!] };
    expect(withoutHighlightRows([small], fills.slice(0, 2), [word], lines)[0]!.rowBoundaries.length).toBeLessThan(5);
  });

  it("🔴 the words are sorted into rows once, whatever the number of separators", () => {
    let reads = 0;
    const rowBoundaries = Array.from({ length: 21 }, (_, index) => 200 - index * 10);
    const words = Array.from({ length: 40 }, (_, index) => {
      const y = 1 + 10 * (index >> 1);
      return {
        get text() {
          reads += 1;
          return "a";
        },
        x: index % 2 === 0 ? 5 : 480,
        y,
        width: 5,
        height: 5,
        fontSize: 5,
      } as Fragment;
    });
    const verticals = Array.from({ length: 50 }, (_, index): ClassifiedLine => ({
      orientation: "vertical",
      x: 20 + index * 9,
      yMin: 0,
      yMax: 200,
      thickness: 1,
    }));
    const lines = [...rowBoundaries.map(horizontal), ...verticals];
    const refined = withPartialSeparators({ rowBoundaries, colBoundaries: [0, 500] }, lines, words);
    expect(refined.colBoundaries).toHaveLength(52);
    expect(reads).toBe(40);
  });
});
