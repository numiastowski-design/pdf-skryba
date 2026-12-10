/** The grid a page only ALIGNS, with no border painted anywhere: where the columns start, which lines are the table,
 *  and where the boundaries fall between them.
 *  Not here: the grid the page draws (`./vector-grid.ts`), the placement of the fragments in the cells
 *  (`./fragment-cells.ts`), nor the prose-or-columns discriminant (`columns/column-discriminant.ts`).
 *  Called by: the detector (`extractor/pdf-table-detector.ts`), through `../index.ts`. */

import { computeMaximum } from "../../lib/extent";
import type { Fragment, TableGrid } from "doc-ir/internal";
import { CLUSTER_TOLERANCE, clusterGroups, MIN_BOUNDARIES } from "./position-clusters";

/** The borderless fallback, when no painted line is usable: a fragment's LEFT edge that recurs at about the same x
 *  across several different lines is read as a column start, the classic aligned table without borders. Two columns
 *  aligned over only two rows happen too easily by coincidence in ordinary prose. */
const MIN_ALIGNED_ROWS = 3;

/** The column starts of a borderless table: x clustering of the text fragments alone. `fragmentsByLine` holds one
 *  entry per visual line, already grouped by baseline, because a column is « the same x recurring across many
 *  LINES », not merely many fragments (several fragments of one table row already share a line).
 *
 *  Written limit: a right-aligned column is invisible here. Left edges are clustered within `CLUSTER_TOLERANCE`, and
 *  the amounts of an invoice share their right edge: the widest number, hence the total, starts further left and
 *  drops out of the column. Widening the tolerance is no fix: it would merge neighbouring columns.
 *
 *  Written limit: a RIGHT-ALIGNED block with ragged left edges is no column here. A letterhead of six lines, left
 *  edges at 400.9, 396.2, 279.9, 356, 362.8 and 416.8 pt and right edges all at 517 pt, on a page that paints no
 *  line: one alignment and no second column. Nothing tells it from right-aligned paragraphs, so it stays prose (the
 *  words are all kept).
 */
export function detectAlignedColumns(fragmentsByLine: readonly Fragment[][]): number[] | undefined {
  // Whitespace-only fragments are dropped first: a column is where text starts, not where a gap was represented.
  const textLines = fragmentsByLine.map((line) => line.filter((fragment) => fragment.text.trim().length > 0));
  const leftEdgesByLine = textLines.map((line) => line.map((fragment) => fragment.x));
  // A column recurs when its chained edges come from enough DIFFERENT lines (members carry their line index).
  const edges = leftEdgesByLine.flatMap((line, lineIndex) => line.map((x) => ({ x, lineIndex })));
  const recurring = clusterGroups(edges, (edge) => edge.x)
    .filter((group) => new Set(group.members.map((member) => member.lineIndex)).size >= MIN_ALIGNED_ROWS)
    .map((group) => group.center);
  if (recurring.length < MIN_BOUNDARIES) return undefined;
  return recurring.sort((a, b) => a - b);
}

/** A gap between two fragments of the SAME line wider than this multiple of the fragment's own height reads as two
 *  table cells, not word spacing: a space between words is nowhere near this wide relative to the font size. */
const LARGE_GAP_HEIGHT_RATIO = 3;
/** The number of DIFFERENT lines that must show such a gap: one line with two widely spaced words (a title and a page
 *  number, a label and a value) is common in prose and proves nothing on its own. */
const MIN_WEAK_SIGNAL_LINES = 2;

/** A page with no painted grid and no clean column alignment may still hold a table this detector cannot parse, and
 *  that case must stay visible (`no-grid`) rather than be skipped. Reporting it for every page without a grid would
 *  flag ordinary prose too and bury the signal. This is the gate: a much weaker bar than `detectAlignedColumns` (no
 *  need for the same x to recur, only unusually wide gaps between fragments on a few different lines). Present: worth
 *  reporting as `no-grid`, a table that is probably there but unparseable. Absent: this is text, nothing is reported. */
export function hasWeakTabularitySignal(fragmentsByLine: readonly Fragment[][]): boolean {
  let linesWithLargeGap = 0;
  for (const line of fragmentsByLine) {
    // Whitespace-only fragments are dropped before the gaps are measured: they represent a gap, they hold no text,
    // and the gap is read between the text fragments themselves.
    const textFragments = line.filter((fragment) => fragment.text.trim().length > 0);
    if (textFragments.length < 2) continue;
    const sorted = [...textFragments].sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < sorted.length; i++) {
      const gap = sorted[i + 1]!.x - (sorted[i]!.x + sorted[i]!.width);
      if (gap > sorted[i]!.height * LARGE_GAP_HEIGHT_RATIO) {
        linesWithLargeGap++;
        break;
      }
    }
  }
  return linesWithLargeGap >= MIN_WEAK_SIGNAL_LINES;
}

/** Which CONTIGUOUS run of visual lines is the borderless table, inside a page that may also hold prose before or
 *  after it (a title, a footer note). A line belongs when at least two of the column starts have a text fragment
 *  starting there. Prose lines before the first match and after the last are left out; a line strictly BETWEEN two
 *  matching lines that does not match itself (a blank spacer, a wrapped continuation) is included: a table is one
 *  contiguous visual block, not a set of scattered matching lines.
 *
 *  Written limit: the range is contiguous, so it absorbs what it spans. A two-column letterhead that shares the left
 *  margins of the table below starts the range, and the document's title between them enters the table untested.
 *  The vertical gaps between blocks would tell them apart; they are not read here. */
export function identifyAlignedTableLines(
  fragmentsByLine: readonly Fragment[][],
  columnStarts: readonly number[],
): { startLine: number; endLine: number } | undefined {
  const matchingLineIndices: number[] = [];
  fragmentsByLine.forEach((line, lineIndex) => {
    const textFragments = line.filter((fragment) => fragment.text.trim().length > 0);
    const matchedColumns = columnStarts.filter((x) =>
      textFragments.some((fragment) => Math.abs(fragment.x - x) <= CLUSTER_TOLERANCE),
    );
    if (matchedColumns.length >= 2) matchingLineIndices.push(lineIndex);
  });
  if (matchingLineIndices.length === 0) return undefined;
  return { startLine: matchingLineIndices[0]!, endLine: matchingLineIndices[matchingLineIndices.length - 1]! };
}

/** The `TableGrid` of a borderless table, from the column starts `detectAlignedColumns` found and the baselines of
 *  the lines in `identifyAlignedTableLines`'s range. There is no painted grid to read, so boundaries are the MIDPOINTS
 *  between consecutive lines and columns, with a margin of half a line height on the outer edges so that the
 *  outermost row and column are not clipped by their own boundary. */
export function buildGridFromAlignedRows(
  linesInRange: readonly Fragment[][],
  columnStarts: readonly number[],
): TableGrid | undefined {
  if (linesInRange.length === 0 || columnStarts.length < MIN_BOUNDARIES) return undefined;
  const textFragments = linesInRange.flat().filter((fragment) => fragment.text.trim().length > 0);
  if (textFragments.length === 0) return undefined;
  const typicalHeight = textFragments.reduce((sum, fragment) => sum + fragment.height, 0) / textFragments.length;

  const lineBaselines = linesInRange.map((line) => {
    const firstText = line.find((fragment) => fragment.text.trim().length > 0);
    return firstText?.y ?? line[0]!.y;
  });
  const rowBoundaries = [lineBaselines[0]! + typicalHeight / 2];
  for (let i = 1; i < lineBaselines.length; i++) rowBoundaries.push((lineBaselines[i - 1]! + lineBaselines[i]!) / 2);
  rowBoundaries.push(lineBaselines[lineBaselines.length - 1]! - typicalHeight / 2);

  const sortedColumnStarts = [...columnStarts].sort((a, b) => a - b);
  const colBoundaries = [sortedColumnStarts[0]! - typicalHeight / 2];
  for (let i = 1; i < sortedColumnStarts.length; i++)
    colBoundaries.push((sortedColumnStarts[i - 1]! + sortedColumnStarts[i]!) / 2);
  // The last column's right edge is bounded by no other column start, so it is read from the content itself: the
  // furthest right edge a fragment of that column reaches, plus the same margin, not a guessed page width.
  const lastColumnStart = sortedColumnStarts[sortedColumnStarts.length - 1]!;
  const rightEdges = textFragments
    .filter((fragment) => fragment.x >= lastColumnStart - CLUSTER_TOLERANCE)
    .map((fragment) => fragment.x + fragment.width);
  const maxRightEdge =
    rightEdges.length > 0 ? computeMaximum(rightEdges, (edge) => edge) : lastColumnStart + typicalHeight;
  colBoundaries.push(maxRightEdge + typicalHeight / 2);

  return { rowBoundaries, colBoundaries };
}
