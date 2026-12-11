/** THE WINDOW A FORM XOBJECT SHOWS: its `/BBox` clips everything it draws (ISO 32000-1 §8.10.1). A datasheet may place a
 *  whole CAD sheet, title block included, and show one window of it (sd-4979761 p5): without the window, the hidden
 *  words of the title block were published, and its hidden strokes drew a false table over the page.
 *  Decides: the window in page space (nested forms intersect), and whether a box is wholly outside it.
 *  NOT here: reading the `/BBox` operand (`./pdf-ops.ts#readFormBBox`); the clipping paths (`W n`), which narrow the same
 *  window (`./pdf-visible-marks.ts#narrowClip`); what the walks do with a hidden glyph or stroke (`./glyph-positions.ts`,
 *  `tables/detect/pdf-table-detector.ts`).
 *  Written limit: a window turned by the matrix is taken as its bounding box, so it shows a little more than it should,
 *  never less. */

import { applyMatrix, type Matrix2D } from "../layout/geometry";

/** A box in page space (default user space, y upwards). */
export interface PageBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** The window of a form in page space: its `/BBox` through `formCtm` (the CTM once the form's `/Matrix` is applied),
 *  intersected with `outer`, the window of an enclosing form. Without a box, `outer` stays: nothing more is clipped. The
 *  intersection of two windows that do not meet is EMPTY (min above max), and hides everything. */
export function formWindow(
  bbox: readonly [number, number, number, number] | undefined,
  formCtm: Matrix2D,
  outer: PageBox | undefined,
): PageBox | undefined {
  if (bbox === undefined) return outer;
  const [x0, y0, x1, y1] = bbox;
  const corners = [
    applyMatrix(formCtm, x0, y0),
    applyMatrix(formCtm, x1, y0),
    applyMatrix(formCtm, x0, y1),
    applyMatrix(formCtm, x1, y1),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const own = { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
  if (outer === undefined) return own;
  return {
    xMin: Math.max(own.xMin, outer.xMin),
    xMax: Math.min(own.xMax, outer.xMax),
    yMin: Math.max(own.yMin, outer.yMin),
    yMax: Math.min(own.yMax, outer.yMax),
  };
}

/** Is a box wholly outside the window? Touching its edge is inside: a glyph on the border shows. */
export const isOutsideWindow = (box: PageBox, window: PageBox | undefined): boolean =>
  window !== undefined &&
  (window.xMin > window.xMax ||
    window.yMin > window.yMax ||
    box.xMax < window.xMin ||
    box.xMin > window.xMax ||
    box.yMax < window.yMin ||
    box.yMin > window.yMax);
