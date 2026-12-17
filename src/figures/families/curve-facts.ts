/** WHAT IS MEASURED on one group of curved fills that touch (`../vector-figures.ts#refusal` groups them): the facts the
 *  families of curved ink are written in (`./index.ts`), nothing more.
 *  Every box is taken on the fill's decoded points (`extractor/pdf-ops.ts#flattenPathSubpaths`): the path's own box holds
 *  the curves' control points, which stand outside an arc (ISO 32000-1 §8.5.2.2; 3 to 5 % too large on 06 p78 and p87).
 *  Decides: nothing. NOT here: which facts make a family (`./index.ts` and one file per family).
 *  Called by: `./index.ts`. Pure. */
import { pieFactsOf, type PieFacts } from "./pie-facts";
import { rectangleFactsOf, type RectangleFacts } from "./rectangle-facts";
import { boxOfPoints, type CurveBox, type CurvedFill, type Point, type Segment } from "./shapes";

export type { CurveBox, CurvedFill, Segment } from "./shapes";

/** What is measured on ONE touch group of curved fills, its pieces' rectangle facts included (`./rectangle-facts.ts`). */
export interface CurveFacts extends RectangleFacts, PieFacts {
  /** The fills of the group. */
  readonly fills: number;
  /** The longest side of the largest fill, pt. */
  readonly largestSide: number;
  /** The largest |width - height| among the fills, pt. */
  readonly offSquare: number;
  /** The farthest a fill's centre stands from the nearest stroke, pt (`Infinity` without a stroke). */
  readonly farthestFromStroke: number;
  /** The fewest contours (subpaths) a fill of the group holds: one for a slice or a disc, one per glyph contour for a
   *  label drawn as its outlines. */
  readonly fewestContours: number;
  /** The longest side of the largest contour of the group, pt. */
  readonly largestContour: number;
  /** The groups of the figure (this one included) on its row: their boxes' feet and heights within `ROW_PT`. */
  readonly rowMates: number;
}

/** Two boxes whose feet and heights differ by at most this stand on one row, alike. Starting value to calibrate: 55-PA
 *  p11's nine outlined labels share their foot within 0.0 pt and their height within 0.9 pt. */
const ROW_PT = 1;

const distanceToSegment = (point: Point, segment: Segment): number => {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - segment.x1) * dx + (point.y - segment.y1) * dy) / length));
  return Math.hypot(point.x - (segment.x1 + t * dx), point.y - (segment.y1 + t * dy));
};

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

/** The facts of one group of curved fills, the page's strokes, the centres of its runs beside it, and the boxes of the
 *  figure's groups of curved fills (`peers`, itself among them). */
export function curveFactsOf(
  group: readonly CurvedFill[],
  strokes: readonly Segment[],
  runCentres: readonly Point[] = [],
  peers: readonly CurveBox[] = [],
): CurveFacts {
  const boxes = group.map(tightBox);
  const box = union(boxes);
  let largestSide = 0;
  let offSquare = 0;
  let farthestFromStroke = 0;
  for (const own of boxes) {
    const [w, h] = [own.xMax - own.xMin, own.yMax - own.yMin];
    largestSide = Math.max(largestSide, w, h);
    offSquare = Math.max(offSquare, Math.abs(w - h));
    const middle = { x: (own.xMin + own.xMax) / 2, y: (own.yMin + own.yMax) / 2 };
    let nearestStroke = Infinity;
    for (const stroke of strokes) nearestStroke = Math.min(nearestStroke, distanceToSegment(middle, stroke));
    farthestFromStroke = Math.max(farthestFromStroke, nearestStroke);
  }
  let fewestContours = Infinity;
  let largestContour = 0;
  for (const fill of group) {
    const contours = fill.shapes ?? [];
    fewestContours = Math.min(fewestContours, contours.length);
    for (const contour of contours) {
      const own = boxOfPoints(contour);
      if (own !== undefined) largestContour = Math.max(largestContour, own.xMax - own.xMin, own.yMax - own.yMin);
    }
  }
  const height = box.yMax - box.yMin;
  const rowMates = peers.filter(
    (peer) => Math.abs(peer.yMin - box.yMin) <= ROW_PT && Math.abs(peer.yMax - peer.yMin - height) <= ROW_PT,
  ).length;
  return {
    ...rectangleFactsOf(group, runCentres),
    ...pieFactsOf(group, { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 }),
    fills: group.length,
    largestSide,
    offSquare,
    farthestFromStroke,
    fewestContours,
    largestContour,
    rowMates,
  };
}
