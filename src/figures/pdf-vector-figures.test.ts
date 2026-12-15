/** `withoutFigureGrids`: a grid whose every word a figure draws is that figure's own lines, not a table; the table stage
 *  reads it no more, so its words are not published a second time below the figure's picture (06-sshrcs p89, the trend
 *  chart's « 0% »). */
import { describe, expect, it } from "vitest";

import type { TableGrid } from "../layout";
import { withoutFigureGrids } from "./pdf-vector-figures";

const run = (text: string, x: number, y: number) => ({ text, x, y, width: 12, height: 8 });
/** A grid over the chart's x axis on 06-sshrcs p89, and the chart's « 0% » label inside it. */
const grid: TableGrid = { colBoundaries: [72, 444.5], rowBoundaries: [340, 320] };
const zero = run("0%", 83.59, 329.95);

describe("withoutFigureGrids", () => {
  it("leaves out a grid whose every word a figure draws", () => {
    // Failure value: the grid kept, its « 0% » rendered from the page's glyphs as a paragraph below the chart.
    expect(withoutFigureGrids([{ grid }], [zero], [])).toEqual([]);
  });

  it("keeps a grid holding a word no figure draws, and a grid with no word at all", () => {
    const prose = run("Total", 200, 329);
    expect(withoutFigureGrids([{ grid }], [zero, prose], [prose])).toHaveLength(1);
    expect(withoutFigureGrids([{ grid }], [run("Total", 200, 700)], [])).toHaveLength(1);
    // A blank run is no word.
    expect(withoutFigureGrids([{ grid }], [zero, run(" ", 200, 329)], [run(" ", 200, 329)])).toEqual([]);
  });

  it("no figure run on the page: the same array comes back", () => {
    const regions = [{ grid }];
    expect(withoutFigureGrids(regions, [zero], [zero])).toBe(regions);
    expect(withoutFigureGrids(undefined, [zero], [])).toBeUndefined();
  });
});
