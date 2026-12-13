/** The soft mask (`/SMask`, ISO 32000-1 §11.6.5.3) of an image XObject: its alpha at the picture's size.
 *  Decides: a soft mask is ours when it is a one-component grey image whose samples we read — Flate or uncoded, an 8-bit
 *  DCT image, or a 1-bit CCITT image — each with a `/Decode` array we read (`isMaskSupported`); its alpha is the mask
 *  sample at the nearest position, with no centring (`resampleSoftMaskAlpha`), the resampling of the reference decoder, kept for
 *  byte-identical output. A 1-bit CCITT mask is decoded by our port of PDFium's decoder; its `/Decode [1 0]` inverts it.
 *  NOT here: the picture (`pdf-jpeg-images.ts`, `pdf-flate-images.ts`), the pixel conversions (`pdf-image-pixels.ts`). */

import { readJpegFrame } from "jpeg-skryba";

import { decodeCcittFax } from "./codecs/ccitt-fax";
import { readSingleFilter } from "./pdf-objects/document";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfStream, PdfValue } from "./pdf-objects/objects";
import {
  countColourSpaceComponents,
  decodeArrayOf,
  decodeSample,
  readNumber,
  isImageSizeAllowed,
  decodeJpegRgb,
  unpackSamples,
} from "./pdf-image-pixels";

/** The filters of §7.4 that are NOT image filters and that our stream reader undoes itself, so a mask coded with one of
 *  them reaches us as plain samples. Held by a test (`pdf-flate-images.test.ts`: a RunLength-coded mask), not by this
 *  list alone. */
const STREAM_READER_FILTERS: ReadonlySet<string> = new Set([
  "FlateDecode",
  "LZWDecode",
  "RunLengthDecode",
  "ASCIIHexDecode",
  "ASCII85Decode",
]);

/** Whether a soft mask is one we decode: a ONE-COMPONENT grey image at 1, 2, 4 or 8 bits coded with a filter the stream
 *  reader undoes (or none), an 8-bit grey DCT image, or a 1-bit grey CCITT image — each with a `/Decode` we can read
 *  (`decodeArrayOf`).
 *  The colour space is read by its component count, not its name: a grey mask declared `ICCBased` with `N 1` is a grey
 *  mask, and refusing it would take its picture down with it. A chain of two filters or more gives `undefined` from
 *  `readSingleFilter`, like "no filter at all": the reader decodes the chain or refuses it, and a refusal is read as a
 *  mask we cannot decode. */
export function isMaskSupported(doc: PdfObjectsDocument, mask: { dictionary: ReadonlyMap<string, PdfValue> }): boolean {
  if (countColourSpaceComponents(doc, doc.resolve(mask.dictionary.get("ColorSpace"))) !== 1) return false;
  if (decodeArrayOf(doc, mask.dictionary, 1) === null) return false;
  const bitsPerComponent = readNumber(doc.resolve(mask.dictionary.get("BitsPerComponent")));
  const filter = readSingleFilter(doc, mask.dictionary);
  if (filter === "CCITTFaxDecode") return bitsPerComponent === 1;
  if (filter === "DCTDecode") return bitsPerComponent === 8;
  return (
    (bitsPerComponent === 1 || bitsPerComponent === 2 || bitsPerComponent === 4 || bitsPerComponent === 8) &&
    (filter === undefined || STREAM_READER_FILTERS.has(filter))
  );
}

/** A one-bit CCITT plane (a soft mask, a stencil mask), its decode parameters read as the picture's are
 *  (`pdf-ccitt-images.ts`), with the default of 1728 columns (§7.4.6, Table 11); `undefined` when nothing decodes. */
export function decodeCcittPlane(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  height: number,
): ReturnType<typeof decodeCcittFax> | undefined {
  const decodeParms = doc.resolveDictionary(doc.resolve(stream.dictionary.get("DecodeParms")));
  const readParm = (key: string): PdfValue | undefined => doc.resolve(decodeParms?.get(key));
  const readFlag = (key: string): boolean => {
    const value = readParm(key);
    return value?.kind === "bool" && value.value;
  };
  const image = decodeCcittFax(doc.readRawStreamBytes(stream), {
    K: readNumber(readParm("K")) ?? 0,
    EndOfLine: readFlag("EndOfLine"),
    EncodedByteAlign: readFlag("EncodedByteAlign"),
    BlackIs1: readFlag("BlackIs1"),
    Columns: readNumber(readParm("Columns")) ?? 1728,
    Rows: readNumber(readParm("Rows")) ?? height,
  });
  return image === undefined || image.rows === 0 ? undefined : image;
}

/** A 1-bit CCITT mask: a white sample is 255, a black one 0. A `/Decode` of [1 0] swaps them. The decode parameters are
 *  read as the picture's are (`pdf-ccitt-images.ts`), with the default of 1728 columns (§7.4.6, Table 11). */
function decodeCcittMaskSamples(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  maskWidth: number,
  maskHeight: number,
): Uint8Array | undefined {
  const image = decodeCcittPlane(doc, mask, maskHeight);
  if (image === undefined) return undefined;
  const isInverted = decodeArrayOf(doc, mask.dictionary, 1)?.[0]?.[0] === 1;
  const samples = new Uint8Array(maskWidth * maskHeight);
  for (let y = 0; y < maskHeight; y += 1) {
    const row = Math.min(y, image.rows - 1);
    for (let x = 0; x < maskWidth; x += 1) {
      const whiteBit = ((image.bits[row * image.pitch + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
      samples[y * maskWidth + x] = (whiteBit === 1) !== isInverted ? 255 : 0;
    }
  }
  return samples;
}

/** A grey JPEG mask: its own grey levels, decoded at the mask's size (the same decoder as the pictures). */
function decodeDctMaskSamples(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  maskWidth: number,
  maskHeight: number,
): Uint8Array | undefined {
  const raw = doc.readRawStreamBytes(mask);
  if (readJpegFrame(raw)?.components !== 1) return undefined;
  const grey = decodeJpegRgb(raw, { width: maskWidth, height: maskHeight });
  if (grey === undefined || grey.width !== maskWidth || grey.height !== maskHeight) return undefined;
  const samples = new Uint8Array(maskWidth * maskHeight);
  for (let i = 0; i < maskWidth * maskHeight; i += 1) samples[i] = grey.data[i * 3]!;
  return samples;
}

/** A Flate or uncoded grey mask: its samples unpacked, and scaled to 8 bits (0 → 0, the largest value → 255). */
function unpackMaskSamples(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  maskWidth: number,
  maskHeight: number,
): Uint8Array | undefined {
  const bitsPerComponent = readNumber(doc.resolve(mask.dictionary.get("BitsPerComponent"))) ?? 8;
  const values = unpackSamples(doc.readStreamBytes(mask), maskWidth, maskHeight, 1, bitsPerComponent);
  if (values === undefined) return undefined;
  return bitsPerComponent === 8
    ? values
    : Uint8Array.from(values, (value) => Math.round((value * 255) / ((1 << bitsPerComponent) - 1)));
}

/** The mask's samples at its own size, by its filter, or `undefined` when they cannot be read.
 *  A REFUSAL OF THE STREAM READER IS SUCH A CASE, and it is caught here: a filter chain the reader does not undo, a
 *  truncated stream, a budget spent. The picture's own samples are read the same way (`pdf-flate-images.ts#readSamples`),
 *  so a refusal on the mask does not escape to the page either. */
function readMaskSamples(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  filter: string | undefined,
  size: { readonly maskWidth: number; readonly maskHeight: number },
): Uint8Array | undefined {
  try {
    if (filter === "CCITTFaxDecode") return decodeCcittMaskSamples(doc, mask, size.maskWidth, size.maskHeight);
    if (filter === "DCTDecode") return decodeDctMaskSamples(doc, mask, size.maskWidth, size.maskHeight);
    return unpackMaskSamples(doc, mask, size.maskWidth, size.maskHeight);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
}

/** The alpha of a soft mask at the picture's size: each picture pixel takes the mask sample at
 *  `floor(x · maskWidth / width)`, `floor(y · maskHeight / height)` — nearest, no centring, the resampling of the
 *  reference decoder. `undefined` when the mask cannot be read. */
export function resampleSoftMaskAlpha(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  width: number,
  height: number,
): Uint8Array | undefined {
  const maskWidth = readNumber(doc.resolve(mask.dictionary.get("Width")));
  const maskHeight = readNumber(doc.resolve(mask.dictionary.get("Height")));
  if (
    maskWidth === undefined ||
    maskHeight === undefined ||
    !isImageSizeAllowed(maskWidth, maskHeight) ||
    !isImageSizeAllowed(width, height)
  )
    return undefined;
  const filter = readSingleFilter(doc, mask.dictionary);
  const samples = readMaskSamples(doc, mask, filter, { maskWidth, maskHeight });
  if (samples === undefined || samples.length < maskWidth * maskHeight) return undefined;
  const decoded = applyMaskDecode(doc, mask, filter, samples, maskWidth * maskHeight);
  return resampleNearest(decoded, { maskWidth, maskHeight }, width, height);
}

/** The mask's samples under its `/Decode`, applied to its 8-bit samples as a picture's is (`decodeSample`); a CCITT mask
 *  applied it while it was decoded, and a mask with no `/Decode` keeps its samples as they are. */
function applyMaskDecode(
  doc: PdfObjectsDocument,
  mask: PdfStream,
  filter: string | undefined,
  samples: Uint8Array,
  sampleCount: number,
): Uint8Array {
  const pairs = filter === "CCITTFaxDecode" ? undefined : decodeArrayOf(doc, mask.dictionary, 1);
  if (pairs === undefined || pairs === null) return samples;
  const pair = pairs[0]!;
  return Uint8Array.from(samples.subarray(0, sampleCount), (sample) => decodeSample(sample, pair));
}

/** The mask resampled to the picture's size: each picture pixel takes the mask sample at
 *  `floor(x · maskWidth / width)`, `floor(y · maskHeight / height)`. */
function resampleNearest(
  samples: Uint8Array,
  size: { readonly maskWidth: number; readonly maskHeight: number },
  width: number,
  height: number,
): Uint8Array {
  const { maskWidth, maskHeight } = size;
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const maskY = Math.floor((y * maskHeight) / height);
    for (let x = 0; x < width; x += 1)
      alpha[y * width + x] = samples[maskY * maskWidth + Math.floor((x * maskWidth) / width)]!;
  }
  return alpha;
}
