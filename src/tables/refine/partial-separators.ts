/**
 * A COLUMN SEPARATOR THAT RUNS UNDER PART OF THE TABLE ONLY. A Word table whose first rows are titles across its width
 * (18, a statistical report: « 3.5 Complexité », « 3.5.1 Pages pertinentes… ») paints its column separators only under
 * them, in the rows that have columns. Under the vote's admission share (`MIN_COVERAGE` of the extent,
 * `../detect/vector-grid.ts`, step 3) they were no boundary: the table had one column and was published as paragraphs, its
 * numbers run together (« 832 404 5 »), or a sub-column's value glued to its label (2.1, 12.1). Geometry alone could not
 * tell them from the gauge marks of a report card, an empty column in two rows (tried and set aside, step 3): the text
 * can. A painted rule becomes a column boundary when two readings agree:
 *
 * - THE INK: a rule (`MAX_SEPARATOR_THICKNESS`), inside the grid's columns, whose two ends each fall on a row boundary
 *   (`SAME_POSITION_PT`);
 * - THE TEXT: in every row it runs, a word on each side of it, between it and the neighbouring column boundaries, and no
 *   word across it. A label spanning several of these rows is ONE cell: where a rule draws the boundary between two rows
 *   on the other side only, the side it leaves open needs one word for the two (49-GrandSoissons p24, 18/12/2026:
 *   « Montant remboursé… » beside « en capital » over « en intérêts »; its word lies in one of the two rows).
 *
 * The rows it does not run get a merged cell across it: the merges read the missing stroke (`../detect/merged-cells.ts`).
 * Anything else abstains, the grid unchanged. No new threshold.
 *
 * Not here: the vote and its admission (`../detect/vector-grid.ts`), the merges. Pure: a grid, lines and fragments in, a
 * grid out. Called by: `./grid-refinements.ts`.
 */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { MAX_SEPARATOR_THICKNESS, mergeCollinear, type MergedLine } from "../detect/vector-grid";
import { lowerBound } from "../detect/intervals";
import { SAME_LINE_PT, SAME_POSITION_PT } from "../rules";

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_POSITION_PT;

/** What the separators of one grid ask again and again, read once (18/12/2026: asked per separator, 200 of them over 200
 *  rows and 5 000 words took 16 s). */
interface GridText {
  /** The inked words of each row, top down. */
  readonly words: readonly (readonly Fragment[])[];
  /** The horizontal rules at each row boundary. */
  readonly rules: readonly (readonly MergedLine[])[];
}

function readGridText(
  rowBoundaries: readonly number[],
  fragments: readonly Fragment[],
  horizontals: readonly MergedLine[],
): GridText {
  const words: Fragment[][] = rowBoundaries.slice(1).map(() => []);
  for (const fragment of fragments) {
    if (fragment.text.trim().length === 0) continue;
    const centre = fragment.y + fragment.height / 2;
    const below = lowerBound(rowBoundaries.length, (index) => rowBoundaries[index]! <= centre);
    // On a boundary, or outside the grid: in no row.
    if (below === 0 || below === rowBoundaries.length || rowBoundaries[below] === centre) continue;
    words[below - 1]!.push(fragment);
  }
  return { words, rules: rowBoundaries.map((y) => horizontals.filter((horizontal) => isNear(horizontal.at, y))) };
}

/** The index of the row boundary within `SAME_POSITION_PT` of `y`, or -1. */
const boundaryAt = (rowBoundaries: readonly number[], y: number): number =>
  rowBoundaries.findIndex((boundary) => isNear(boundary, y));

/** One side of a separator, between it and the neighbouring column boundary. */
interface Side {
  readonly low: number;
  readonly high: number;
}

/** Does one of a boundary's `rules` run over `side`, beyond a touch at its ends? */
const isRuledOver = (side: Side, rules: readonly MergedLine[]): boolean =>
  rules.some((rule) => Math.min(rule.high, side.high) - Math.max(rule.low, side.low) > SAME_POSITION_PT);

/** Does each cell of `side` hold a word, from row `topRow` to `bottomRow`? Rows are one cell where the rule between them
 *  runs over the `other` side only. */
function everyCellHasWord(side: Side, other: Side, topRow: number, bottomRow: number, text: GridText): boolean {
  let isFilled = false;
  for (let row = topRow; row < bottomRow; row++) {
    isFilled ||= text.words[row]!.some(
      (word) => word.x >= side.low - SAME_LINE_PT && word.x + word.width <= side.high + SAME_LINE_PT,
    );
    const below = text.rules[row + 1]!;
    if (row < bottomRow - 1 && !isRuledOver(side, below) && isRuledOver(other, below)) continue;
    if (!isFilled) return false;
    isFilled = false;
  }
  return true;
}

/** Does the rule at `x` hold a word on each side, in each cell from `topRow` to `bottomRow` (boundary indices, top down),
 *  and none across it? */
function textAgrees(
  x: number,
  topRow: number,
  bottomRow: number,
  colBoundaries: readonly number[],
  text: GridText,
): boolean {
  const left = { low: colBoundaries.filter((boundary) => boundary < x).at(-1)!, high: x };
  const right = { low: x, high: colBoundaries.find((boundary) => boundary > x)! };
  const isAcross = text.words
    .slice(topRow, bottomRow)
    .some((words) => words.some((word) => word.x + SAME_LINE_PT < x && word.x + word.width - SAME_LINE_PT > x));
  return (
    !isAcross &&
    everyCellHasWord(left, right, topRow, bottomRow, text) &&
    everyCellHasWord(right, left, topRow, bottomRow, text)
  );
}

/** The grid with the column separators that run under part of it only, when ink and text agree; else unchanged. */
export function withPartialSeparators(
  grid: TableGrid,
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
): TableGrid {
  const { rowBoundaries, colBoundaries } = grid;
  const left = colBoundaries[0]!;
  const right = colBoundaries[colBoundaries.length - 1]!;
  const top = rowBoundaries[0]!;
  const bottom = rowBoundaries[rowBoundaries.length - 1]!;
  // Merged as the vote merges them, over every thin line of the page: a border painted in pieces joins across a gap
  // another border crosses (`mergeCollinear`).
  const thin = lines.filter((line) => (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS);
  const verticals = mergeCollinear(
    thin.flatMap((line) =>
      line.orientation === "vertical"
        ? [{ at: line.x, low: line.yMin, high: line.yMax, thickness: line.thickness ?? 0 }]
        : [],
    ),
    true,
  );
  const horizontals = mergeCollinear(
    thin.flatMap((line) =>
      line.orientation === "horizontal"
        ? [{ at: line.y, low: line.xMin, high: line.xMax, thickness: line.thickness ?? 0 }]
        : [],
    ),
  );
  // The rule at each end crosses the whole grid: the separator divides rows of THIS grid, not of a table nested in it
  // (a form's frame around a bordered checklist, sample_2653 p1: its rules stop 8 pt inside the frame).
  const crossesGrid = (y: number): boolean =>
    horizontals.some(
      (horizontal) =>
        isNear(horizontal.at, y) &&
        horizontal.low <= left + SAME_POSITION_PT &&
        horizontal.high >= right - SAME_POSITION_PT,
    );
  let text: GridText | undefined;
  const added = verticals
    .filter((rule) => rule.at > left + SAME_POSITION_PT && rule.at < right - SAME_POSITION_PT)
    .filter((rule) => rule.high > bottom && rule.low < top)
    .filter((rule) => !colBoundaries.some((boundary) => isNear(boundary, rule.at)))
    .filter((rule) => {
      const topRow = boundaryAt(rowBoundaries, rule.high);
      const bottomRow = boundaryAt(rowBoundaries, rule.low);
      return (
        topRow >= 0 &&
        bottomRow > topRow &&
        crossesGrid(rule.high) &&
        crossesGrid(rule.low) &&
        textAgrees(
          rule.at,
          topRow,
          bottomRow,
          colBoundaries,
          (text ??= readGridText(rowBoundaries, fragments, horizontals)),
        )
      );
    })
    .map((rule) => rule.at);
  if (added.length === 0) return grid;
  const columns = [...colBoundaries, ...added].sort((a, b) => a - b);
  return { rowBoundaries: withLocalRows(rowBoundaries, columns, added, horizontals), colBoundaries: columns };
}

/** The row boundaries with the rules that run between a new separator and another column boundary only: the rows of
 *  the side a separator opens (10-lpc p31: four contact fields ruled one under the other, left of the address). The
 *  merges read the missing stroke on the other side (`../detect/merged-cells.ts`). The same two guards as the vote's
 *  local boundaries (`../detect/vector-grid.ts`, step 5): a rule, both ends on column boundaries. */
function withLocalRows(
  rowBoundaries: readonly number[],
  columns: readonly number[],
  added: readonly number[],
  horizontals: readonly MergedLine[],
): number[] {
  const top = rowBoundaries[0]!;
  const bottom = rowBoundaries[rowBoundaries.length - 1]!;
  const onColumn = (x: number, among: readonly number[]): boolean => among.some((column) => isNear(column, x));
  const local = horizontals
    .filter((horizontal) => horizontal.at < top - SAME_POSITION_PT && horizontal.at > bottom + SAME_POSITION_PT)
    .filter((horizontal) => !rowBoundaries.some((boundary) => isNear(boundary, horizontal.at)))
    .filter(
      (horizontal) =>
        onColumn(horizontal.low, columns) &&
        onColumn(horizontal.high, columns) &&
        (onColumn(horizontal.low, added) || onColumn(horizontal.high, added)),
    )
    .map((horizontal) => horizontal.at);
  return [...rowBoundaries, ...local].sort((a, b) => b - a);
}
