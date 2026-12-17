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

/** The share of `[low, high]` that the thin rules at `position` (within `distance`) cover, on the axis `vertical`. */
function ruledShare(
  rules: readonly LineSegment[],
  vertical: boolean,
  position: number,
  [low, high]: readonly [number, number],
  distance: number,
): number {
  const spans = rules
    .flatMap((rule) => {
      const line = classifyLineSegment(rule);
      if (line === undefined || (line.orientation === "vertical") !== vertical) return [];
      const at = line.orientation === "vertical" ? line.x : line.y;
      if (Math.abs(at - position) > distance) return [];
      const from = Math.max(low, line.orientation === "vertical" ? line.yMin : line.xMin);
      const to = Math.min(high, line.orientation === "vertical" ? line.yMax : line.xMax);
      return to > from ? [[from, to] as const] : [];
    })
    .sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let reach = low;
  for (const [from, to] of spans) {
    if (to <= reach) continue;
    covered += to - Math.max(from, reach);
    reach = to;
  }
  return high > low ? covered / (high - low) : 0;
}

/** What the family reads of one wide stroke among the page's segments: its width, and the share of each of its two long
 *  sides that a thin rule of the page runs along. */
export function shadingStrokeFacts(
  stroke: LineSegment,
  segments: readonly LineSegment[],
): ShadingStrokeFacts | undefined {
  const painted = paintedArea(stroke);
  if (painted === undefined) return undefined;
  const { area, vertical } = painted;
  const rules = segments.filter((segment) => segment !== stroke && (segment.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS);
  const length: [number, number] = vertical ? [area.yMin, area.yMax] : [area.xMin, area.xMax];
  const [first, second] = vertical ? [area.xMin, area.xMax] : [area.yMin, area.yMax];
  const distance = CELL_SHADING_STROKE.sideOnRulePt;
  return {
    width: stroke.thickness ?? 0,
    sidesRuled: [
      ruledShare(rules, vertical, first, length, distance),
      ruledShare(rules, vertical, second, length, distance),
    ],
  };
}

/** `segments` with each stroke of `strokes` the family reads as a cell's shading replaced by the edges of the area it
 *  paints, each edge cut by its `clipEdge` (the clip in force when it was painted). */
export function withCellShadingStrokes(
  segments: readonly LineSegment[],
  strokes: ReadonlyMap<LineSegment, (edge: LineSegment) => LineSegment | undefined>,
): LineSegment[] {
  if (strokes.size === 0) return [...segments];
  return segments.flatMap((segment) => {
    const clipEdge = strokes.get(segment);
    if (clipEdge === undefined) return [segment];
    const facts = shadingStrokeFacts(segment, segments);
    if (facts === undefined || !CELL_SHADING_STROKE.applies(facts)) return [segment];
    return areaEdges(paintedArea(segment)!.area).flatMap((edge) => clipEdge(edge) ?? []);
  });
}
