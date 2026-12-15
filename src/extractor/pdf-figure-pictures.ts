/** The pixels of the pictures a vector figure draws again (`figures/figure-svg.ts#ImageHref`): a page's picture, read by
 *  our reader (`pdf-source.ts#readImage`), encoded as a PNG under the document's encoding budget
 *  (`images/pdf-image-window.ts#encodeWindow`, shared with the published pictures: a picture is encoded once), then
 *  written as a `data:` URL. A picture not read, not writable or over the budget has none: the figure is drawn without it. */

import type { ImageHref } from "../figures";
import { encodeWindow, type EncodeBudget } from "../images";
import { encodePixels } from "./pdf-page-figures";
import type { PdfSourcePage } from "./pdf-source";

/** Bytes turned into text per call to `String.fromCharCode`: under the engines' bound on a call's arguments. */
const CHUNK_BYTES = 0x8000;

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let at = 0; at < bytes.length; at += CHUNK_BYTES)
    binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK_BYTES));
  return btoa(binary);
};

/** The `data:` URL of each picture of `page` a figure asks for, by resource name, each encoded once. */
export function figurePictures(page: PdfSourcePage, budget: EncodeBudget): ImageHref {
  const urls = new Map<string, string | undefined>();
  return (name) => {
    if (urls.has(name)) return urls.get(name);
    const whole = page.readImage(name);
    const png = whole === undefined ? undefined : encodeWindow(whole, undefined, "png-deflate", encodePixels, budget);
    const url = png === undefined || png === "over-budget" ? undefined : `data:image/png;base64,${toBase64(png)}`;
    urls.set(name, url);
    return url;
  };
}
