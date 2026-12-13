/** A STENCIL MASK (`/ImageMask true`, ISO 32000-1 §8.9.6.2) as the object the image reader takes: a one-bit
 *  picture that is not a colour picture at all — it says, for each pixel, « paint the current fill colour here » or
 *  « leave the page showing ». A monochrome logo, a stamp, a rule. Decoded here as RGBA, 32 bits: the fill colour
 *  where it paints, fully transparent elsewhere.
 *  Decided here: a sample of 0 paints and a 1 does not (`/Decode [0 1]`, the default); `/Decode [1 0]` swaps them
 *  (§8.9.6.2). Rows are padded to the byte, which `unpackSamples` undoes. The colour comes from the PAGE's graphics
 *  state at the moment of the painting, read by the boundary (`pdf-source.ts`), because a stencil mask has no colour
 *  of its own — the same stencil mask painted twice in two colours is two different pictures.
 *  🔴 WHY IT EXISTS: without it a stencil mask would leave the page in SILENCE, neither published nor counted.
 *  A stencil mask coded with `CCITTFaxDecode` is read too (13/12/2026, L'Alouette `sd-2479793` p1 and p4: a lark and a
 *  drawing left unread): the filter's output samples, as the soft masks read them (`pdf-smask.ts`).
 *  LIMIT, written: a depth other than one bit is not a stencil mask at all (§8.9.6.2: `BitsPerComponent` shall be 1); it
 *  keeps the cause `mask` at the counter, which says to look.
 *  NOT here: where the colour comes from (`pdf-source.ts`), the PNG (`png.ts`), the placement (`pdf-page-figures.ts`). */

import { readSingleFilter } from "./pdf-objects/document";
import { decodeCcittPlane } from "./pdf-smask";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfStream } from "./pdf-objects/objects";
import type { DecodedImageObject } from "./pdf-ccitt-images";
import {
  readObjectReferenceKey,
  decodeArrayOf,
  readName,
  readNumber,
  isImageSizeAllowed,
  type PictureScope,
  unpackSamples,
} from "./pdf-image-pixels";

/** The three bytes of a `#rrggbb` colour, or `undefined` for anything else. A stencil mask without a colour we can read
 *  is not guessed: black would be a colour the document never asked for. */
function parseHexColour(colour: string | undefined): readonly [number, number, number] | undefined {
  if (colour === undefined || !/^#[0-9a-f]{6}$/i.test(colour)) return undefined;
  return [
    Number.parseInt(colour.slice(1, 3), 16),
    Number.parseInt(colour.slice(3, 5), 16),
    Number.parseInt(colour.slice(5, 7), 16),
  ];
}

/** Whether the dictionary is a stencil mask this module reads: an image mask of one bit, Flate-, CCITT- or uncoded. */
function isStencilSupported(doc: PdfObjectsDocument, dict: PdfDictionary): boolean {
  if (readName(doc.resolve(dict.get("Subtype"))) !== "Image") return false;
  // By its value: `/ImageMask false` is no stencil mask. An ordinary image reaching this module would otherwise be
  // painted as a stencil mask, in one colour.
  const imageMask = doc.resolve(dict.get("ImageMask"));
  if (imageMask?.kind !== "bool" || !imageMask.value) return false;
  const bitsPerComponent = readNumber(doc.resolve(dict.get("BitsPerComponent")));
  if (bitsPerComponent !== undefined && bitsPerComponent !== 1) return false;
  const filter = readSingleFilter(doc, dict);
  return filter === undefined || filter === "FlateDecode" || filter === "CCITTFaxDecode";
}

/** The RGBA pixels: the colour where the stencil mask paints, fully transparent where it does not. */
function buildPixels(
  samples: Uint8Array,
  rgb: readonly [number, number, number],
  paintsOn: number,
  pixels: number,
): Uint8Array {
  const data = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i += 1) {
    if (samples[i] !== paintsOn) continue;
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

/** A stencil mask's size and the sample value that paints (0 or 1). */
interface StencilLayout {
  readonly width: number;
  readonly height: number;
  readonly paintsOn: number;
}

/** The size and the sample that PAINTS, or `undefined` when the stencil mask is not one we read. §8.9.6.2: the default
 *  `/Decode` of an image mask is [0 1], so a sample of 0 paints; [1 0] swaps them. */
function readStencilLayout(doc: PdfObjectsDocument, dict: PdfDictionary): StencilLayout | undefined {
  if (!isStencilSupported(doc, dict)) return undefined;
  const width = readNumber(doc.resolve(dict.get("Width")));
  const height = readNumber(doc.resolve(dict.get("Height")));
  if (width === undefined || height === undefined || !isImageSizeAllowed(width, height)) return undefined;
  const decodes = decodeArrayOf(doc, dict, 1);
  if (decodes === null) return undefined;
  return { width, height, paintsOn: decodes?.[0]?.[0] === 1 ? 1 : 0 };
}

/** The stencil mask's samples, one byte each (one bit unpacked), or `undefined` on a refusal of the reader. */
function readSamples(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  width: number,
  height: number,
): Uint8Array | undefined {
  try {
    if (readSingleFilter(doc, stream.dictionary) === "CCITTFaxDecode")
      return readCcittSamples(doc, stream, width, height);
    return unpackSamples(doc.readStreamBytes(stream), width, height, 1, 1);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
}

/** A CCITT stencil mask's samples, one byte each: the filter's output bit (`./pdf-smask.ts#decodeCcittPlane`), a
 *  missing row repeating the last one as the soft masks do. */
function readCcittSamples(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  width: number,
  height: number,
): Uint8Array | undefined {
  const image = decodeCcittPlane(doc, stream, height);
  if (image === undefined) return undefined;
  const samples = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = Math.min(y, image.rows - 1);
    for (let x = 0; x < width; x += 1)
      samples[y * width + x] = ((image.bits[row * image.pitch + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
  }
  return samples;
}

/** The stencil mask `name` of the page, painted in `colour`, as the object the image reader takes (RGBA), or
 *  `undefined` when it is not one we read. */
export function decodeStencilImageObject(
  doc: PdfObjectsDocument,
  scope: PictureScope,
  name: string,
  kinds: { rgba: number },
  colour: string | undefined,
): DecodedImageObject | undefined {
  const rgb = parseHexColour(colour);
  if (rgb === undefined) return undefined;
  const declared = doc.resolveDictionary(scope.resources?.get("XObject"))?.get(name);
  const stream = doc.resolve(declared);
  if (stream?.kind !== "stream") return undefined;
  const layout = readStencilLayout(doc, stream.dictionary);
  if (layout === undefined) return undefined;
  const samples = readSamples(doc, stream, layout.width, layout.height);
  if (samples === undefined) return undefined;
  const data = buildPixels(samples, rgb, layout.paintsOn, layout.width * layout.height);
  return { ref: readObjectReferenceKey(declared), width: layout.width, height: layout.height, kind: kinds.rgba, data };
}
