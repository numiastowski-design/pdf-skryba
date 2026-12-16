/** WHAT IS MEASURED on the pieces (subpaths) of ONE fill: are they plain rectangles, do they stand on one axis, how long
 *  are they and do they stand apart. For the family of bars on an axis (`./index.ts`): Word paints a chart's series of
 *  bars in one fill (18-vie-privee p7: seven bars laid down, 16/12/2026), as it paints a row of shaded cells in one fill.
 *  Decides: nothing. Called by: `./index.ts`. Pure. */
import { itemsBetween } from "../../util";
import { boxOfPoints, type CurveBox, type CurvedFill, type Point } from "./shapes";

/** What is measured on the pieces of ONE fill, for each way a bar may stand. */
export interface BarFacts {
  /** The pieces of the fill: its subpaths with points. */
  readonly pieces: number;
  /** The pieces that are plain rectangles on the page's axes: four corners, two abscissas, two ordinates. */
  readonly rectangles: number;
  /** The pieces whose box holds the centre of a run: a bar holds no word, a shaded cell does. */
  readonly piecesHoldingText: number;
  /** Laid down (bars from a left axis): the spread of their left sides, of their widths, pt; whether each stands apart
   *  from the next one up (a gap between them). */
  readonly laidDown: AxisFacts;
  /** Standing (bars on a foot axis): the spread of their feet, of their heights, pt; apart from the next one across. */
  readonly standing: AxisFacts;
}

export interface AxisFacts {
  readonly footSpread: number;
  readonly lengthSpread: number;
  readonly apart: boolean;
}

/** A point this close to another is the same corner. */
const SAME_PT = 0.01;

const spread = (values: readonly number[]): number =>
  values.length === 0 ? Infinity : Math.max(...values) - Math.min(...values);

/** Is this piece a plain rectangle on the axes: every point on one of its box's corners, four corners met? */
function isRectangle(points: readonly Point[], box: CurveBox): boolean {
  const corners = new Set<string>();
  for (const { x, y } of points) {
    const onX = Math.abs(x - box.xMin) <= SAME_PT || Math.abs(x - box.xMax) <= SAME_PT;
    const onY = Math.abs(y - box.yMin) <= SAME_PT || Math.abs(y - box.yMax) <= SAME_PT;
    if (!onX || !onY) return false;
    corners.add(`${String(Math.abs(x - box.xMin) <= SAME_PT)}|${String(Math.abs(y - box.yMin) <= SAME_PT)}`);
  }
  return corners.size === 4 && box.xMax > box.xMin && box.yMax > box.yMin;
}

/** The facts of one way of standing: `foot` the side on the axis, `length` the extent from it, `across` the pieces'
 *  extent across the bars (their order and their gaps). */
function axisFacts(
  boxes: readonly CurveBox[],
  foot: (box: CurveBox) => number,
  length: (box: CurveBox) => number,
  across: (box: CurveBox) => [number, number],
): AxisFacts {
  const sorted = boxes.map(across).sort((a, b) => a[0] - b[0]);
  return {
    footSpread: spread(boxes.map(foot)),
    lengthSpread: spread(boxes.map(length)),
    apart: sorted.every((span, at) => at === 0 || span[0] > sorted[at - 1]![1]),
  };
}

/** The centres sorted by abscissa, once per array of centres. */
const sortedCentres = new WeakMap<readonly Point[], readonly Point[]>();
function byAbscissa(centres: readonly Point[]): readonly Point[] {
  let sorted = sortedCentres.get(centres);
  if (sorted === undefined) {
    sorted = [...centres].sort((a, b) => a.x - b.x);
    sortedCentres.set(centres, sorted);
  }
  return sorted;
}

/** The facts of one fill, against the centres of the page's runs. */
export function barFactsOf(fill: CurvedFill, runCentres: readonly Point[]): BarFacts {
  const pieces = (fill.shapes ?? []).flatMap((shape) => {
    const box = boxOfPoints(shape);
    return box === undefined ? [] : [{ shape, box }];
  });
  const boxes = pieces.map(({ box }) => box);
  // Each piece reads the runs across its width only, from the centres sorted once per page (a page of 3 000 cells,
  // each its own fill, read every run for each: review of 16/12/2026).
  const sorted = byAbscissa(runCentres);
  const holds = (box: CurveBox): boolean =>
    itemsBetween(sorted, box.xMin, box.xMax, (point) => point.x).some(
      (point) => point.y >= box.yMin && point.y <= box.yMax,
    );
  return {
    pieces: pieces.length,
    rectangles: pieces.filter(({ shape, box }) => isRectangle(shape, box)).length,
    piecesHoldingText: boxes.filter(holds).length,
    laidDown: axisFacts(
      boxes,
      (box) => box.xMin,
      (box) => box.xMax - box.xMin,
      (box) => [box.yMin, box.yMax],
    ),
    standing: axisFacts(
      boxes,
      (box) => box.yMin,
      (box) => box.yMax - box.yMin,
      (box) => [box.xMin, box.xMax],
    ),
  };
}
