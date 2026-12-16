/**
 * A HEADER ROW SET ABOVE THE TABLE'S FIRST RULE. Word table styles with banded rows draw no fill and no rule above the
 * header, only a rule under it (07-gba p7): the vector grid starts at that rule and the header came out as a paragraph
 * before the table. This adds that row to the grid when two readings agree:
 *
 * - each word of the line (or of the few lines) just above the top boundary sits inside ONE column of the grid, crossing
 *   no column boundary — a caption or a paragraph line crosses one;
 * - together they put a word in EVERY column of the grid — a short caption (« Table 1 ») fills one column.
 *
 * The lines are taken upward from the top boundary while they keep the first condition and stay within one line height
 * of each other; the block must start within the first row's height of the boundary. Anything else abstains: the
 * header stays a paragraph before the table, all words kept.
 * Written limit (16/12/2026): a header that names one column only reads as a short caption (« Table 1 ») and stays out:
 * 16 p8, « Total » over the label column of « Tableau 5 », and p12; it is published as a bold paragraph above the table.
 *
 * Not here: the merges of the new row (`tables/detect/merged-cells.ts` reads it as unpainted when the table's outer borders are drawn
 * elsewhere), nor the grid itself (`tables/detect/vector-grid.ts`). Pure: a grid and fragments in, a grid out.
 * Called by: `./grid-refinements.ts`.
 */
import { computeMaximum, computeMinimum } from "../../util";
import { groupFragmentsIntoVisualLines } from "../detect/fragment-cells";
import type { Fragment, TableGrid } from "doc-ir/internal";
import { SAME_LINE_PT } from "../rules";

/** The top of a fragment. */
const topOf = (fragment: Fragment): number => fragment.y + fragment.height;

/** The column whose band holds the whole fragment (shrunk by `SAME_LINE_PT`), or `undefined` if it crosses a boundary
 *  or lies outside the grid. */
function columnHolding(fragment: Fragment, columns: readonly number[]): number | undefined {
  const left = fragment.x + SAME_LINE_PT;
  const right = fragment.x + fragment.width - SAME_LINE_PT;
  for (let column = 0; column + 1 < columns.length; column++) {
    if (left >= columns[column]! - SAME_LINE_PT && right <= columns[column + 1]! + SAME_LINE_PT) return column;
  }
  return undefined;
}

/** The grid with the header row above its first rule, when the text there reads as one; else the grid unchanged. */
export function withHeaderRowAbove(
  grid: TableGrid,
  fragments: readonly Fragment[],
  others: readonly TableGrid[] = [],
): TableGrid {
  const { rowBoundaries, colBoundaries } = grid;
  if (rowBoundaries.length < 2 || colBoundaries.length < 3) return grid;
  const top = rowBoundaries[0]!;
  const firstRowHeight = top - rowBoundaries[1]!;
  const left = colBoundaries[0]!;
  const right = colBoundaries[colBoundaries.length - 1]!;
  // The same columns below: every column already holds text in the grid's own rows (a band with no text is no table
  // whose header this could be, 05 p10).
  const bottom = rowBoundaries[rowBoundaries.length - 1]!;
  const bodyColumns = new Set(
    fragments
      .filter((fragment) => fragment.text.trim().length > 0)
      .filter((fragment) => {
        const centre = fragment.y + fragment.height / 2;
        return centre < top && centre > bottom;
      })
      .map((fragment) => columnHolding(fragment, colBoundaries)),
  );
  if (colBoundaries.slice(1).some((_, column) => !bodyColumns.has(column))) return grid;
  // Never into another grid: the lowest bottom of a grid above that shares abscissas is a ceiling (06 p112, where the
  // header of one table is the last row of the one above, published twice).
  const ceiling = Math.min(
    Infinity,
    ...others
      .filter((other) => other !== grid)
      .filter((other) => other.colBoundaries[0]! < right && other.colBoundaries[other.colBoundaries.length - 1]! > left)
      .map((other) => other.rowBoundaries[other.rowBoundaries.length - 1]!)
      .filter((otherBottom) => otherBottom >= top - SAME_LINE_PT),
  );
  const above = fragments.filter(
    (fragment) =>
      fragment.text.trim().length > 0 &&
      fragment.y >= top - SAME_LINE_PT &&
      topOf(fragment) <= ceiling &&
      fragment.x + fragment.width > left &&
      fragment.x < right,
  );
  // Nearest line first.
  const lines = groupFragmentsIntoVisualLines(above).sort(
    (a, b) => computeMinimum(a, (f) => f.y) - computeMinimum(b, (f) => f.y),
  );
  const filled = new Set<number>();
  let reach = top;
  let blockTop: number | undefined;
  let blockBottom = top;
  let nextAbove: number | undefined;
  for (const line of lines) {
    const words = line.filter((fragment) => fragment.text.trim().length > 0);
    const bottom = computeMinimum(words, (fragment) => fragment.y);
    const height = computeMaximum(words, (fragment) => fragment.height);
    const columns = words.map((fragment) => columnHolding(fragment, colBoundaries));
    const isInColumns = columns.every((column) => column !== undefined);
    const isClose = bottom - reach <= (blockTop === undefined ? firstRowHeight : height);
    if (!isInColumns || !isClose) {
      nextAbove = bottom;
      break;
    }
    for (const column of columns) filled.add(column);
    if (blockTop === undefined) blockBottom = bottom;
    blockTop = Math.max(blockTop ?? bottom, computeMaximum(words, topOf));
    reach = blockTop;
  }
  if (blockTop === undefined || filled.size < colBoundaries.length - 1) return grid;
  // The new boundary: as far above the block as the block is above the old one, never past halfway to the next line.
  const margin = blockBottom - top;
  const limit = Math.min(nextAbove ?? Infinity, ceiling);
  const room = limit === Infinity ? margin : Math.min(margin, (limit - blockTop) / 2);
  return { rowBoundaries: [blockTop + Math.max(room, 0), ...rowBoundaries], colBoundaries: [...colBoundaries] };
}

/** The page turned upside down: what lies under the grid lies above it. */
const flipGrid = (grid: TableGrid): TableGrid => ({
  rowBoundaries: grid.rowBoundaries.map((boundary) => -boundary).reverse(),
  colBoundaries: [...grid.colBoundaries],
});
const flipFragment = (fragment: Fragment): Fragment => ({ ...fragment, y: -(fragment.y + fragment.height) });

/**
 * The grid with a LAST ROW under its last boundary, read by the same two readings on the page turned upside down: a
 * banded table ending on a white row has no border under it (osfi p10, « Astérisque * »). Called for banded tables only
 * (`./grid-refinements.ts`): elsewhere a table's last rule closes it.
 */
export function withRowBelow(
  grid: TableGrid,
  fragments: readonly Fragment[],
  others: readonly TableGrid[] = [],
): TableGrid {
  const turned = withHeaderRowAbove(flipGrid(grid), fragments.map(flipFragment), others.map(flipGrid));
  return turned.rowBoundaries.length === grid.rowBoundaries.length ? grid : flipGrid(turned);
}
