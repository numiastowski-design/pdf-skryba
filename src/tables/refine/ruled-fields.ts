/**
 * THE BLANKS OF A RULED FORM, where no stroke draws their column (17/12/2026). Two layouts, each read on the ink AND the
 * text, both fed to the family « fill-in form » (`../families/fill-in-form.ts`), which publishes the form as a table with
 * its column of blanks:
 *
 * 1. LINES TO WRITE ON (`withRuledFields`; sample_2653, sample_2666, sample_5233 p1). A box of labels, one per row,
 *    whose row rules start at ONE x past the labels and run to the box's right border; no vertical stroke there. The
 *    vote sees one column and the box was published as paragraphs, the lines lost. Two readings must agree:
 *    - THE INK: `MIN_FIELDS` inner row rules or more, all starting at one x (`SAME_POSITION_PT`) inside the box, all
 *      ending on its right border; no vertical stroke at that x inside the box;
 *    - THE TEXT: every row holds a word, and none reaches past that x.
 *    The column is then set at that x, and every cell stands alone (`ruledFieldsMerge`): the merges read the strokes,
 *    and here the missing ones are the blanks' own layout, not merged cells.
 * 2. A RULED ANSWER COLUMN AT THE FOOT OF A FRAME (`splitRuledBlanks`; 10-lpc p32). A frame of prose whose last rows a
 *    separator divides into a label and its blank (« Signed | ⎵ », « Print Name | ⎵ »…). The separator runs under part
 *    of the frame only; with no word on its right `./partial-separators.ts` rightly leaves it out (a gauge mark looks
 *    the same to it). Two readings:
 *    - THE INK: a thin vertical rule inside the frame from a row boundary down to its bottom one, each end on a rule
 *      that crosses the frame;
 *    - THE TEXT: in each of these rows, `MIN_FIELDS` or more, a word left of the rule and none right of it or across it.
 *    The frame is split there: its rows above stay one column (its prose, read as before), the rows below are a grid
 *    of two columns. The prose is not set in the form's table as a banner: a frame of clauses is no form's title.
 * Anything else abstains, the grid unchanged. No new threshold.
 * Not here: the family's condition (`../families/fill-in-form.ts`), the vote (`../detect/vector-grid.ts`).
 * Pure. Called by: `./grid-refinements.ts`, the detector (`../detect/pdf-table-detector.ts`, for the merges).
 */
import { buildMergeMap, type ClassifiedLine, type Fragment, type MergeMap, type TableGrid } from "doc-ir/internal";
import { MAX_SEPARATOR_THICKNESS, mergeCollinear, type MergedLine } from "../detect/vector-grid";
import { SAME_LINE_PT, SAME_POSITION_PT } from "../rules";

/** One row with a blank is a framed label, not a form: the family's own count (`../families/fill-in-form.ts`). */
const MIN_FIELDS = 2;

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_POSITION_PT;
const isThin = (line: ClassifiedLine): boolean => (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS;

/** The non-blank words whose centre lies between two row boundaries. */
const wordsInRow = (fragments: readonly Fragment[], above: number, below: number): Fragment[] =>
  fragments.filter((fragment) => {
    const centre = fragment.y + fragment.height / 2;
    return fragment.text.trim().length > 0 && centre < above && centre > below;
  });

/** Every row from boundary `first` to boundary `last` holds a word, and no word reaches past `x`. */
function labelsOnlyLeftOf(
  x: number,
  rowBoundaries: readonly number[],
  first: number,
  last: number,
  fragments: readonly Fragment[],
): boolean {
  for (let row = first; row < last; row++) {
    const words = wordsInRow(fragments, rowBoundaries[row]!, rowBoundaries[row + 1]!);
    if (words.length === 0 || words.some((word) => word.x + word.width - SAME_LINE_PT > x)) return false;
  }
  return true;
}

/** The x where a one-column grid's ruled lines to write on start, read on the ink alone (layout 1), or `undefined`. */
function fieldStartOf(rowBoundaries: readonly number[], left: number, right: number, lines: readonly ClassifiedLine[]) {
  const top = rowBoundaries[0]!;
  const bottom = rowBoundaries[rowBoundaries.length - 1]!;
  const inner = rowBoundaries.slice(1, -1);
  const starts = lines.flatMap((line) =>
    line.orientation === "horizontal" &&
    isThin(line) &&
    inner.some((boundary) => isNear(boundary, line.y)) &&
    isNear(line.xMax, right) &&
    line.xMin > left + SAME_POSITION_PT
      ? [line.xMin]
      : [],
  );
  const x = starts[0];
  if (x === undefined || starts.length < MIN_FIELDS || !starts.every((start) => isNear(start, x))) return undefined;
  const isDrawn = lines.some(
    (line) =>
      line.orientation === "vertical" && isNear(line.x, x) && line.yMax > bottom + SAME_POSITION_PT && line.yMin < top,
  );
  return isDrawn ? undefined : x;
}

/** Layout 1: the one-column grid with the column of its lines to write on, when ink and text agree; else unchanged. */
export function withRuledFields(
  grid: TableGrid,
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
): TableGrid {
  const { rowBoundaries, colBoundaries } = grid;
  if (colBoundaries.length !== 2) return grid;
  const [left, right] = colBoundaries as [number, number];
  const x = fieldStartOf(rowBoundaries, left, right, lines);
  if (x === undefined || !labelsOnlyLeftOf(x, rowBoundaries, 0, rowBoundaries.length - 1, fragments)) return grid;
  return { rowBoundaries, colBoundaries: [left, x, right] };
}

/** The merges of a grid of layout 1: none, every label and every blank its own cell; `undefined` for any other grid,
 *  whose merges are read on its strokes (`../detect/merged-cells.ts`). */
export function ruledFieldsMerge(grid: TableGrid, lines: readonly ClassifiedLine[]): MergeMap | undefined {
  const { rowBoundaries, colBoundaries } = grid;
  if (colBoundaries.length !== 3) return undefined;
  const x = fieldStartOf(rowBoundaries, colBoundaries[0]!, colBoundaries[2]!, lines);
  if (x === undefined || !isNear(x, colBoundaries[1]!)) return undefined;
  const rows = rowBoundaries.length - 1;
  return buildMergeMap(
    grid,
    Array.from({ length: rows }, () => [1, 1]),
    Array.from({ length: rows - 1 }, () => [false, false]),
  );
}

/** The thin rules of the page, merged as the vote merges them: a rule is painted cell by cell
 *  (`../detect/vector-grid.ts#mergeCollinear`, the verticals' uncrossed gaps cut). */
const thinRules = (lines: readonly ClassifiedLine[]): { verticals: MergedLine[]; horizontals: MergedLine[] } => {
  const thin = lines.filter(isThin);
  return {
    verticals: mergeCollinear(
      thin.flatMap((line) =>
        line.orientation === "vertical" ? [{ at: line.x, low: line.yMin, high: line.yMax, thickness: 0 }] : [],
      ),
      true,
    ),
    horizontals: mergeCollinear(
      thin.flatMap((line) =>
        line.orientation === "horizontal" ? [{ at: line.y, low: line.xMin, high: line.xMax, thickness: 0 }] : [],
      ),
    ),
  };
};

/** Layout 2: a one-column grid split above the ruled answer column at its foot, when ink and text agree; else the grid
 *  alone. */
export function splitRuledBlanks(
  grid: TableGrid,
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
): TableGrid[] {
  const { rowBoundaries, colBoundaries } = grid;
  if (colBoundaries.length !== 2) return [grid];
  const [left, right] = colBoundaries as [number, number];
  const last = rowBoundaries.length - 1;
  const { verticals, horizontals } = thinRules(lines);
  const crossesFrame = (y: number): boolean =>
    horizontals.some(
      (line) => isNear(line.at, y) && line.low <= left + SAME_POSITION_PT && line.high >= right - SAME_POSITION_PT,
    );
  for (const rule of verticals) {
    if (rule.at <= left + SAME_POSITION_PT || rule.at >= right - SAME_POSITION_PT) continue;
    const first = rowBoundaries.findIndex((boundary) => isNear(boundary, rule.high));
    if (first < 1 || last - first < MIN_FIELDS || !isNear(rowBoundaries[last]!, rule.low)) continue;
    if (!crossesFrame(rule.high) || !crossesFrame(rule.low)) continue;
    if (!labelsOnlyLeftOf(rule.at, rowBoundaries, first, last, fragments)) continue;
    return [
      { rowBoundaries: rowBoundaries.slice(0, first + 1), colBoundaries },
      { rowBoundaries: rowBoundaries.slice(first), colBoundaries: [left, rule.at, right] },
    ];
  }
  return [grid];
}
