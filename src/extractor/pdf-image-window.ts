/** The window a page's clip cuts in a picture: what of it the page shows (07/12/2026, the owner's word: « stay true to
 *  the PDF »). A picture is published as the page shows it, never with what its author cropped away: a logo whose clip
 *  stops at its foot, a screenshot cropped in Word whose hidden part the PDF still holds.
 *  Decides: the shares of the picture's own width and height a clip lets through (`pictureCrop`), and the pixels of that
 *  window (`cropPixels`); that a window is encoded ONCE per picture, under the document's budget (`encodeWindow`).
 *  NOT here: the clip itself (`pdf-visible-marks.ts#cutToClip`), where the picture's box is born
 *  (`tables/detect/pdf-table-detector.ts#recordImage`), the encoding (`pdf-page-figures.ts`). */

import type { Matrix2D } from "../layout/geometry";
import type { MarkBox } from "./pdf-visible-marks";
import type { PdfImageData } from "./pdf-images";
import { MAX_DOCUMENT_BYTES } from "./pdf-objects/bounds";

/** Shares of the picture's own width (`left`, `right`) and height (`top`, `bottom`, row 0 at the top), each in [0, 1]. */
export interface PictureCrop {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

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

/** The pixels of the window, widened to whole pixels; `undefined` for a 1-bit picture (its bits are packed by row: it
 *  is left whole) or a window with no pixel. */
export function cropPixels(pixels: PdfImageData, crop: PictureCrop): PdfImageData | undefined {
  if (pixels.format === "gray-1") return undefined;
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  const { width, height, data } = pixels;
  const x0 = Math.floor(crop.left * width);
  const x1 = Math.ceil(crop.right * width);
  const y0 = Math.floor(crop.top * height);
  const y1 = Math.ceil(crop.bottom * height);
  if (x1 <= x0 || y1 <= y0 || data.length < width * height * channels) return undefined;
  const out = new Uint8Array((x1 - x0) * (y1 - y0) * channels);
  let at = 0;
  for (let y = y0; y < y1; y += 1)
    for (let index = (y * width + x0) * channels; index < (y * width + x1) * channels; index += 1)
      out[at++] = data[index]!;
  return { width: x1 - x0, height: y1 - y0, format: pixels.format, data: out };
}

/** What our reader may encode ITSELF in one reading: the bytes of the pictures it crops and encodes, each picture
 *  charged once per window. The same ceiling as the bytes it inflates (`MAX_DOCUMENT_BYTES`): past it, a picture is lost
 *  as too large, never encoded (review of 07/12/2026: a page placing one big picture 1 000 times under a clip, in 40 kB
 *  of stream, re-encoded it each time, about 200 s, outside every budget). */
export interface EncodeBudget {
  left: number;
}
export const createEncodeBudget = (): EncodeBudget => ({ left: MAX_DOCUMENT_BYTES });

/** The encodings of each pixel object, by encoder and window. Weak: they go with the document's cache entry, which hands
 *  back the SAME pixel object for every placement of a picture. */
const encodedByPixels = new WeakMap<object, Map<string, Uint8Array | undefined>>();

/** `whole`'s window (`crop`, or the whole picture) encoded by `encode`, ONCE per picture, encoder (`kind`) and window;
 *  each new encoding is charged the whole picture's bytes (what the crop walks), and past `budget` gives `"over-budget"`
 *  without encoding. `undefined` when the encoder cannot write the format. */
export function encodeWindow(
  whole: PdfImageData,
  crop: PictureCrop | undefined,
  kind: string,
  encode: (pixels: PdfImageData) => Uint8Array | undefined,
  budget: EncodeBudget,
): Uint8Array | "over-budget" | undefined {
  const window =
    crop === undefined
      ? "whole"
      : `${String(crop.left)}|${String(crop.right)}|${String(crop.top)}|${String(crop.bottom)}`;
  const key = `${kind}|${window}`;
  let encodings = encodedByPixels.get(whole);
  if (encodings === undefined) {
    encodings = new Map();
    encodedByPixels.set(whole, encodings);
  }
  if (encodings.has(key)) return encodings.get(key);
  if (whole.data.length > budget.left) return "over-budget";
  budget.left -= whole.data.length;
  const encoded = encode(crop === undefined ? whole : (cropPixels(whole, crop) ?? whole));
  encodings.set(key, encoded);
  return encoded;
}
