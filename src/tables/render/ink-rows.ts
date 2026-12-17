/** THE CELLS OF A GRID WHOSE ROWS ARE LOWER THAN THEIR TEXT: the glyphs placed by their box, then, when a case family
 *  says so (`../families/rows-lower-than-text.ts`), by their ink. This file measures the family's facts and places the
 *  glyphs again. Called by: `./pdf-table-render.ts`. */
import type { CellAssignment, Fragment, MergeMap, TableGrid } from "doc-ir/internal";
import { assignFragmentsToCells } from "../detect/fragment-cells";
import type { RowRuling } from "../detect/row-ruling";
import { INK_SHARE, ROWS_LOWER_THAN_TEXT, type InkRowsFacts } from "../families/rows-lower-than-text";

const isText = (fragment: Fragment): boolean => fragment.text.trim().length > 0;

/** The row band of `y`, top down, or -1. */
function rowOf(y: number, rows: readonly number[]): number {
  for (let row = 0; row + 1 < rows.length; row += 1) if (y <= rows[row]! && y >= rows[row + 1]!) return row;
  return -1;
}

/** By how much of its size `glyph` passes the top of its row, or `Infinity` when it crosses anything else. */
function overflowShare(glyph: Fragment, grid: TableGrid): number {
  const { rowBoundaries: rows, colBoundaries: cols } = grid;
  const row = rowOf(glyph.y + glyph.height / 2, rows);
  const isInOneColumn = cols.some(
    (left, col) => col + 1 < cols.length && glyph.x >= left - 0.5 && glyph.x + glyph.width <= cols[col + 1]! + 0.5,
  );
  if (row < 0 || !isInOneColumn || glyph.height <= 0) return Infinity;
  const isBaselineInside = glyph.y >= rows[row + 1]! && glyph.y < rows[row]!;
  return isBaselineInside ? (glyph.y + glyph.height - rows[row]!) / glyph.height : Infinity;
}

/** The family's facts on `grid`, from the glyphs the box placement found crossing. */
function inkRowsFacts(grid: TableGrid, assigned: CellAssignment<Fragment>, ruling: RowRuling): InkRowsFacts {
  return {
    rows: grid.rowBoundaries.length - 1,
    ruledBoundaries: ruling.ruledBoundaries,
    rowsWithText: assigned.cells.filter((row) => row.some((cell) => cell.some(isText))).length,
    worstOverflowShare: assigned.ambiguous
      .filter(isText)
      .reduce((worst, glyph) => Math.max(worst, overflowShare(glyph, grid)), 0),
  };
}

/** The glyphs placed in `grid`'s cells by their box, or by their ink when the family applies: each glyph's box cut to
 *  `INK_SHARE` of its size for the placement, the glyphs themselves handed back unchanged. */
export function assignByInkWhenLow<T extends Fragment>(
  glyphs: readonly T[],
  grid: TableGrid,
  merge: MergeMap | undefined,
  ruling: RowRuling | undefined,
): CellAssignment<T> {
  const byBox = assignFragmentsToCells(glyphs, grid, merge);
  if (ruling === undefined || !byBox.ambiguous.some(isText) || byBox.outside.some(isText)) return byBox;
  if (!ROWS_LOWER_THAN_TEXT.applies(inkRowsFacts(grid, byBox, ruling))) return byBox;
  const original = new Map<Fragment, T>();
  const inked = glyphs.map((glyph) => {
    const ink = { ...glyph, height: glyph.height * INK_SHARE };
    original.set(ink, glyph);
    return ink;
  });
  const byInk = assignFragmentsToCells(inked, grid, merge);
  const back = (list: readonly Fragment[]): T[] => list.map((ink) => original.get(ink)!);
  return {
    cells: byInk.cells.map((row) => row.map(back)),
    ambiguous: back(byInk.ambiguous),
    outside: back(byInk.outside),
  };
}
