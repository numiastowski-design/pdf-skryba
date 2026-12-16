/** The window a page's clip cuts in a picture: what of it the page shows (07/12/2026, the owner's word: « stay true to
 *  the PDF »). A picture is published as the page shows it, never with what its author cropped away: a logo whose clip
 *  stops at its foot, a screenshot cropped in Word whose hidden part the PDF still holds.
 *  Decides: the pixels of a window (`cropPixels`); that a window is encoded ONCE per picture, under the document's budget
 *  (`encodeWindow`). Mechanism only: no threshold of a family.
 *  NOT here: the clip itself (`pdf-visible-marks.ts#cutToClip`), which share of a picture a clip lets through and where
 *  the picture's box is born (`tables/detect/picture-crop.ts`, split from here on 11/12/2026 with its `MIN_CROP_PT`:
 *  its one caller is the tables' page walk), the encoding (`pdf-page-figures.ts`). */

import type { PdfImageData } from "../extractor/pdf-images";
import { MAX_DOCUMENT_BYTES } from "../extractor/pdf-objects/bounds";

/** Shares of the picture's own width (`left`, `right`) and height (`top`, `bottom`, row 0 at the top), each in [0, 1]. */
export interface PictureCrop {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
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

/** The encodings of each picture's pixel data, by encoder and window. Keyed on the DATA: the reader hands a new wrapper
 *  on every read, around the store's one array (counter-review of 16/12/2026). Weak: they go with the document's cache
 *  entry. */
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
  let encodings = encodedByPixels.get(whole.data);
  if (encodings === undefined) {
    encodings = new Map();
    encodedByPixels.set(whole.data, encodings);
  }
  if (encodings.has(key)) return encodings.get(key);
  if (whole.data.length > budget.left) return "over-budget";
  budget.left -= whole.data.length;
  const encoded = encode(crop === undefined ? whole : (cropPixels(whole, crop) ?? whole));
  encodings.set(key, encoded);
  return encoded;
}
