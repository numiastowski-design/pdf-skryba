/** WHAT IS MEASURED on one group of touching marks and the marks around it, beyond its solids and its oblique strokes
 *  (which `../vector-figures.ts#inkFigures` counts itself): the scale a line chart draws, for the families of chart ink
 *  (`./index.ts`). Gridlines stand apart, farther than a touch (9.6 pt on 06 p63): they are read around the group.
 *  Decides: nothing. Called by: `./index.ts`. Pure. */
import type { Segment } from "./curve-facts";

/** A mark as the ink facts read it. */
export interface InkMark {
  readonly line?: Segment;
}

/** What is measured on ONE touch group of marks. */
export interface InkFacts {
  /** The oblique strokes of the group (the caller's rule, `../vector-figures.ts#isOblique`). */
  readonly obliques: number;
  /** The horizontal strokes around the group sharing one span that holds every oblique: a chart's gridlines. */
  readonly gridlines: number;
  /** The largest gap between two neighbouring gridlines less the smallest, pt (`Infinity` under three gridlines). */
  readonly gridGapSpread: number;
  /** The runs whose centre lies inside the gridlines' box: a scale holds none, a table's rows hold their cells. */
  readonly runsInsideGrid: number;
  /** Whether every oblique stroke lies inside the gridlines' box. */
  readonly obliquesOnGrid: boolean;
}

/** The horizontal strokes of a region, by span: each span's levels, sorted. Built once per region (`scalesOf`). */
export type Scales = ReadonlyMap<string, { left: number; right: number; ys: number[] }>;

/** Two horizontal strokes share a span when both their ends round to the same `SPAN_STEP_PT`. Starting value to
 *  calibrate (06 p63: the eleven gridlines end at the same 0.1 pt). */
const SPAN_STEP_PT = 0.5;
/** A stroke is horizontal when it rises by at most this. */
const LEVEL_PT = 0.5;

/** The scales of a region: its horizontal strokes grouped by span, in one pass. */
export function scalesOf(around: readonly InkMark[]): Scales {
  const scales = new Map<string, { left: number; right: number; ys: number[] }>();
  for (const { line } of around) {
    if (line === undefined || Math.abs(line.y2 - line.y1) > LEVEL_PT) continue;
    const [left, right] = [Math.min(line.x1, line.x2), Math.max(line.x1, line.x2)];
    const key = `${String(Math.round(left / SPAN_STEP_PT))}|${String(Math.round(right / SPAN_STEP_PT))}`;
    const scale = scales.get(key) ?? { left, right, ys: [] };
    scale.ys.push(Math.round(line.y1 * 100) / 100);
    scales.set(key, scale);
  }
  return scales;
}

/** The facts of one group: which of its marks are oblique (the caller's rule), the region's scales, and the centres of
 *  the page's runs. */
export function inkFactsOf<M extends InkMark>(
  group: readonly M[],
  scales: Scales,
  isOblique: (mark: M) => boolean,
  runCentres: readonly { x: number; y: number }[],
): InkFacts {
  const obliques = group.flatMap((mark) => (mark.line !== undefined && isOblique(mark) ? [mark.line] : []));
  const xs = obliques.flatMap((line) => [line.x1, line.x2]);
  let ys: number[] = [];
  let span = { left: Infinity, right: -Infinity };
  for (const scale of scales.values()) {
    const levels = [...new Set(scale.ys)];
    if (levels.length > ys.length && xs.every((x) => x >= scale.left && x <= scale.right)) {
      levels.sort((a, b) => a - b);
      ys = levels;
      span = scale;
    }
  }
  const gaps = ys.slice(1).map((y, index) => y - ys[index]!);
  const [bottom, top] = [ys[0] ?? Infinity, ys[ys.length - 1] ?? -Infinity];
  const inside = (x: number, y: number): boolean => x >= span.left && x <= span.right && y >= bottom && y <= top;
  return {
    obliques: obliques.length,
    gridlines: ys.length,
    gridGapSpread: gaps.length < 2 ? Infinity : Math.max(...gaps) - Math.min(...gaps),
    runsInsideGrid: runCentres.filter((centre) => inside(centre.x, centre.y)).length,
    obliquesOnGrid: obliques.every((line) => inside(line.x1, line.y1) && inside(line.x2, line.y2)),
  };
}
