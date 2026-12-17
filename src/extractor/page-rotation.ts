/** THE PAGE AS IT IS SHOWN. A page's `/Rotate` (ISO 32000-1 §7.7.3.3, Table 30) turns it clockwise for display, by a
 *  multiple of 90°; its content stays written in user space. Read unturned, a landscape table set on a `/Rotate 90`
 *  page is sideways: every run is rotated text, which the geometry leaves out (`PdfTextRun.isRotated`), so no grid is
 *  ever looked for (`47-GrandSoissons` pp. 29-40, 17/12/2026: each amortisation table came out as one paragraph of
 *  numbers). A viewer composes the turn into the base matrix; so do we, once, before any reading: the page's operators
 *  open on the turn (a `transform`, which the glyph reader and the page walk both compose), its view box and its links
 *  are turned with it. Everything downstream then measures the page as the eye sees it.
 *  Decides: the shown frame of a page — its matrix and its box, with its bottom-left corner at the origin.
 *  NOT here: reading `/Rotate` (`pdf-objects/document.ts`, normalised to 0, 90, 180 or 270), the readers themselves.
 *  Called by: `pdf-source.ts`. */
import type { Matrix2D } from "doc-ir/internal";
import type { PdfOperator } from "./pdf-ops";
import type { PdfLinkAnnotation } from "./pdf-source";

type Box = readonly [number, number, number, number];

/** The frame a page is read in: `matrix` maps user space onto the shown page, absent for an upright page (identity). */
export interface DisplayFrame {
  readonly view: Box;
  readonly matrix?: Matrix2D;
}

/** The shown frame of a page whose view box is `visibleBox` (corners normalised) and whose turn is `rotation`. */
export function displayFrameOf(page: { readonly visibleBox: Box; readonly rotation: number }): DisplayFrame {
  const [x0, y0, x1, y1] = page.visibleBox;
  const width = x1 - x0;
  const height = y1 - y0;
  switch (page.rotation) {
    case 90:
      // Clockwise: the user top edge shows on the right, the user left edge on top.
      return { view: [0, 0, height, width], matrix: { a: 0, b: -1, c: 1, d: 0, e: -y0, f: x1 } };
    case 180:
      return { view: [0, 0, width, height], matrix: { a: -1, b: 0, c: 0, d: -1, e: x1, f: y1 } };
    case 270:
      return { view: [0, 0, height, width], matrix: { a: 0, b: 1, c: -1, d: 0, e: y1, f: -x0 } };
    default:
      return { view: page.visibleBox };
  }
}

/** The page's operators in the shown frame: the same array for an upright page. */
export function operatorsInDisplayFrame(frame: DisplayFrame, ops: PdfOperator[]): PdfOperator[] {
  return frame.matrix === undefined ? ops : [{ operator: "transform", operands: frame.matrix }, ...ops];
}

/** The page's links in the shown frame, each rectangle turned and its corners normalised again. */
export function linksInDisplayFrame(frame: DisplayFrame, links: PdfLinkAnnotation[]): PdfLinkAnnotation[] {
  const m = frame.matrix;
  if (m === undefined) return links;
  return links.map(({ url, rect: [x0, y0, x1, y1] }) => {
    const [ax, ay] = [m.a * x0 + m.c * y0 + m.e, m.b * x0 + m.d * y0 + m.f];
    const [bx, by] = [m.a * x1 + m.c * y1 + m.e, m.b * x1 + m.d * y1 + m.f];
    return { url, rect: [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)] };
  });
}

/** The page box of the shown view, as the page's `width`, `height` and `bottom`. */
export function shownPageBox(page: { readonly visibleBox: Box; readonly rotation: number }): {
  width: number;
  height: number;
  bottom: number;
} {
  const [x0, y0, x1, y1] = displayFrameOf(page).view;
  return { width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), bottom: Math.min(y0, y1) };
}
