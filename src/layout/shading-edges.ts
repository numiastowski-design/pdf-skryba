/**
 * Word's CELL SHADING EDGES are no column boundaries. Word paints a shaded cell line by line, each strip set in from the
 * cell's rules by the cell padding (5.4 pt on report 19, 09/12/2026). The vector grid reads the strips' edges as
 * boundaries beside each rule, so a seven-column table reads 27 columns, most of them empty slivers, and the table is
 * refused: its text came out flat, the columns read across. Measured against the source Word (27 PDFs, 09/12/2026):
 * the pairs of words absent from the Word fell from 4 661 to 4 301, repaired 19 p15 p18, 10 p43-p45, 11 p23 p25, no page
 * worse, no word lost. Not repaired here: 11 p22 p24 p26, whose grid is clean but whose table is refused further on.
 *
 * The rule: consecutive gaps of at most `SHADING_SLIVER_MAX_PT` holding no fragment centre form a chain; a chain with
 * EXACTLY ONE boundary on a painted rule folds onto that boundary. A chain with no rule (a table drawn by its shading
 * alone) or with two (an empty spacer column between two rules) abstains. The kept boundary lies on a painted stroke, so
 * `./merged-cells.ts` still recognises it (the cap that holds `./straddled-boundaries.ts` at 4 pt does not apply).
 * Pure: numbers in, numbers out.
 */
import type { ClassifiedLine, TableGrid } from "./geometry";

/** The widest sliver a shading strip leaves beside a rule. Starting value to calibrate: slivers of 5.2 to 6.6 pt (Word's
 *  cell padding, report 19); the narrowest real column with text is 4.73 pt, kept by the fragment-centre guard. */
export const SHADING_SLIVER_MAX_PT = 8;
/** A boundary this close to a rule lies on it. Starting value to calibrate: 0.1 to 0.3 pt on report 19. */
const ON_RULE_PT = 1;

/** `boundaries` ascending; `rules`: the x of the thin vertical rules painted across the grid. */
export function foldShadingEdges(
  boundaries: readonly number[],
  fragmentCenters: readonly number[],
  rules: readonly number[],
): number[] {
  const isSliver = (i: number): boolean => {
    const low = boundaries[i]!;
    const high = boundaries[i + 1]!;
    return high - low <= SHADING_SLIVER_MAX_PT && !fragmentCenters.some((centre) => centre >= low && centre <= high);
  };
  const onRule = (x: number): boolean => rules.some((rule) => Math.abs(rule - x) <= ON_RULE_PT);
  const folded: number[] = [];
  let i = 0;
  while (i < boundaries.length) {
    let end = i;
    while (end + 1 < boundaries.length && isSliver(end)) end += 1;
    const chain = boundaries.slice(i, end + 1);
    const ruled = chain.filter(onRule);
    folded.push(...(chain.length > 1 && ruled.length === 1 ? ruled : chain));
    i = end + 1;
  }
  return folded;
}

/** A vertical line at most this thick is a painted RULE; the edges of a fill carry the fill's smaller side
 *  (`extractor/pdf-table-detector.ts#pathThickness`). Starting value to calibrate: rules of 0.5 pt, shading strips of
 *  8.6 pt and more (one text line high), report 19 (09/12/2026). */
const RULE_MAX_THICKNESS_PT = 3;

/** A grid's column boundaries with its shading edges folded, the rules read from the page's lines across its rows. */
export function foldGridShadingEdges(
  grid: TableGrid,
  lines: readonly ClassifiedLine[],
  fragmentCenters: readonly number[],
): number[] {
  const top = grid.rowBoundaries[0] ?? 0;
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1] ?? 0;
  const rules = lines.flatMap((line) =>
    line.orientation === "vertical" &&
    (line.thickness ?? 0) <= RULE_MAX_THICKNESS_PT &&
    line.yMax > Math.min(top, bottom) &&
    line.yMin < Math.max(top, bottom)
      ? [line.x]
      : [],
  );
  const folded = foldShadingEdges(grid.colBoundaries, fragmentCenters, rules);
  // One column left is a frame (a box around a page of prose, 10 p38-p40), not a table: the fold abstains rather than
  // hand the page a one-cell table it never had.
  return folded.length < 3 ? [...grid.colBoundaries] : folded;
}
