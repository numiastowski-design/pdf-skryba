/** A STROKE THAT SHADES A CELL, measured. A stroked segment reaches the detector as its centre line, with its width as
 *  thickness (`./page-walk.ts#pathThickness`): right for a rule, wrong for a band. Some producers shade a cell with one
 *  stroke as wide as the cell; read as the edges of the area it paints, like a fill of that area
 *  (`subpathsToSegments` gives a filled rectangle its four edges, its smallest side as thickness), such a stroke's sides
 *  fall on the cell's rules. Whether a stroke is one is a case family's (`../families/cell-shading-stroke.ts`); this
 *  file measures its facts and draws its edges.
 *  The line caps are not read: the area is the stroke's length times its width (butt caps, the default, §8.4.3.3).
 *  Called by: `./page-walk.ts`. */
import { classifyLineSegment, type LineSegment } from "doc-ir/internal";
import { CELL_SHADING_STROKE, type ShadingStrokeFacts } from "../families/cell-shading-stroke";
import { MAX_SEPARATOR_THICKNESS } from "./vector-grid";

/** An axis-aligned box: the area a stroke paints. */
interface Area {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** The area `segment` paints, when it is an axis-aligned stroke of some length; `undefined` otherwise (a slanted stroke
 *  paints no box, a dot no edge). */
function paintedArea(segment: LineSegment): { area: Area; vertical: boolean } | undefined {
  const line = classifyLineSegment(segment);
  if (line === undefined) return undefined;
  const half = (segment.thickness ?? 0) / 2;
  return line.orientation === "vertical"
    ? { area: { xMin: line.x - half, xMax: line.x + half, yMin: line.yMin, yMax: line.yMax }, vertical: true }
    : { area: { xMin: line.xMin, xMax: line.xMax, yMin: line.y - half, yMax: line.y + half }, vertical: false };
}

/** The four edges of `area`, each as thick as its smallest side. */
export function areaEdges(area: Area): LineSegment[] {
  const thickness = Math.min(area.xMax - area.xMin, area.yMax - area.yMin);
  return [
    { x1: area.xMin, y1: area.yMin, x2: area.xMin, y2: area.yMax, thickness },
    { x1: area.xMax, y1: area.yMin, x2: area.xMax, y2: area.yMax, thickness },
    { x1: area.xMin, y1: area.yMin, x2: area.xMax, y2: area.yMin, thickness },
    { x1: area.xMin, y1: area.yMax, x2: area.xMax, y2: area.yMax, thickness },
  ];
}

/** A thin rule of the page, classified once: its axis, its position across it, its span along it, its rank among the
 *  page's segments (the order the spans were read in, kept for ties). */
interface ThinRule {
  readonly segment: LineSegment;
  readonly at: number;
  readonly from: number;
  readonly to: number;
  readonly rank: number;
}

/** The page's thin rules by axis, each axis bucketed by the whole point nearest its position. A rule at a position that
 *  is no finite number is not indexed: it runs along no side of a stroke (counter-review of 17/12/2026). */
interface RuleIndex {
  readonly byAxis: Readonly<Record<"vertical" | "horizontal", Map<number, ThinRule[]>>>;
}

/** The thin rules of `segments`, classified ONCE (17/12/2026: classifying every segment again for each wide stroke cost
 *  strokes × segments, 31 s for 6 000 strokes, `./stroke-areas.cost.test.ts`). */
function indexThinRules(segments: readonly LineSegment[]): RuleIndex {
  const index: RuleIndex = {
    byAxis: { vertical: new Map(), horizontal: new Map() },
  };
  segments.forEach((segment, rank) => {
    if ((segment.thickness ?? 0) > MAX_SEPARATOR_THICKNESS) return;
    const line = classifyLineSegment(segment);
    if (line === undefined) return;
    const rule =
      line.orientation === "vertical"
        ? { segment, at: line.x, from: line.yMin, to: line.yMax, rank }
        : { segment, at: line.y, from: line.xMin, to: line.xMax, rank };
    if (!Number.isFinite(rule.at)) return;
    const buckets = index.byAxis[line.orientation];
    const key = Math.round(rule.at);
    const bucket = buckets.get(key);
    if (bucket === undefined) buckets.set(key, [rule]);
    else bucket.push(rule);
  });
  return index;
}

/** Starting value to calibrate (17/12/2026, counter-review): the thin rules that may stand along one side of a wide
 *  stroke, at most; past it the side is read as ruled by none, and the stroke is no cell's shading. Measured on the 193
 *  fixture PDFs: 22 rules at most near one side; a page built to stall, 250 strokes at one x along 50 000 rules on each
 *  side, 7.4 s (each side filtered and sorted the whole pile). */
const MAX_RULES_PER_SIDE = 1024;

/** The thin rules on the axis `vertical` that may stand within `distance` of `position`: the buckets of the whole points
 *  from `position - distance` to `position + distance`, a fixed count of keys (a walk from bound to bound never ends at
 *  1e16, `../../page-plan/pdf-drawn-frames.ts#marksNear`). None when `position` is no finite number: the side of a stroke
 *  whose width overflows to Infinity (counter-review of 17/12/2026: every rule of the axis was read for it, the trap of
 *  31 s again, `./stroke-areas.cost.test.ts`). `undefined` past `MAX_RULES_PER_SIDE` near the side: the buckets are
 *  counted before any rule is read. */
function rulesNear(index: RuleIndex, vertical: boolean, position: number, distance: number): ThinRule[] | undefined {
  const axis = vertical ? "vertical" : "horizontal";
  const buckets = index.byAxis[axis];
  if (!Number.isFinite(position) || !Number.isFinite(distance)) return [];
  const reach = Math.ceil(distance) + 1;
  const centre = Math.round(position);
  const keys = new Set<number>();
  for (let offset = -reach; offset <= reach; offset += 1) keys.add(centre + offset);
  const near = [...keys].map((key) => buckets.get(key) ?? []);
  if (near.reduce((count, bucket) => count + bucket.length, 0) > MAX_RULES_PER_SIDE) return undefined;
  return near.flat();
}

/** The share of `[low, high]` that the thin rules at `position` (within `distance`) cover, on the axis `vertical`, but
 *  for `stroke` itself. */
function ruledShare(
  index: RuleIndex,
  stroke: LineSegment,
  vertical: boolean,
  position: number,
  [low, high]: readonly [number, number],
  distance: number,
): number {
  const candidates = rulesNear(index, vertical, position, distance);
  if (candidates === undefined) return 0;
  const spans = candidates
    .flatMap((rule) => {
      if (rule.segment === stroke || Math.abs(rule.at - position) > distance) return [];
      const from = Math.max(low, rule.from);
      const to = Math.min(high, rule.to);
      return to > from ? [{ from, to, rank: rule.rank }] : [];
    })
    .sort((a, b) => a.from - b.from || a.rank - b.rank);
  let covered = 0;
  let reach = low;
  for (const { from, to } of spans) {
    if (to <= reach) continue;
    covered += to - Math.max(from, reach);
    reach = to;
  }
  return high > low ? covered / (high - low) : 0;
}

/** What the family reads of one wide stroke among the page's thin rules: its width, and the share of each of its two
 *  long sides that a thin rule of the page runs along. */
function strokeFacts(stroke: LineSegment, index: RuleIndex): ShadingStrokeFacts | undefined {
  const painted = paintedArea(stroke);
  if (painted === undefined) return undefined;
  const { area, vertical } = painted;
  const length: [number, number] = vertical ? [area.yMin, area.yMax] : [area.xMin, area.xMax];
  const [first, second] = vertical ? [area.xMin, area.xMax] : [area.yMin, area.yMax];
  const distance = CELL_SHADING_STROKE.sideOnRulePt;
  return {
    width: stroke.thickness ?? 0,
    sidesRuled: [
      ruledShare(index, stroke, vertical, first, length, distance),
      ruledShare(index, stroke, vertical, second, length, distance),
    ],
  };
}

/** What the family reads of one wide stroke among the page's segments (`strokeFacts`, the rules classified for it). */
export function shadingStrokeFacts(
  stroke: LineSegment,
  segments: readonly LineSegment[],
): ShadingStrokeFacts | undefined {
  return strokeFacts(stroke, indexThinRules(segments));
}

/** Starting value to calibrate (17/12/2026, counter-review): the wide strokes of one page, at most, that are read as a
 *  cell's shading; past it every stroke keeps its centre line. Measured on the 193 fixture PDFs: 42 wide strokes on the
 *  page that holds the most (all 20 pt or wider); a page built to stall, 6 000 strokes along 12 000 rules at one x,
 *  5.5 s: each stroke reads the whole pile of rules along its sides. */
const MAX_SHADING_STROKES = 256;

/** `segments` with each stroke of `strokes` the family reads as a cell's shading replaced by the edges of the area it
 *  paints, each edge cut by its `clipEdge` (the clip in force when it was painted). */
export function withCellShadingStrokes(
  segments: readonly LineSegment[],
  strokes: ReadonlyMap<LineSegment, (edge: LineSegment) => LineSegment | undefined>,
): LineSegment[] {
  if (strokes.size === 0 || strokes.size > MAX_SHADING_STROKES) return [...segments];
  const index = indexThinRules(segments);
  return segments.flatMap((segment) => {
    const clipEdge = strokes.get(segment);
    if (clipEdge === undefined) return [segment];
    const facts = strokeFacts(segment, index);
    if (facts === undefined || !CELL_SHADING_STROKE.applies(facts)) return [segment];
    return areaEdges(paintedArea(segment)!.area).flatMap((edge) => clipEdge(edge) ?? []);
  });
}
