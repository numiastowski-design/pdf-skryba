/** The JPEG image XObject (`DCTDecode`, ISO 32000-1 §7.4.8) of a page, as the object the image reader takes
 *  (`pdf-images.ts`): width, height, kind, data. Decided here: a JPEG whose colour space we decode (DeviceRGB,
 *  DeviceGray, DeviceCMYK, ICCBased N = 3 or 1), with an optional soft mask (`pdf-smask.ts`: the picture is then RGBA).
 *  Refused, and reported as unreadable: a `/Mask` (§8.9.6), a soft mask we do not read, an unknown colour space, a
 *  component count that differs from the JPEG's.
 *  The pixels are decoded lazily, on first read (`pdf-image-pixels.ts`). NOT here: the placement, the PNG (`png.ts`). */

import { readImageFilter } from "./pdf-objects/document";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfStream } from "./pdf-objects/objects";
import type { PictureScope } from "./pdf-image-pixels";
import { findJpegFormatRefusal, readJpegFrame } from "./codecs/jpeg/format";
import type { DecodedImageObject } from "./pdf-ccitt-images";
import { resampleSoftMaskAlpha, isMaskSupported } from "./pdf-smask";
import {
  readObjectReferenceKey,
  countColourSpaceComponents,
  decodeArrayOf,
  readEntry,
  readName,
  readNumber,
  isImageSizeAllowed,
  applyDecode,
  cmykToRgb,
  decodeJpegRgb,
} from "./pdf-image-pixels";

type DecodePairs = readonly (readonly [number, number])[] | undefined;

/** What a JPEG image dictionary declares once checked: its soft mask (if any), its component count, its `/Decode` and size. */
interface JpegDeclaration {
  readonly softMaskStream: PdfStream | undefined;
  readonly colourComponents: number;
  readonly decodes: DecodePairs;
  readonly width: number;
  readonly height: number;
}

/** The dictionary's declarations, or `undefined` when the picture is one this reader does not read. */
function readJpegDeclaration(doc: PdfObjectsDocument, dict: PdfDictionary): JpegDeclaration | undefined {
  if (readName(doc.resolve(dict.get("Subtype"))) !== "Image") return undefined;
  // `readImageFilter` and not `readSingleFilter`: the JPEG may be the LAST filter of a chain, a producer having compressed
  // it again (`/Filter [/FlateDecode /DCTDecode]`). The stream reader undoes what comes before it (`readImageStream`),
  // and we get the JPEG.
  if (readImageFilter(doc, dict) !== "DCTDecode") return undefined;
  // A `/Mask` (a stencil mask or a colour key mask, §8.9.6) is not ours yet: the picture is not read here. By its
  // VALUE (`readEntry`): a dead reference is not a mask, and reading it by presence would lose a readable picture.
  if (readEntry(doc, dict, "Mask") !== undefined) return undefined;
  // A soft mask (`/SMask`) is ours when `isMaskSupported` reads it: the picture is then RGBA.
  const softMask = readEntry(doc, dict, "SMask");
  const softMaskStream = softMask?.kind === "stream" ? softMask : undefined;
  if (softMask !== undefined && (softMaskStream === undefined || !isMaskSupported(doc, softMaskStream)))
    return undefined;
  const colourComponents = countColourSpaceComponents(doc, doc.resolve(dict.get("ColorSpace")));
  if (colourComponents === undefined) return undefined;
  const decodes = decodeArrayOf(doc, dict, colourComponents);
  if (decodes === null) return undefined;
  const width = readNumber(doc.resolve(dict.get("Width")));
  const height = readNumber(doc.resolve(dict.get("Height")));
  // 🔴 SECURITY BOUND: the picture is resampled to this size when it is read, so it is bounded now.
  if (width === undefined || height === undefined || !isImageSizeAllowed(width, height)) return undefined;
  return { softMaskStream, colourComponents, decodes, width, height };
}

/** The JPEG itself: decrypted when the file is encrypted, and the non-image filters of the chain undone, nothing more
 *  (`readImageStream`). A holder we cannot name, or a refusal of the reader, leaves the image unread here. */
function readJpegBytes(doc: PdfObjectsDocument, stream: PdfStream): Uint8Array | undefined {
  try {
    return doc.readImageStream(stream).data;
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
}

/** The JPEG image `name` of the page, as an object the image reader takes (RGB, 24 bits), or `undefined` when not decoded here. */
export function decodeJpegImageObject(
  doc: PdfObjectsDocument,
  scope: PictureScope,
  name: string,
  kinds: { rgb: number; rgba: number },
): DecodedImageObject | undefined {
  const xobjects = doc.resolveDictionary(scope.resources?.get("XObject"));
  const declared = xobjects?.get(name);
  const stream = doc.resolve(declared);
  if (stream?.kind !== "stream") return undefined;
  const declaration = readJpegDeclaration(doc, stream.dictionary);
  if (declaration === undefined) return undefined;
  const { softMaskStream, colourComponents, decodes, width, height } = declaration;
  const raw = readJpegBytes(doc, stream);
  if (raw === undefined) return undefined;
  // The size and the components come from the JPEG's own header: nothing is decoded until the pixels are read.
  // A JPEG whose own size differs from the dictionary's is drawn at the dictionary's size, resampled to it.
  const frame = readJpegFrame(raw);
  if (frame === undefined || frame.components !== colourComponents || !isImageSizeAllowed(frame.width, frame.height))
    return undefined;
  // A format our decoder does not read is refused here, before any pixel: its cause is then `codec`
  // (`pdf-image-refusal.ts`), not the `bytes` of a failed decode.
  if (findJpegFormatRefusal(frame) !== undefined) return undefined;
  const ref = readObjectReferenceKey(declared);
  const readAlpha =
    softMaskStream !== undefined ? () => resampleSoftMaskAlpha(doc, softMaskStream, width, height) : undefined;
  // Decoded on first read, once (a JPEG the reader copies from its own bytes is never decoded). A decode that fails
  // gives no pixels, so the picture is counted as unreadable, not published wrong.
  let decodedPixels: Uint8Array | undefined;
  return {
    ref,
    width,
    height,
    kind: softMaskStream !== undefined ? kinds.rgba : kinds.rgb,
    get data(): Uint8Array {
      decodedPixels ??= decodeJpegPixels(raw, { components: colourComponents, decodes, width, height }, readAlpha);
      return decodedPixels;
    },
    // What this object can hold, not what it holds now: its compressed bytes plus the pixels a decode would
    // materialise. A ceiling is held by excess. The pixels count because the cache keeps the closure for the life of
    // the document and a later reader of `.data` memoises them; the compressed bytes count because `raw` is a copy for
    // an encrypted document or a filter chain.
    // Written bias: a JPEG republished byte for byte, never decoded, is charged more than it holds.
    get heldBytes(): number {
      return raw.length + width * height * (softMaskStream !== undefined ? 4 : 3);
    },
  };
}

/** The pixels of a JPEG, decoded by our decoder (CMYK converted by our DeviceCMYK conversion, RGB and grey by
 *  libjpeg's), with the alpha of its soft mask when it has one (RGBA). An empty array when the decode fails: the
 *  picture is then counted unreadable. */
function decodeJpegPixels(
  raw: Uint8Array,
  layout: { components: number; decodes: DecodePairs; width: number; height: number },
  readAlpha: (() => Uint8Array | undefined) | undefined,
): Uint8Array {
  const { components, decodes, width, height } = layout;
  const rgb =
    components === 4
      ? cmykToRgb(raw, decodes, { width, height })
      : applyDecode(decodeJpegRgb(raw, { width, height }), decodes);
  if (rgb === undefined || rgb.width !== width || rgb.height !== height) return new Uint8Array(0);
  if (readAlpha === undefined) return rgb.data;
  const alpha = readAlpha();
  if (alpha === undefined) return new Uint8Array(0);
  return interleaveRgbAlpha(rgb.data, alpha, width * height);
}

/** RGB pixels and one alpha byte per pixel, as RGBA. */
function interleaveRgbAlpha(rgb: Uint8Array, alpha: Uint8Array, pixelCount: number): Uint8Array {
  const rgba = new Uint8Array(pixelCount * 4);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    rgba[pixel * 4] = rgb[pixel * 3]!;
    rgba[pixel * 4 + 1] = rgb[pixel * 3 + 1]!;
    rgba[pixel * 4 + 2] = rgb[pixel * 3 + 2]!;
    rgba[pixel * 4 + 3] = alpha[pixel]!;
  }
  return rgba;
}
