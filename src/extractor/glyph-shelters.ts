/** WHAT SHELTERS A WHITE GLYPH on a page: the boxes of what was painted before it in a non-white colour (fills, images,
 *  a dark stencil, a shading over the whole page), and the bounded test of a glyph's middle against them. Moved out of
 *  `./glyph-positions.ts` on 11/12/2026 (counter-review: the file held three roles), with a cap on the tests.
 *  Decides: the two caps against a hostile page, on the boxes kept and on the tests spent; past either, no white glyph of
 *  the page is called bare (bias « we publish »).
 *  NOT here: which painting shelters (the colour, the operators) and which glyph is white (`./glyph-positions.ts`, which
 *  calls these functions). */
import { computeMaximum, computeMinimum } from "../util";
import { applyMatrix, type Matrix2D } from "doc-ir/internal";
import type { PageBox } from "./pdf-form-window";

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

/** A painting whose box is unknown (`sh` paints the whole clip, which is not tracked) shelters the whole page. */
export function shelterWholePage(list: ShelterList): void {
  list.boxes.push({ xMin: -Infinity, xMax: Infinity, yMin: -Infinity, yMax: Infinity });
}

/** The box of these points, under the CTM, joins what shelters white text drawn after it. */
export function rememberShelterBox(
  list: ShelterList,
  ctm: Matrix2D,
  points: readonly { x: number; y: number }[],
): void {
  if (points.length === 0) return;
  if (list.boxes.length >= MAX_SHELTER_BOXES_PER_PAGE) {
    list.isFull = true;
    return;
  }
  const placed = points.map((point) => applyMatrix(ctm, point.x, point.y));
  list.boxes.push({
    xMin: computeMinimum(placed, (point) => point.x),
    xMax: computeMaximum(placed, (point) => point.x),
    yMin: computeMinimum(placed, (point) => point.y),
    yMax: computeMaximum(placed, (point) => point.y),
  });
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
