/**
 * THE READING BY CELLS (17/12/2026): a drawing in a table cell, published as a picture in that cell (30-Bulletin p1: the
 * level bars of the « Niveau atteint » column). The table publishes a cell's words, never its drawing.
 *
 * Each cell of the page's detected tables (`tables`, their lines) is read apart: its solid plain fills, which a family of
 * bars in a cell must hold (`./families/cell-bars.ts`). The figure's box is the bar's: the picture lands in its cell as
 * any picture does (`page-plan/`, the table's own placement of pictures). Pure.
 */
import { cellBarFactsOf, cellBarFamilyOf } from "./families";
import type { CellGrid } from "./figure-frames";
import { centreIn, runBox, union, type Box } from "./figure-geometry";
import type { FigureMark, FigureRun, VectorFigure } from "./vector-figures";

/** Bounds against a hostile page: past this many cells or fills, no bar is read. */
const MAX_CELLS = 2_000;
const MAX_FILLS = 2_000;

/** A plain fill drawn: one closed shape, no curve, at most five points (four corners and the close). */
const isPlainFill = (mark: FigureMark): boolean =>
  mark.kind === "fill" &&
  mark.hasCurves !== true &&
  mark.isCurved !== true &&
  mark.gradient === undefined &&
  mark.shapes?.length === 1 &&
  mark.shapes[0]!.length <= 5;

/** The cells of a grid, each a box. */
function cellsOf(grid: CellGrid): Box[] {
  const xs = [...grid.colBoundaries].sort((a, b) => a - b);
  const ys = [...grid.rowBoundaries].sort((a, b) => a - b);
  const cells: Box[] = [];
  for (let col = 1; col < xs.length; col += 1)
    for (let row = 1; row < ys.length; row += 1)
      cells.push({ xMin: xs[col - 1]!, xMax: xs[col]!, yMin: ys[row - 1]!, yMax: ys[row]! });
  return cells;
}

/** The bars drawn in the cells of the page's tables, one figure per cell. */
export function findCellBars<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  tables: readonly CellGrid[],
): VectorFigure<R>[] {
  const fills = marks.filter(isPlainFill);
  if (fills.length === 0 || fills.length > MAX_FILLS) return [];
  const cells = tables.flatMap(cellsOf);
  if (cells.length > MAX_CELLS) return [];
  const inked = runs.filter((run) => run.text.trim() !== "");
  const figures: VectorFigure<R>[] = [];
  for (const cell of cells) {
    const inside = fills.filter(
      (fill) => fill.xMin >= cell.xMin && fill.xMax <= cell.xMax && fill.yMin >= cell.yMin && fill.yMax <= cell.yMax,
    );
    if (inside.length === 0) continue;
    const words = inked.filter((run) => centreIn(runBox(run), cell)).length;
    if (cellBarFamilyOf(cellBarFactsOf(inside, cell.xMax - cell.xMin, words)) === undefined) continue;
    figures.push({ box: union(inside), runs: [], marks: inside, frames: [] });
  }
  return figures;
}
