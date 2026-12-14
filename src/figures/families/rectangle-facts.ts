/** WHAT IS MEASURED on the pieces (each subpath of each fill) of one group of curved fills: are they rounded rectangles,
 *  and how do they line up. For the families of rounded bars and rounded boxes (`./index.ts`).
 *  A ROUNDED RECTANGLE: every point of the piece lies on its box's sides, or in a corner (within 30 % of the box's width
 *  and of its height from a corner), and each side keeps a straight run of at least 40 % of its length. A disc fails
 *  (each side touches it at one point, 10 to 19 % measured), a letter or an arrow fails (points inside the box).
 *  Decides: nothing. Called by: `./curve-facts.ts`. Pure. */
import { boxOfPoints, type CurveBox, type CurvedFill, type Point } from "./shapes";

/** What is measured on the pieces of ONE touch group of curved fills. */
export interface RectangleFacts {
  /** Every subpath of every fill of the group. */
  readonly pieces: number;
  /** The pieces that are rounded rectangles (see the header). */
  readonly roundedPieces: number;
  /** The largest width (height) of a piece less the smallest, pt. */
  readonly widthSpread: number;
  readonly heightSpread: number;
  /** The highest foot (left side) of a piece less the lowest, pt: bars stand on one axis. */
  readonly footSpread: number;
  readonly leftSpread: number;
  /** The pieces whose box holds the centre of at least one run. */
  readonly piecesHoldingText: number;
}

/** Starting values to calibrate. A point this close to a side lies on it. */
const ON_SIDE_PT = 0.25;
/** A corner reaches at most this share of the box's width and of its height (19-pmogo p10: 0.06 and 0.17; dgf p2: 0.13
 *  and 0.22). */
const CORNER_SHARE = 0.3;
/** Each side keeps a straight run of at least this share of its length (19-pmogo p10: 0.66 and 0.89; dgf p2: 0.52 to
 *  0.99; a disc: 0.10 to 0.19). */
const FLAT_SHARE = 0.4;

/** The straight run along one side: the extent of the points lying on it. */
function flatRun(points: readonly Point[], along: (point: Point) => number, onSide: (point: Point) => boolean): number {
  let low = Infinity;
  let high = -Infinity;
  for (const point of points)
    if (onSide(point)) {
      low = Math.min(low, along(point));
      high = Math.max(high, along(point));
    }
  return high > low ? high - low : 0;
}

/** Is this piece a rounded rectangle (see the header)? */
export function isRoundedRectangle(points: readonly Point[], box: CurveBox): boolean {
  const [width, height] = [box.xMax - box.xMin, box.yMax - box.yMin];
  if (width <= 0 || height <= 0) return false;
  for (const { x, y } of points) {
    const fromSideX = Math.min(x - box.xMin, box.xMax - x);
    const fromSideY = Math.min(y - box.yMin, box.yMax - y);
    if (Math.min(fromSideX, fromSideY) <= ON_SIDE_PT) continue;
    if (fromSideX > CORNER_SHARE * width || fromSideY > CORNER_SHARE * height) return false;
  }
  const byX = (point: Point): number => point.x;
  const byY = (point: Point): number => point.y;
  return (
    flatRun(points, byX, (point) => point.y - box.yMin <= ON_SIDE_PT) >= FLAT_SHARE * width &&
    flatRun(points, byX, (point) => box.yMax - point.y <= ON_SIDE_PT) >= FLAT_SHARE * width &&
    flatRun(points, byY, (point) => point.x - box.xMin <= ON_SIDE_PT) >= FLAT_SHARE * height &&
    flatRun(points, byY, (point) => box.xMax - point.x <= ON_SIDE_PT) >= FLAT_SHARE * height
  );
}

const spread = (values: readonly number[]): number =>
  values.length === 0 ? Infinity : Math.max(...values) - Math.min(...values);

/** The rectangle facts of one group, the centres of the page's runs beside it. */
export function rectangleFactsOf(group: readonly CurvedFill[], runCentres: readonly Point[]): RectangleFacts {
  const pieces = group.flatMap((fill) =>
    (fill.shapes ?? []).flatMap((shape) => {
      const box = boxOfPoints(shape);
      return box === undefined ? [] : [{ shape, box }];
    }),
  );
  const boxes = pieces.map((piece) => piece.box);
  return {
    pieces: pieces.length,
    roundedPieces: pieces.filter((piece) => isRoundedRectangle(piece.shape, piece.box)).length,
    widthSpread: spread(boxes.map((box) => box.xMax - box.xMin)),
    heightSpread: spread(boxes.map((box) => box.yMax - box.yMin)),
    footSpread: spread(boxes.map((box) => box.yMin)),
    leftSpread: spread(boxes.map((box) => box.xMin)),
    piecesHoldingText: boxes.filter((box) =>
      runCentres.some(({ x, y }) => x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax),
    ).length,
  };
}
