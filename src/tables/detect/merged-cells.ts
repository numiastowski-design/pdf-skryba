/**
 * Which cells of a table are merged, read from the gaps in the separators, and how many top rows are the header
 * (`countHeaderRows`, the rows that carry `<th>`).
 * Not here: the grid itself (`./vector-grid.ts`, `./aligned-grid.ts`), the cell text (`tables/render/cell-text.ts`), nor the map built from spans that are
 * already known (`buildMergeMap`).
 *
 * THE SIGNAL. A merged cell leaves a GAP in the vertical separators, and nothing else leaves one. Read on a real
 * seven-column report card, separator by separator and band by band:
 *
 *       row           |  123  142  167  185  204  222
 *       L 0  707..689 |    .    .    X    X    X    .
 *       L 1..L11      |    .    .    .    .    .    .
 *
 * Three gaps on the only header row, exactly at the boundaries of the four sub-columns one header cell spans. Every
 * other row has its six separators. The `colspan` is READ in the document, never guessed.
 *
 * BOTH AXES ARE READ. The `colspan` comes from the gaps in the vertical separators (`detectColumnSpans`), the `rowspan`
 * from the gaps in the horizontal ones (`detectRowMerges`). A boundary with no horizontal stroke at all is no evidence
 * and merges nothing.
 *
 * Pure: numbers in, a structure out, no I/O, no clock, no randomness, inputs never mutated; the extractor turns the map
 * into cells.
 * Called by: `../render/pdf-table-render.ts`, and the detector through `../index.ts`.
 */

import type { ClassifiedLine, MergeMap, TableGrid } from "doc-ir/internal";
import { measureUnionLength } from "./intervals";
import { buildMergeMap } from "doc-ir/internal";
import { splitByOrientation } from "doc-ir/internal";
import { RULE_MAX_THICKNESS_PT, SAME_POSITION_PT } from "../rules";
import { MIN_COVERAGE } from "./rules";

/** The share of a band's height a separator must cover to count as drawn. A stroke that covers only a bit of it (the
 *  rest of a neighbouring border, a decorative mark) separates nothing: the question is « does this stroke really
 *  cross », not « does this stroke exist somewhere ». */
const MIN_BAND_COVERAGE = MIN_COVERAGE;

/** Two abscissas closer than this many points are the same boundary. */
const SAME_POSITION_TOLERANCE = SAME_POSITION_PT;

/**
 * For each row of the grid, the `colspan` of its cells, in order.
 *
 * Their sum is always the number of columns of the grid: a row with no merge gives `[1, 1, 1, …]`, a fully merged
 * row gives `[n]`.
 */
export function detectColumnSpans(lines: readonly ClassifiedLine[], grid: TableGrid): number[][] {
  const { verticals } = splitByOrientation(lines);
  const { rowBoundaries, colBoundaries } = grid;
  const columnCount = colBoundaries.length - 1;
  if (columnCount < 1) return [];

  const spans: number[][] = [];
  for (let row = 0; row + 1 < rowBoundaries.length; row++) {
    const top = rowBoundaries[row]!;
    const bottom = rowBoundaries[row + 1]!;
    const height = top - bottom;

    /** Does the inner separator at abscissa `position` cross this band? The segments of one abscissa are UNITED
     *  before being measured: a stroke is commonly drawn cell by cell, and measuring one segment alone would miss a
     *  separator that is fully drawn. */
    const isSeparatorDrawn = (position: number): boolean => {
      if (height <= 0) return false;
      // The UNION of the overlaps, never their SUM: a document that REPAINTS its strokes would count two stacked
      // segments twice, and a separator covering half a band would pass the threshold, so that no merge is detected.
      const coveredLength = measureUnionLength(
        verticals
          .filter((vertical) => Math.abs(vertical.x - position) <= SAME_POSITION_TOLERANCE)
          .map((vertical) => [Math.max(vertical.yMin, bottom), Math.min(vertical.yMax, top)] as const)
          .filter(([low, high]) => high > low),
      );
      return coveredLength / height >= MIN_BAND_COVERAGE;
    };

    // AN UNPAINTED BAND IS NO EVIDENCE. A merge leaves a gap BETWEEN drawn borders; it never erases the table's outer
    // border. When BOTH outer borders are drawn in other bands but not in this one, the band is simply not painted: the
    // white row of a banded table, whose shaded neighbours give a fill edge at every boundary (07-gba p7: « model »,
    // « GPT4 », « GPT4 », « Llama 3 » read as one cell spanning three). Such a band merges nothing. One missing side
    // is no proof: a producer may leave the left border out along a column (10-pco p12, rows whose merges are right).
    // A table with no outer border anywhere keeps reading its inner gaps.
    const isDrawnElsewhere = (position: number): boolean =>
      verticals.some(
        (vertical) =>
          Math.abs(vertical.x - position) <= SAME_POSITION_TOLERANCE && (vertical.yMax > top || vertical.yMin < bottom),
      );
    const outerBorders = [colBoundaries[0]!, colBoundaries[columnCount]!];
    if (outerBorders.every((position) => isDrawnElsewhere(position) && !isSeparatorDrawn(position))) {
      spans.push(Array.from({ length: columnCount }, () => 1));
      continue;
    }
    const rowSpans: number[] = [];
    let currentSpan = 1;
    for (let separator = 1; separator < columnCount; separator++) {
      if (isSeparatorDrawn(colBoundaries[separator]!)) {
        rowSpans.push(currentSpan);
        // eslint-disable-next-line sonarjs/no-redundant-assignments -- false positive: currentSpan is read by the next iteration
        currentSpan = 1;
      } else {
        currentSpan += 1;
      }
    }
    rowSpans.push(currentSpan);
    spans.push(rowSpans);
  }
  return spans;
}

/**
 * The merge map of the grid, the contract everything downstream consumes.
 *
 * It carries both axes: the `colspan` of each row (`detectColumnSpans`) and the vertical merges (`detectRowMerges`);
 * a cell grows downward only while every column it spans is merged downward (`buildMergeMap`).
 */
export function detectMergedCells(lines: readonly ClassifiedLine[], grid: TableGrid): MergeMap {
  return buildMergeMap(grid, detectColumnSpans(lines, grid), detectRowMerges(lines, grid));
}

/**
 * The symmetric signal: which cells are merged with the one below.
 *
 * `mergedDown[row][column]` is `true` when the boundary between `row` and `row + 1` DOES NOT CROSS `column`. A
 * horizontal that stops says that the cells it does not cross are merged vertically, as a gap in the vertical
 * separators says for the `colspan`, on the other axis.
 *
 * The array has ONE ROW LESS than the grid: the last boundary is the bottom of the table, and nothing there is merged
 * with anything.
 *
 * The same measure as for the columns: the UNION of the overlaps, never their sum.
 */
function detectRowMerges(lines: readonly ClassifiedLine[], grid: TableGrid): boolean[][] {
  const { horizontals } = splitByOrientation(lines);
  const { rowBoundaries, colBoundaries } = grid;
  const rowCount = rowBoundaries.length - 1;
  const columnCount = colBoundaries.length - 1;
  if (rowCount < 2 || columnCount < 1) return [];

  const merges: boolean[][] = [];
  for (let row = 0; row + 1 < rowCount; row++) {
    const boundary = rowBoundaries[row + 1]!;
    const strokesAtBoundary = horizontals.filter(
      (horizontal) => Math.abs(horizontal.y - boundary) <= SAME_POSITION_TOLERANCE,
    );
    // No stroke at all at this boundary is an absence of evidence, not a merge. A grid built by ALIGNMENT has no
    // horizontal, and concluding « everything is merged » would turn a borderless table into one giant cell. The
    // signal is the gap in a stroke that exists, never the absence of a stroke.
    if (strokesAtBoundary.length === 0) {
      merges.push(Array.from({ length: columnCount }, () => false));
      continue;
    }
    // A RULED BOUNDARY IS READ ON ITS RULES. When thin rules draw this boundary somewhere, a fill's edge counts only
    // when it reaches both rules of its column (a cell's shading): an edge set in from them is a text highlight or a
    // shading strip (282-dsfa p5, 17/12/2026: the highlight under « [wie ist es … wie ist » covered 94 % of the merged
    // « Begründung » cell, which was cut row by row). Starting value to calibrate (`SAME_POSITION_TOLERANCE`): full-cell
    // fills end 0.1 to 0.3 pt from their rules, highlights and Word's strips 5.4 to 12 pt. A boundary drawn by fills
    // alone keeps reading them (a table ruled by its shading).
    const isRuled = strokesAtBoundary.some((stroke) => (stroke.thickness ?? 0) <= RULE_MAX_THICKNESS_PT);
    const rowMerges: boolean[] = [];
    for (let column = 0; column < columnCount; column++) {
      const left = colBoundaries[column]!;
      const right = colBoundaries[column + 1]!;
      const width = right - left;
      if (width <= 0) {
        rowMerges.push(false);
        continue;
      }
      const isEvidence = (stroke: (typeof strokesAtBoundary)[number]): boolean =>
        !isRuled ||
        (stroke.thickness ?? 0) <= RULE_MAX_THICKNESS_PT ||
        (stroke.xMin <= left + SAME_POSITION_TOLERANCE && stroke.xMax >= right - SAME_POSITION_TOLERANCE);
      const coveredLength = measureUnionLength(
        strokesAtBoundary
          .filter(isEvidence)
          .map((horizontal) => [Math.max(horizontal.xMin, left), Math.min(horizontal.xMax, right)] as const)
          .filter(([low, high]) => high > low),
      );
      rowMerges.push(coveredLength / width < MIN_BAND_COVERAGE);
    }
    merges.push(rowMerges);
  }
  return merges;
}

/**
 * The height of the header block, READ in the merge.
 *
 * A cell of the first row that SPANS the next one describes a two-level header: some labels cover both rows while
 * another sits above its sub-columns. The header block is as tall as the largest of these merges.
 *
 * With no vertical merge the value is 1: the first row is the header.
 */
export function countHeaderRows(merge: MergeMap | undefined): number {
  return Math.max(1, ...(merge?.cells ?? []).filter((cell) => cell.row === 0).map((cell) => cell.rowspan));
}
