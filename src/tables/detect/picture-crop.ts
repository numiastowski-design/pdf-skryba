/** Which part of a picture the page shows: its box cut to the clip, and the shares of its own width and height that box
 *  keeps (`PictureCrop`, whose pixels `extractor/pdf-image-window.ts#cropPixels` cuts).
 *  In the tables module since 11/12/2026 (split from `extractor/pdf-image-window.ts`): its one caller is the page walk
 *  that records the pictures (`./pdf-table-detector.ts#recordImage`), so `MIN_CROP_PT` is this module's own.
 *  NOT here: the clip itself (`extractor/pdf-visible-marks.ts#cutToClip`), the pixels of the window and their encoding
 *  (`extractor/pdf-image-window.ts`). */

import { applyMatrix, type Matrix2D } from "doc-ir/internal";
import type { PictureCrop } from "../../extractor/pdf-image-window";
import { cutToClip, type MarkBox } from "../../extractor/pdf-visible-marks";

/** A clip taking at most this much (pt) from every edge of a picture cuts nothing. Starting value to calibrate, between
 *  two populations of `31-Guide` p1: the rounding of the uncropped logos (0.05 to 0.10 pt) and the real crops (6.3 pt
 *  at the Préfet's foot, 52 to 140 pt around the GIEE logo). */
export const MIN_CROP_PT = 1;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** The part of the picture painted through `matrix` that the visible box `visible` (the picture cut to its clip) keeps;
 *  `undefined` when it keeps it all, within `MIN_CROP_PT`, or when the picture is turned (its pixels' axes are no
 *  longer the page's: the box is still cut, the pixels are left whole). */
export function pictureCrop(matrix: Matrix2D, visible: MarkBox): PictureCrop | undefined {
  const { a, b, c, d, e, f } = matrix;
  if (b !== 0 || c !== 0 || a === 0 || d === 0) return undefined;
  const sheet = {
    xMin: Math.min(e, e + a),
    xMax: Math.max(e, e + a),
    yMin: Math.min(f, f + d),
    yMax: Math.max(f, f + d),
  };
  const taken = Math.max(
    visible.xMin - sheet.xMin,
    sheet.xMax - visible.xMax,
    visible.yMin - sheet.yMin,
    sheet.yMax - visible.yMax,
  );
  if (!(taken > MIN_CROP_PT)) return undefined;
  // The unit square's u runs along the pixels' columns, v up from their last row (§8.9.4: row 0 is painted at v = 1).
  const [u0, u1] = [(visible.xMin - e) / a, (visible.xMax - e) / a].map(clamp).sort((p, q) => p - q) as [
    number,
    number,
  ];
  const [v0, v1] = [(visible.yMin - f) / d, (visible.yMax - f) / d].map(clamp).sort((p, q) => p - q) as [
    number,
    number,
  ];
  return { left: u0, right: u1, top: 1 - v1, bottom: 1 - v0 };
}

/** A picture painted through `matrix` (ISO 32000-1 §8.9.4: the unit square's two opposite corners through the CTM),
 *  its box cut to `clip` (a clip that keeps nothing leaves the box whole), and the window that cut keeps (`pictureCrop`). */
export function pictureWindow(
  matrix: Matrix2D,
  clip: MarkBox | undefined,
): { shown: MarkBox; crop: PictureCrop | undefined } {
  const origin = applyMatrix(matrix, 0, 0);
  const corner = applyMatrix(matrix, 1, 1);
  const sheet = {
    xMin: Math.min(origin.x, corner.x),
    xMax: Math.max(origin.x, corner.x),
    yMin: Math.min(origin.y, corner.y),
    yMax: Math.max(origin.y, corner.y),
  };
  const shown = cutToClip(sheet, clip) ?? sheet;
  return { shown, crop: pictureCrop(matrix, shown) };
}
