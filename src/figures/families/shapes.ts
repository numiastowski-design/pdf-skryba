/** The shapes the families of a figure's ink read: a box, a curved fill, a stroke, and the box of some points.
 *  Decides: nothing. Called by: `./curve-facts.ts`, `./rectangle-facts.ts`, `./ink-facts.ts`. Pure. */

export type Point = { readonly x: number; readonly y: number };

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
