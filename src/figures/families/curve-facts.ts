/** WHAT IS MEASURED on one group of curved fills that touch (`../vector-figures.ts#refusal` groups them): the facts the
 *  families of curved ink are written in (`./index.ts`), nothing more.
 *  Every box is taken on the fill's decoded points (`extractor/pdf-ops.ts#flattenPathSubpaths`): the path's own box holds
 *  the curves' control points, which stand outside an arc (ISO 32000-1 §8.5.2.2; 3 to 5 % too large on 06 p78 and p87).
 *  Decides: nothing. NOT here: which facts make a family (`./index.ts` and one file per family).
 *  Called by: `./index.ts`. Pure. */

export interface CurveBox {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** A curved fill as the facts read it: its box and its shapes, in page space. */
export interface CurvedFill extends CurveBox {
  readonly shapes?: readonly (readonly { x: number; y: number }[])[];
}

/** A stroke of the page, its two ends. */
export interface Segment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** What is measured on ONE touch group of curved fills. */
export interface CurveFacts {
  /** The fills of the group. */
  readonly fills: number;
  /** The longest side of the largest fill, pt. */
  readonly largestSide: number;
  /** The largest |width - height| among the fills, pt. */
  readonly offSquare: number;
  /** The farthest a fill's centre stands from the nearest stroke, pt (`Infinity` without a stroke). */
  readonly farthestFromStroke: number;
  /** |width - height| of the group's box over its longest side. */
  readonly groupOffSquareShare: number;
  /** The farthest a fill's nearest point stands from the centre of the group's box, pt. */
  readonly farthestFromCentre: number;
}

type Point = { readonly x: number; readonly y: number };

const distanceToSegment = (point: Point, segment: Segment): number => {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - segment.x1) * dx + (point.y - segment.y1) * dy) / length));
  return Math.hypot(point.x - (segment.x1 + t * dx), point.y - (segment.y1 + t * dy));
};

/** The box of some points, by loop (a fill holds up to 400). */
export function boxOfPoints(points: readonly Point[]): CurveBox | undefined {
  if (points.length === 0) return undefined;
  let box = { xMin: Infinity, xMax: -Infinity, yMin: Infinity, yMax: -Infinity };
  for (const { x, y } of points)
    box = {
      xMin: Math.min(box.xMin, x),
      xMax: Math.max(box.xMax, x),
      yMin: Math.min(box.yMin, y),
      yMax: Math.max(box.yMax, y),
    };
  return box;
}

/** A fill's points, all its subpaths together. */
export const pointsOf = (fill: CurvedFill): Point[] => (fill.shapes ?? []).flat();

/** A fill's box from its decoded points; its own box when it has none. */
export const tightBox = (fill: CurvedFill): CurveBox => boxOfPoints(pointsOf(fill)) ?? fill;

const union = (boxes: readonly CurveBox[]): CurveBox => ({
  xMin: Math.min(...boxes.map((box) => box.xMin)),
  xMax: Math.max(...boxes.map((box) => box.xMax)),
  yMin: Math.min(...boxes.map((box) => box.yMin)),
  yMax: Math.max(...boxes.map((box) => box.yMax)),
});

/** The facts of one group of curved fills, the page's strokes beside it. */
export function curveFactsOf(group: readonly CurvedFill[], strokes: readonly Segment[]): CurveFacts {
  const boxes = group.map(tightBox);
  const box = union(boxes);
  const centre = { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 };
  const width = box.xMax - box.xMin;
  const height = box.yMax - box.yMin;
  let largestSide = 0;
  let offSquare = 0;
  let farthestFromStroke = 0;
  let farthestFromCentre = 0;
  group.forEach((fill, index) => {
    const own = boxes[index]!;
    const [w, h] = [own.xMax - own.xMin, own.yMax - own.yMin];
    largestSide = Math.max(largestSide, w, h);
    offSquare = Math.max(offSquare, Math.abs(w - h));
    const middle = { x: (own.xMin + own.xMax) / 2, y: (own.yMin + own.yMax) / 2 };
    let nearestStroke = Infinity;
    for (const stroke of strokes) nearestStroke = Math.min(nearestStroke, distanceToSegment(middle, stroke));
    farthestFromStroke = Math.max(farthestFromStroke, nearestStroke);
    let nearestPoint = Infinity;
    for (const point of pointsOf(fill))
      nearestPoint = Math.min(nearestPoint, Math.hypot(point.x - centre.x, point.y - centre.y));
    farthestFromCentre = Math.max(farthestFromCentre, nearestPoint);
  });
  return {
    fills: group.length,
    largestSide,
    offSquare,
    farthestFromStroke,
    groupOffSquareShare: Math.abs(width - height) / Math.max(width, height, Number.EPSILON),
    farthestFromCentre,
  };
}
