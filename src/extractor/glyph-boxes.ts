/** WHERE A GLYPH STANDS: the pure geometry of one glyph, from the matrices the walk computes (ISO 32000-2 §9.4.4).
 *  Decides: its box on the page, and how far the text rise moved its origin.
 *  NOT here: the walk itself (`./glyph-positions.ts#readGlyphs`), which calls these functions. */
import { applyMatrix, composeMatrix, type Matrix2D } from "doc-ir/internal";
import type { PageBox } from "./pdf-form-window";

/** The box a glyph covers on the page: from its origin to the next, and up by its height along the text's vertical
 *  (the rendering matrix's second column), so a turned glyph gives the box of its four corners. */
export function glyphBox(
  origin: { x: number; y: number },
  next: { x: number; y: number },
  rendering: Matrix2D,
): PageBox {
  const xs = [origin.x, next.x, origin.x + rendering.c, next.x + rendering.c];
  const ys = [origin.y, next.y, origin.y + rendering.d, next.y + rendering.d];
  return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
}

const NO_RISE: Readonly<{ x: number; y: number }> = Object.freeze({ x: 0, y: 0 });

/** How far the text rise moved the origin: the gap to where the same glyph would sit with a rise of zero. */
export function measureRiseShift(
  rise: number,
  textSpaceParameters: Matrix2D,
  textToDevice: Matrix2D,
  origin: { x: number; y: number },
): { x: number; y: number } {
  if (rise === 0) return NO_RISE;
  const flat = applyMatrix(composeMatrix({ ...textSpaceParameters, f: 0 }, textToDevice), 0, 0);
  return { x: origin.x - flat.x, y: origin.y - flat.y };
}
