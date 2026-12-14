/** The pixels of a Flate-coded or uncoded image XObject (ISO 32000-1 §8.9.5, `FlateDecode` §7.4.4), decoded here in the
 *  object shape the image reader takes (`pdf-images.ts`: width, height, kind, data): RGBA, 32 bits, when the picture
 *  carries a soft mask (`/SMask`, §11.6.5.3), and RGB, 24 bits, when it carries none.
 *  Decided here, for an image with 1, 2, 4 or 8 bits per component and no `/Decode`: a DeviceRGB, DeviceGray, ICCBased
 *  (N = 3 or 1) or Indexed picture. The colours are the samples themselves (a grey picture repeated in three channels,
 *  a lookup table read for an indexed one); the alpha, when there is a soft mask, is the mask's (`resampleSoftMaskAlpha`), not
 *  premultiplied.
 *  LIMIT, written: a picture whose `/SMask` is a stream we do not read (`isMaskSupported`) stays unreadable, rather than
 *  being published opaque — its transparency is part of what it shows.
 *  NOT here: the placement, the soft mask itself (`pdf-smask.ts`). */

import { readSingleFilter } from "./pdf-objects/document";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfStream } from "./pdf-objects/objects";
import type { PictureScope } from "./pdf-image-pixels";
import type { DecodedImageObject } from "./pdf-ccitt-images";
import { resampleSoftMaskAlpha, isMaskSupported } from "./pdf-smask";
import {
  readObjectReferenceKey,
  countColourSpaceComponents,
  readEntry,
  readIndexedColourSpace,
  readName,
  readNumber,
  isImageSizeAllowed,
  unpackSamples,
} from "./pdf-image-pixels";

type Palette = NonNullable<ReturnType<typeof readIndexedColourSpace>>;

/** The image dictionary's entries this module reads, once checked: the layout of the unpacked samples. */
interface FlateLayout {
  readonly width: number;
  readonly height: number;
  readonly bitsPerComponent: number;
  readonly components: number;
  readonly palette: Palette | undefined;
}

/** Whether the dictionary is one this module decodes: Flate or uncoded, no stencil mask, no `/Decode`, no predictor,
 *  1, 2, 4 or 8 bits per component. */
function isFlateDictSupported(doc: PdfObjectsDocument, dict: PdfDictionary): boolean {
  if (readName(doc.resolve(dict.get("Subtype"))) !== "Image") return false;
  // Flate-coded, or not coded at all (the samples as they are): the two a picture can carry here.
  const filter = readSingleFilter(doc, dict);
  if (filter !== "FlateDecode" && filter !== undefined) return false;
  // `/ImageMask`, `/Mask` and `/Decode` are read by their value, not their presence (`readEntry`): `/ImageMask false` is
  // legal, and a `/Mask` that points at a free object is no mask.
  const imageMask = readEntry(doc, dict, "ImageMask");
  if (
    readEntry(doc, dict, "Mask") !== undefined ||
    readEntry(doc, dict, "Decode") !== undefined ||
    (imageMask?.kind === "bool" && imageMask.value)
  )
    return false;
  const bitsPerComponent = readNumber(doc.resolve(dict.get("BitsPerComponent")));
  if (bitsPerComponent !== 1 && bitsPerComponent !== 2 && bitsPerComponent !== 4 && bitsPerComponent !== 8)
    return false;
  return true;
}

/** §7.4.4.4: a PNG predictor (10 to 15) is undone by the stream reader (`pdf-objects/streams.ts`), which refuses every
 *  other one. Read only when its row shape is the picture's, as the embedded reader reads it (`pdf-embedded-images.ts`):
 *  rows of another width or depth would unfilter into other pixels of the same length. Until 14/12/2026 any predictor
 *  was refused here, and a picture the page clips (encoded from our pixels since 07/12/2026) was lost: the six charts
 *  of `49-GrandSoissons`. */
function isPredictorShapeOfPicture(doc: PdfObjectsDocument, dict: PdfDictionary, layout: FlateLayout): boolean {
  const parms = doc.resolveDictionary(doc.resolve(dict.get("DecodeParms")));
  const entry = (key: string, fallback: number): number | undefined =>
    parms?.has(key) === true ? readNumber(doc.resolve(parms.get(key))) : fallback;
  const predictor = entry("Predictor", 1);
  if (predictor === 1) return true;
  return (
    predictor !== undefined &&
    predictor >= 10 &&
    predictor <= 15 &&
    entry("Colors", 1) === layout.components &&
    entry("Columns", 1) === layout.width &&
    entry("BitsPerComponent", 8) === layout.bitsPerComponent
  );
}

/** The size, depth and colour layout of the picture, or `undefined` when it is not one we read. */
function readFlateLayout(doc: PdfObjectsDocument, dict: PdfDictionary): FlateLayout | undefined {
  const bitsPerComponent = readNumber(doc.resolve(dict.get("BitsPerComponent")));
  const width = readNumber(doc.resolve(dict.get("Width")));
  const height = readNumber(doc.resolve(dict.get("Height")));
  if (
    bitsPerComponent === undefined ||
    width === undefined ||
    height === undefined ||
    !isImageSizeAllowed(width, height)
  )
    return undefined;
  const colourSpace = doc.resolve(dict.get("ColorSpace"));
  // An indexed picture (§8.6.6.3): one index per pixel, looked up in the lookup table.
  const palette = readIndexedColourSpace(doc, colourSpace);
  const components = palette !== undefined ? 1 : countColourSpaceComponents(doc, colourSpace);
  if (components !== 1 && components !== 3) return undefined;
  return { width, height, bitsPerComponent, components, palette };
}

/** The samples themselves in the three channels: three per pixel for a colour picture, the same one three times for a
 *  grey one. The two strides are computed ONCE, outside the pixels.
 *  🔴 A SAMPLE OF FEWER THAN 8 BITS IS SCALED TO 8. `unpackSamples` returns the sample's VALUE, not a byte: a 1-bit grey
 *  picture gives 0 or 1, and writing that straight into the channels would publish a BLACK rectangle — wrong and
 *  invisible. `pdf-smask.ts` scales its own samples this way: the two readers of the same thing agree.
 *  The indexed branch does NOT scale, and must not: an index is an index, never a colour. */
function writeSampleColours(
  samples: Uint8Array,
  layout: FlateLayout,
  pixels: number,
  into: { data: Uint8Array; channels: number },
): void {
  const { data, channels } = into;
  const { components, bitsPerComponent } = layout;
  const samplesPerPixel = components === 3 ? 3 : 1;
  const scale = buildScaleTable(bitsPerComponent);
  // Two loops on purpose: a grey sample is read and scaled once, then written three times.
  if (components === 3) {
    for (let i = 0; i < pixels; i += 1) {
      const sampleOffset = i * samplesPerPixel;
      for (let channel = 0; channel < 3; channel += 1)
        data[i * channels + channel] = scale[samples[sampleOffset + channel]!]!;
    }
    return;
  }
  for (let i = 0; i < pixels; i += 1) {
    const grey = scale[samples[i]!]!;
    const outputOffset = i * channels;
    data[outputOffset] = grey;
    data[outputOffset + 1] = grey;
    data[outputOffset + 2] = grey;
  }
}

/** The 8-bit value of each sample value of `bitsPerComponent` bits (0 → 0, the largest value → 255): a table built
 *  once, so that the innermost loop neither divides nor rounds. */
function buildScaleTable(bitsPerComponent: number): Uint8Array {
  const maxSampleValue = (1 << bitsPerComponent) - 1;
  const scale = new Uint8Array(maxSampleValue + 1);
  for (let value = 0; value <= maxSampleValue; value += 1)
    scale[value] = bitsPerComponent === 8 ? value : Math.round((value * 255) / maxSampleValue);
  return scale;
}

/** The lookup-table entry of each index in the three channels (an index above `hival` reads the entry of `hival`): the
 *  three components of the entry for an RGB base, its single one three times for a grey base. */
function writePaletteColours(
  samples: Uint8Array,
  palette: Palette,
  pixels: number,
  into: { data: Uint8Array; channels: number },
): void {
  const { data, channels } = into;
  const componentStep = palette.base === 3 ? 1 : 0;
  for (let i = 0; i < pixels; i += 1) {
    const entryOffset = Math.min(samples[i]!, palette.hival) * palette.base;
    for (let channel = 0; channel < 3; channel += 1)
      data[i * channels + channel] = palette.lookup[entryOffset + channel * componentStep]!;
  }
}

/** The pixels: the colours in three channels, plus the mask's alpha in a fourth when the picture has a mask. Three
 *  channels when it has none — the image reader then takes it as RGB, 24 bits. */
function buildPixels(samples: Uint8Array, alpha: Uint8Array | undefined, layout: FlateLayout): Uint8Array {
  const pixels = layout.width * layout.height;
  const channels = alpha === undefined ? 3 : 4;
  const into = { data: new Uint8Array(pixels * channels), channels };
  if (layout.palette === undefined) writeSampleColours(samples, layout, pixels, into);
  else writePaletteColours(samples, layout.palette, pixels, into);
  if (alpha !== undefined) for (let i = 0; i < pixels; i += 1) into.data[i * channels + 3] = alpha[i]!;
  return into.data;
}

/** The decoded samples, one byte each (a picture of fewer bits is unpacked), or `undefined` on a refusal of the reader. */
function readSamples(doc: PdfObjectsDocument, stream: PdfStream, layout: FlateLayout): Uint8Array | undefined {
  let samples: Uint8Array;
  try {
    samples = doc.readStreamBytes(stream);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
  return unpackSamples(samples, layout.width, layout.height, layout.components, layout.bitsPerComponent);
}

/** What the picture's `/SMask` gives: an `alpha` for a mask we read, an `alpha` of `undefined` for a picture that has no
 *  mask at all (an opaque one), and `undefined` for a mask we do NOT read — a refusal, because publishing such a picture
 *  opaque would show what the mask hides. */
function readSoftMask(
  doc: PdfObjectsDocument,
  dict: PdfDictionary,
  size: { width: number; height: number },
): { alpha: Uint8Array | undefined } | undefined {
  const softMask = doc.resolve(dict.get("SMask"));
  // An absent `/SMask`, or one that is not a stream (`/SMask null` is written by real producers): an opaque picture.
  if (softMask?.kind !== "stream") return { alpha: undefined };
  if (!isMaskSupported(doc, softMask)) return undefined;
  const alpha = resampleSoftMaskAlpha(doc, softMask, size.width, size.height);
  return alpha === undefined ? undefined : { alpha };
}

/** The Flate or uncoded picture `name` of the page, as the object the image reader takes: RGBA with its soft mask, RGB
 *  without one. `undefined` when it is not decoded here (a mask we do not read, a picture we do not read, or a refusal
 *  of the reader). */
export function decodeFlateImageObject(
  doc: PdfObjectsDocument,
  scope: PictureScope,
  name: string,
  kinds: { rgb: number; rgba: number },
): DecodedImageObject | undefined {
  const xobjects = doc.resolveDictionary(scope.resources?.get("XObject"));
  const declared = xobjects?.get(name);
  const stream = doc.resolve(declared);
  if (stream?.kind !== "stream" || !isFlateDictSupported(doc, stream.dictionary)) return undefined;
  const layout = readFlateLayout(doc, stream.dictionary);
  if (layout === undefined || !isPredictorShapeOfPicture(doc, stream.dictionary, layout)) return undefined;
  // The mask is read BEFORE the samples: a picture refused for its mask then costs no inflating at all.
  const mask = readSoftMask(doc, stream.dictionary, layout);
  if (mask === undefined) return undefined;
  const samples = readSamples(doc, stream, layout);
  if (samples === undefined) return undefined;
  const data = buildPixels(samples, mask.alpha, layout);
  return {
    ref: readObjectReferenceKey(declared),
    width: layout.width,
    height: layout.height,
    kind: mask.alpha === undefined ? kinds.rgb : kinds.rgba,
    data,
  };
}
