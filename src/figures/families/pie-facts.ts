/** WHAT IS MEASURED on a group of curved fills read as the slices of a pie: each slice's own circle, fitted on its outer
 *  arc, then what the slices share. A slice may be a sector (its apex at its circle's centre: 06 p82), a ring slice (an
 *  inner arc on the same circle's centre: a donut), and its circle may stand off the pie's centre (an exploded pie).
 *  Decides: nothing. NOT here: the family's thresholds (`./pie-chart.ts`). Called by: `./curve-facts.ts`. Pure.
 *
 *  The outer arc: the slice's points farther from the group's centre than halfway between its nearest and farthest
 *  point. The circle: the algebraic least-squares fit (Kåsa) of those points. A slice whose outer arc spans under
 *  `SLIVER_PT` is a sliver (a 0 % slice, 06 p134): it only has to stay inside the pie. */
import { boxOfPoints, type CurvedFill, type Point } from "./shapes";

export interface PieFacts {
  /** The slices fitted (slivers apart); 0 when one fill is no slice (several subpaths, an arc too short to fit). */
  readonly slices: number;
  /** The farthest a point of a slice's outer (inner) arc stands from its circle (inner radius), pt. */
  readonly arcResidual: number;
  /** The largest radius of a slice less the smallest, pt; the same for the inner radii (0 for sectors). */
  readonly radiusSpread: number;
  readonly innerSpread: number;
  /** The angles the slices' outer arcs turn, together, in whole turns: 1 for a whole pie. */
  readonly turn: number;
  /** The farthest two slices' centres stand apart, over the radius: 0 for a pie in one piece. */
  readonly explosionShare: number;
  /** How far a sliver reaches past the pie's radius, pt (0 without a sliver). */
  readonly sliverReach: number;
}

const NO_PIE: PieFacts = {
  slices: 0,
  arcResidual: Infinity,
  radiusSpread: Infinity,
  innerSpread: Infinity,
  turn: 0,
  explosionShare: Infinity,
  sliverReach: Infinity,
};

/** An outer arc spanning less than this is a sliver. Starting value to calibrate (06 p134: 0.1 pt). */
const SLIVER_PT = 1;

interface Circle {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** The least-squares circle through some points (Kåsa), centred on their mean for precision; `undefined` when they are
 *  too few or on a line. */
function fitCircle(points: readonly Point[]): Circle | undefined {
  if (points.length < 3) return undefined;
  const mx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const my = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let [suu, svv, suv, suuu, svvv, suvv, svuu] = [0, 0, 0, 0, 0, 0, 0];
  for (const { x, y } of points) {
    const [u, v] = [x - mx, y - my];
    suu += u * u;
    svv += v * v;
    suv += u * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9) return undefined;
  const [bu, bv] = [(suuu + suvv) / 2, (svvv + svuu) / 2];
  const uc = (bu * svv - bv * suv) / det;
  const vc = (bv * suu - bu * suv) / det;
  return { x: uc + mx, y: vc + my, r: Math.sqrt(uc * uc + vc * vc + (suu + svv) / points.length) };
}

/** The angle turned from one point to the next around a centre, in (-π, π]. */
const turned = (centre: Point, from: Point, to: Point): number => {
  let delta = Math.atan2(to.y - centre.y, to.x - centre.x) - Math.atan2(from.y - centre.y, from.x - centre.x);
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta <= -Math.PI) delta += 2 * Math.PI;
  return delta;
};

interface Slice {
  readonly circle: Circle;
  readonly inner: number;
  readonly residual: number;
  readonly angle: number;
}

/** One fill read as a slice around the pie's centre: its circle, inner radius, residual and angle; `"sliver"` for a
 *  slice too thin to fit; `undefined` when it is no slice. */
function sliceOf(fill: CurvedFill, centre: Point): Slice | "sliver" | undefined {
  if ((fill.shapes ?? []).length !== 1) return undefined;
  const points = fill.shapes![0]!;
  const reach = points.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y));
  const halfway = (Math.min(...reach) + Math.max(...reach)) / 2;
  const isOuter = reach.map((distance) => distance > halfway);
  const outer = points.filter((_, index) => isOuter[index]);
  const outerBox = boxOfPoints(outer);
  if (outerBox === undefined) return undefined;
  if (Math.max(outerBox.xMax - outerBox.xMin, outerBox.yMax - outerBox.yMin) < SLIVER_PT) return "sliver";
  const circle = fitCircle(outer);
  if (circle === undefined) return undefined;
  const fromCircle = (p: Point): number => Math.hypot(p.x - circle.x, p.y - circle.y);
  const inner = points.filter((_, index) => !isOuter[index]).map(fromCircle);
  const innerRadius = inner.length === 0 ? 0 : inner.reduce((sum, r) => sum + r, 0) / inner.length;
  let residual = 0;
  for (const p of outer) residual = Math.max(residual, Math.abs(fromCircle(p) - circle.r));
  for (const r of inner) residual = Math.max(residual, Math.abs(r - innerRadius));
  let angle = 0;
  for (let index = 1; index < points.length; index += 1)
    if (isOuter[index] && isOuter[index - 1]) angle += Math.abs(turned(circle, points[index - 1]!, points[index]!));
  return { circle, inner: innerRadius, residual, angle };
}

const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);

/** The pie facts of one group, around the centre of its box. */
export function pieFactsOf(group: readonly CurvedFill[], centre: Point): PieFacts {
  const slices: Slice[] = [];
  const slivers: CurvedFill[] = [];
  for (const fill of group) {
    const slice = sliceOf(fill, centre);
    if (slice === undefined) return NO_PIE;
    if (slice === "sliver") slivers.push(fill);
    else slices.push(slice);
  }
  if (slices.length === 0) return NO_PIE;
  const radius = slices.reduce((sum, slice) => sum + slice.circle.r, 0) / slices.length;
  let explosion = 0;
  for (const a of slices)
    for (const b of slices)
      explosion = Math.max(explosion, Math.hypot(a.circle.x - b.circle.x, a.circle.y - b.circle.y));
  let sliverReach = 0;
  for (const sliver of slivers)
    for (const p of sliver.shapes?.[0] ?? [])
      sliverReach = Math.max(sliverReach, Math.hypot(p.x - centre.x, p.y - centre.y) - radius);
  return {
    slices: slices.length,
    arcResidual: Math.max(...slices.map((slice) => slice.residual)),
    radiusSpread: spread(slices.map((slice) => slice.circle.r)),
    innerSpread: spread(slices.map((slice) => slice.inner)),
    turn: slices.reduce((sum, slice) => sum + slice.angle, 0) / (2 * Math.PI),
    explosionShare: explosion / radius,
    sliverReach,
  };
}
