/** The cells whose four sides are REALLY painted: the reading that elects no extent, so no frame ever absorbs the box it
 *  surrounds. Also the verdict « boxes separated by voids » on a vector region (`isBoxesInVoidsRegion`).
 *  Not here: the grid built by vote from merged collinear lines (`./vector-grid.ts`), nor what a cell becomes
 *  (`tables/render/pdf-table-render.ts`).
 *  Called by: the detector (`./pdf-table-detector.ts`). */

import { computeMaximum, computeMinimum } from "../../util";
import type { CellRect, ClassifiedLine, TableGrid } from "doc-ir/internal";
import { CLUSTER_TOLERANCE, clusterGroups, MIN_BOUNDARIES } from "./position-clusters";
import { lowerBound, mergeIntervals } from "./intervals";
import { splitByOrientation } from "doc-ir/internal";
import { holdsRect, RECT_RULES, rawFromCell } from "doc-ir/internal";

/** A continuous stretch of ink at a given position. */
interface InkRun {
  readonly low: number;
  readonly high: number;
}

/** A gap smaller than this does not cut an edge in two: a real column separator painted in two pieces leaves 2.4 pt
 *  between them. Starting value to calibrate. A distance cannot say whether two segments belong to one structure,
 *  and that is not asked here: this only observes whether ink runs between two ends already fixed by intersections. */
const INK_CONTINUITY_TOLERANCE = 3;

/** Does one ink run cover the stretch from `from` to `to`, within the clustering tolerance at each end? */
const isCoveredByInk = (runs: readonly InkRun[] | undefined, from: number, to: number): boolean =>
  runs !== undefined && runs.some((run) => run.low <= from + CLUSTER_TOLERANCE && run.high >= to - CLUSTER_TOLERANCE);

/**
 * The cells by intersections: the path that elects no extent.
 *
 * Merging collinear lines reduces each abscissa to one extent before any decision: a frame edge that contains
 * another erases it. This path, in the manner of pdfplumber, starts from the real intersections and keeps, for
 * each, the smallest cell whose four sides really carry ink. No extent is elected, so nothing is absorbed: a page
 * frame brings its intersections like any other stroke, and since the cells kept are the smallest it swallows none.
 *
 * It returns cells, not tables.
 * Tried then dropped: making it the main path of the tables, by grouping the cells into regions. It found a framed
 * header block again, but created spurious regions and welded two tables of one page into a single region.
 */
export function findCellsByIntersection(lines: readonly ClassifiedLine[]): CellRect[] {
  const { verticals, horizontals } = splitByOrientation(lines);
  if (verticals.length < MIN_BOUNDARIES || horizontals.length < MIN_BOUNDARIES) return [];

  const verticalGroups = clusterGroups(verticals, (vertical) => vertical.x);
  const horizontalGroups = clusterGroups(horizontals, (horizontal) => horizontal.y).reverse(); // top to bottom
  const xPositions = verticalGroups.map((group) => group.center);
  const yPositions = horizontalGroups.map((group) => group.center);
  const verticalInk = new Map<number, InkRun[]>(
    verticalGroups.map((group) => [
      group.center,
      mergeIntervals(
        group.members.map((vertical) => ({ low: vertical.yMin, high: vertical.yMax })),
        INK_CONTINUITY_TOLERANCE,
      ),
    ]),
  );
  const horizontalInk = new Map<number, InkRun[]>(
    horizontalGroups.map((group) => [
      group.center,
      mergeIntervals(
        group.members.map((horizontal) => ({ low: horizontal.xMin, high: horizontal.xMax })),
        INK_CONTINUITY_TOLERANCE,
      ),
    ]),
  );

  const lattice: InkLattice = { xPositions, yPositions, verticalInk, horizontalInk };
  const cells: CellRect[] = [];
  for (let i = 0; i < xPositions.length; i++) {
    for (let j = 0; j < yPositions.length; j++) {
      const xLeft = xPositions[i]!;
      const yTop = yPositions[j]!;
      // The top-left corner must be a real intersection.
      if (!isCoveredByInk(verticalInk.get(xLeft), yTop, yTop) || !isCoveredByInk(horizontalInk.get(yTop), xLeft, xLeft))
        continue;
      const cell = findSmallestClosedCell(lattice, i, j);
      if (cell !== undefined) cells.push(cell);
    }
  }
  return cells;
}

/** The positions of the painted lines (x left to right, y top to bottom) and the ink runs at each: the lattice the
 *  cells are read on. */
interface InkLattice {
  readonly xPositions: readonly number[];
  readonly yPositions: readonly number[];
  readonly verticalInk: ReadonlyMap<number, readonly InkRun[]>;
  readonly horizontalInk: ReadonlyMap<number, readonly InkRun[]>;
}

/** The smallest closed cell whose top-left corner is the lattice point (`i`, `j`): the sweep goes right then down, and
 *  the first cell whose four sides carry ink is kept. */
const findSmallestClosedCell = (lattice: InkLattice, i: number, j: number): CellRect | undefined => {
  const { xPositions, yPositions, verticalInk, horizontalInk } = lattice;
  const xLeft = xPositions[i]!;
  const yTop = yPositions[j]!;
  for (let rightIndex = i + 1; rightIndex < xPositions.length; rightIndex++) {
    const xRight = xPositions[rightIndex]!;
    if (!isCoveredByInk(horizontalInk.get(yTop), xLeft, xRight)) continue;
    for (let bottomIndex = j + 1; bottomIndex < yPositions.length; bottomIndex++) {
      const yBottom = yPositions[bottomIndex]!;
      const isClosed =
        isCoveredByInk(verticalInk.get(xLeft), yBottom, yTop) &&
        isCoveredByInk(verticalInk.get(xRight), yBottom, yTop) &&
        isCoveredByInk(horizontalInk.get(yBottom), xLeft, xRight);
      if (isClosed) return { xLeft, xRight, yBottom, yTop };
    }
  }
  return undefined;
};

/** Fewer painted cells than this and the rule abstains: a lone box is a legitimate 1x1 table.
 *  **Starting value to calibrate.** Two populations, measured on rendered tables: 10 false regions (diagram PDFs and
 *  Word drawings) hold 2 or more closed painted cells none of which touches another; none of the 121 real tables does,
 *  their lowest share of cells with a neighbour being 0.67. */
const MIN_ISOLATED_BOXES = 2;

/** Minimum overlap, on the axis ALONG the shared edge, for two cells to touch: a corner contact is not a contact. */
const TOUCH_MIN_OVERLAP = CLUSTER_TOLERANCE;

const encloses = (outer: CellRect, inner: CellRect): boolean =>
  holdsRect(RECT_RULES["cell-encloses"], rawFromCell(outer), rawFromCell(inner));

/** Gap <= CLUSTER_TOLERANCE on one axis (negative = overlap) AND an overlap of MORE than 2 pt on the other. */
const touches = (a: CellRect, b: CellRect): boolean => {
  const xOverlap = Math.min(a.xRight, b.xRight) - Math.max(a.xLeft, b.xLeft);
  const yOverlap = Math.min(a.yTop, b.yTop) - Math.max(a.yBottom, b.yBottom);
  return (
    (xOverlap >= -CLUSTER_TOLERANCE && yOverlap > TOUCH_MIN_OVERLAP) ||
    (yOverlap >= -CLUSTER_TOLERANCE && xOverlap > TOUCH_MIN_OVERLAP)
  );
};

/** Whether `predicate` holds for a cell other than `cell` whose left edge is in [cell.xLeft, xTo] and whose bottom edge
 *  is in [yFrom, yTo]; `useHeight` widens the lower end by the tallest cell of the group (a tall cell starting far below
 *  can still reach up to `yFrom`). */
type CellNeighbourQuery = (
  cell: CellRect,
  xTo: number,
  yFrom: number,
  yTo: number,
  useHeight: boolean,
  predicate: (other: CellRect) => boolean,
) => boolean;

/** An index of `list` that answers `CellNeighbourQuery`. Cells are grouped by left edge (groups sorted by xLeft), each
 *  group sorted by bottom edge, so that what can enclose or touch a cell is a window of x groups and, inside each group,
 *  a window of y: an all-pairs scan does not survive thousands of isolated cells, nor does a window on x only survive
 *  one tall column or full-width bands that all share a left edge. The result is the same as comparing every pair. */
const buildCellIndex = (list: readonly CellRect[]): CellNeighbourQuery => {
  const cellsByLeftEdge = new Map<number, CellRect[]>();
  for (const cell of list) {
    const group = cellsByLeftEdge.get(cell.xLeft);
    if (group === undefined) cellsByLeftEdge.set(cell.xLeft, [cell]);
    else group.push(cell);
  }
  const groups = [...cellsByLeftEdge.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([xLeft, groupCells]) => {
      groupCells.sort((a, b) => a.yBottom - b.yBottom);
      return {
        xLeft,
        cells: groupCells,
        maxHeight: groupCells.reduce((tallest, cell) => Math.max(tallest, cell.yTop - cell.yBottom), 0),
      };
    });
  return (cell, xTo, yFrom, yTo, useHeight, predicate) => {
    for (
      let groupIndex = lowerBound(groups.length, (i) => groups[i]!.xLeft >= cell.xLeft);
      groupIndex < groups.length && groups[groupIndex]!.xLeft <= xTo;
      groupIndex++
    ) {
      const group = groups[groupIndex]!;
      const start = lowerBound(
        group.cells.length,
        (i) => group.cells[i]!.yBottom >= (useHeight ? yFrom - group.maxHeight : yFrom),
      );
      for (let k = start; k < group.cells.length && group.cells[k]!.yBottom <= yTo; k++) {
        const other = group.cells[k]!;
        if (other !== cell && predicate(other)) return true;
      }
    }
    return false;
  };
};

/**
 * BOXES SEPARATED BY VOIDS ARE NOT A TABLE.
 * True when the vector region `grid` holds at least `MIN_ISOLATED_BOXES` painted cells (of `cells`, the page's closed
 * rectangles) and NONE of them touches another: that is a diagram of boxes (a slide, a Word drawing) or a layout of
 * cards, not rows and columns. The page then flows as paragraphs and images in reading order, all words kept (bias: a
 * missed table over an invented one; the text stays searchable).
 * The region's cells are those inside the grid extent (2 pt margin). A cell that encloses others is ignored: a
 * full-page background fill lies inside the extent of the grid it helped to vote. A cell that encloses exactly one cell
 * stands for it (17/12/2026): a highlight in a cell is no box of its own.
 * Caveats: both constants are starting values to calibrate (see `MIN_ISOLATED_BOXES`); a measured connector is a fill
 * 1.98 pt wide, just under the clustering tolerance, so it is not a cell, and a drawing whose connectors were wider
 * could read as touching; a real table made of cards separated by gutters is dropped to prose (accepted, nothing lost).
 */
export function isBoxesInVoidsRegion(grid: TableGrid, cells: readonly CellRect[]): boolean {
  if (grid.colBoundaries.length === 0 || grid.rowBoundaries.length === 0) return false;
  const xMin = computeMinimum(grid.colBoundaries, (boundary) => boundary) - CLUSTER_TOLERANCE;
  const xMax = computeMaximum(grid.colBoundaries, (boundary) => boundary) + CLUSTER_TOLERANCE;
  const yMin = computeMinimum(grid.rowBoundaries, (boundary) => boundary) - CLUSTER_TOLERANCE;
  const yMax = computeMaximum(grid.rowBoundaries, (boundary) => boundary) + CLUSTER_TOLERANCE;
  const regionCells = cells.filter(
    (cell) => cell.xLeft >= xMin && cell.xRight <= xMax && cell.yBottom >= yMin && cell.yTop <= yMax,
  );
  // An enclosed cell starts at or after its outer cell, inside it: x in [xLeft, xRight], bottom edge in [yBottom, yTop].
  const hasCellInside = buildCellIndex(regionCells);
  // A cell that encloses exactly one cell is the box, and what it encloses its decoration (282-dsfa p1, 17/12/2026: a
  // highlight painted under « [Thema/System] » inside the left cell of a one-row box left the cell out, the highlight
  // and the right cell then two boxes apart, and the box was dropped to prose).
  const soleInner = new Map<CellRect, CellRect>();
  const boxes = regionCells
    .filter((cell) => {
      let inner: CellRect | undefined;
      let count = 0;
      hasCellInside(cell, cell.xRight, cell.yBottom, cell.yTop, false, (other) => {
        if (!encloses(cell, other)) return false;
        inner = other;
        count += 1;
        return count > 1;
      });
      if (count === 1) soleInner.set(inner!, cell);
      return count === 0;
    })
    .map((cell) => soleInner.get(cell) ?? cell);
  if (boxes.length < MIN_ISOLATED_BOXES) return false;
  // Two cells touch only if the later one starts within the tolerance of the earlier one's right edge, and their y
  // extents come within the tolerance of each other (a gap larger than that, on either axis, is no contact).
  const hasBoxNear = buildCellIndex(boxes);
  for (const cell of boxes) {
    if (
      hasBoxNear(
        cell,
        cell.xRight + CLUSTER_TOLERANCE,
        cell.yBottom - CLUSTER_TOLERANCE,
        cell.yTop + CLUSTER_TOLERANCE,
        true,
        (other) => touches(cell, other),
      )
    )
      return false;
  }
  return true;
}
