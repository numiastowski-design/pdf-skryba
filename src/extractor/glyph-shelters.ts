/** WHAT SHELTERS A WHITE GLYPH on a page: the boxes of what was painted before it and is seen (fills, images, a dark
 *  stencil, a shading over its clip or the whole page), each cut to the clip in force as a visible mark is
 *  (`./pdf-visible-marks.ts#cutToClip`, global split finding 7, 12/12/2026), and the bounded test of a glyph's middle
 *  against them. Moved out of
 *  `./glyph-positions.ts` on 11/12/2026 (counter-review: the file held three roles), with a cap on the tests.
 *  Decides: the two caps against a hostile page, on the boxes kept and on the tests spent; past either, no white glyph of
 *  the page is called bare (bias « we publish »).
 *  NOT here: which painting shelters (the colour, the operators) and which glyph is white (`./glyph-positions.ts`, which
 *  calls these functions). */
import { computeMaximum, computeMinimum } from "../util";
import { applyMatrix, type Matrix2D } from "doc-ir/internal";
import type { PageBox } from "./pdf-form-window";
import { cutToClip, isSeenFill } from "./pdf-visible-marks";

/** HOW MANY SHELTER BOXES A PAGE KEEPS. Each white glyph is tested against every box, so a page of
 *  B boxes and G white glyphs costs B x G. Past the cap no box is kept and no white glyph of the page is dropped: the
 *  bias is « we publish ». Starting value to calibrate. */
export const MAX_SHELTER_BOXES_PER_PAGE = 20_000;

/** HOW MANY BOX TESTS A PAGE'S WHITE GLYPHS MAY SPEND (counter-review of 11/12/2026): the box cap alone leaves B x G
 *  unbounded in G, the white glyphs, up to 20 000 tests per glyph. Past it the next white glyphs of the page are kept
 *  (bias « we publish »). Starting value to calibrate, measured on 11/12/2026 over the 120-PDF corpus: the most a real
 *  page spends is 44 828 (014-leeds), 20 documents of 120 spend any; the cap is 45 times that. */
export const MAX_SHELTER_TESTS_PER_PAGE = 2_000_000;

/** The shelters of one page, as its walk paints. */
export interface ShelterList {
  readonly boxes: PageBox[];
  /** Set once the boxes or the tests reach their cap: from then on no white glyph is dropped. */
  isFull: boolean;
  /** The box tests the page's white glyphs have spent so far. */
  tests: number;
}

export const createShelterList = (): ShelterList => ({ boxes: [], isFull: false, tests: 0 });

/** A shading (`sh`) paints its whole clip: that window when one is in force, else the whole page. Counted against the
 *  page's cap like any box (a hostile page of `sh` alone stays bounded). */
export function shelterWholePage(list: ShelterList, clip: PageBox | undefined = undefined): void {
  if (list.boxes.length >= MAX_SHELTER_BOXES_PER_PAGE) {
    list.isFull = true;
    return;
  }
  list.boxes.push(
    clip === undefined ? { xMin: -Infinity, xMax: Infinity, yMin: -Infinity, yMax: Infinity } : { ...clip },
  );
}

/** The box of these points, under the CTM, joins what shelters white text drawn after it. */
export function rememberShelterBox(
  list: ShelterList,
  ctm: Matrix2D,
  points: readonly { x: number; y: number }[],
  clip: PageBox | undefined = undefined,
): void {
  if (points.length === 0) return;
  if (list.boxes.length >= MAX_SHELTER_BOXES_PER_PAGE) {
    list.isFull = true;
    return;
  }
  const placed = points.map((point) => applyMatrix(ctm, point.x, point.y));
  // Only its part inside the clip in force shows, as for a visible mark (`./pdf-visible-marks.ts#cutToClip`).
  const shown = cutToClip(
    {
      xMin: computeMinimum(placed, (point) => point.x),
      xMax: computeMaximum(placed, (point) => point.x),
      yMin: computeMinimum(placed, (point) => point.y),
      yMax: computeMaximum(placed, (point) => point.y),
    },
    clip,
  );
  if (shown !== undefined) list.boxes.push(shown);
}

/** Whether a glyph's MIDDLE lies over no shelter, the tests spent; false once a cap is reached (« we publish »). */
export function isOnBarePage(list: ShelterList, glyph: PageBox): boolean {
  if (list.isFull) return false;
  if (list.tests + list.boxes.length > MAX_SHELTER_TESTS_PER_PAGE) {
    list.isFull = true;
    return false;
  }
  list.tests += list.boxes.length;
  const x = (glyph.xMin + glyph.xMax) / 2;
  const y = (glyph.yMin + glyph.yMax) / 2;
  return !list.boxes.some((box) => x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax);
}

const FILL_PAINTS = new Set(["fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke"]);
/** The paints that show ink without filling: mode 7 is judged on them too (a title clipped, then stroked). */
const STROKE_PAINTS = new Set(["stroke", "closeStroke"]);
const UNIT_SQUARE = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
const IMAGE_PAINTS = new Set(["paintImageXObject", "paintInlineImageXObject"]);

/** What the painting operators read of the graphics state. */
export interface PaintState {
  readonly ctm: Matrix2D;
  readonly fillColour: string | undefined;
  readonly fillAlpha: number;
  readonly window: PageBox | undefined;
}

/** What shelters a white glyph: what the visible marks call painted (`./pdf-visible-marks.ts#isSeenFill`: not white,
 *  not at opacity 0), cut to its clip — the paths filled, the images painted, a stencil painted dark, a shading. Unlike a
 *  visible mark, the page background shelters: white text on a dark full-page background is seen.
 *  Returns whether the operator paints ink (a mode 7 glyph is judged on it: fills, strokes, images, shadings), or
 *  `undefined` when it is no painting operator. */
export function rememberPainting(
  list: ShelterList,
  op: string,
  args: unknown,
  { ctm, fillColour, fillAlpha, window }: PaintState,
): boolean | undefined {
  // An UNKNOWN colour (`setFillColourUnknown`: a space we do not convert, a pattern) counts as seen: the bias is
  // « we publish », so what it paints shelters the white text above it.
  if (op === "paintShading") {
    // `sh` paints its whole clip: the window in force, else the whole page from here on.
    if (fillAlpha > 0) shelterWholePage(list, window);
    return true;
  }
  if (op === "constructPath") {
    if (isSeenFill(fillColour, fillAlpha)) rememberFilledPath(list, args, ctm, window);
    const paint = (args as { paint?: string } | null)?.paint;
    return paint !== undefined && (FILL_PAINTS.has(paint) || STROKE_PAINTS.has(paint));
  }
  // A stencil is painted with the fill colour: a white one paints nothing we count.
  if (IMAGE_PAINTS.has(op) || (op === "paintImageMaskXObject" && isSeenFill(fillColour, 1))) {
    // An image is drawn in the unit square under the CTM (§8.9.4).
    if (fillAlpha > 0) rememberShelterBox(list, ctm, UNIT_SQUARE, window);
    return true;
  }
  return undefined;
}

/** A path FILLED (the caller checked its colour is seen): its box, in page space, joins what shelters white text drawn
 *  after it. The box is the path's `minMax` (curves included — a disc is all curves, and the decoded subpaths stop at
 *  the first), else its decoded points. */
function rememberFilledPath(list: ShelterList, args: unknown, ctm: Matrix2D, window: PageBox | undefined): void {
  const path = args as { paint?: string; subpaths?: { x: number; y: number }[][]; minMax?: number[] } | null;
  if (path === null || typeof path !== "object" || path.paint === undefined || !FILL_PAINTS.has(path.paint)) return;
  const box = path.minMax;
  if (box !== undefined && box.length === 4) {
    const corners = [
      { x: box[0]!, y: box[1]! },
      { x: box[2]!, y: box[1]! },
      { x: box[2]!, y: box[3]! },
      { x: box[0]!, y: box[3]! },
    ];
    rememberShelterBox(list, ctm, corners, window);
    return;
  }
  if (Array.isArray(path.subpaths)) rememberShelterBox(list, ctm, path.subpaths.flat(), window);
}
