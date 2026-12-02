/** A PDF's image XObjects (ISO 32000-1 §8.9.5) read out of the document structure, byte for byte when the format
 *  allows it, so a republished image is the original and not a re-encode: a `DCTDecode` stream (§7.4.8) is copied as
 *  it is; the samples of a `FlateDecode` stream (§7.4.4) are inflated and wrapped in PNG.
 *  Read from OUR object reader (`pdf-objects/`), which decrypts and bounds every stream.
 *  Decides: that it takes the document the reading has ALREADY opened when one is handed to it (`openEmbeddedImages` accepts a
 *  `PdfObjectsDocument` as well as bytes), so the file is parsed once and the pictures spend the document's own stream budget
 *  (held by `pdf-embedded-images.shared-doc.test.ts`); given bytes alone it opens its own.
 *  NOT here: decryption (`extractor/pdf-decrypt.ts`, called by the object reader), the pixel fallback
 *  (`extractor/pdf-images.ts`), the image's position and its object number (`pdf-source.ts`), nor where an image belongs
 *  on the page (`extractor/pdf.ts`).
 *
 *  FAILS CLOSED. Any unhandled shape — CMYK, indexed palette, image mask, `/Decode`, TIFF predictor, depth other than
 *  8 bits, JPEG with a soft mask, JPEG of a format our decoder does not read — returns `undefined`. An approximate image would be plausible and wrong.
 */
import { inflateSync } from "node:zlib";

import { encodePngDeflate } from "doc-ir/internal";
import { unfilterPngRows } from "doc-ir/internal";
import { findJpegFormatRefusal, readJpegFrame } from "jpeg-skryba";
import { readImageFilter, openPdfObjects, readSingleFilter, type PdfObjectsDocument } from "./pdf-objects/document";
import { readImagePart, rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfDictionary, PdfStream, PdfValue } from "./pdf-objects/objects";
import {
  countColourSpaceComponents,
  readEntry,
  MAX_EMBEDDED_IMAGE_PIXELS,
  readName,
  readNumber,
  isImageSizeAllowed,
} from "./pdf-image-pixels";
import { MAX_DOCUMENT_BYTES } from "./pdf-objects/bounds";
import { resolveDocumentCache, type DocumentCache } from "./document-cache";

const EMBEDDED_IMAGE_KEY = Symbol("embedded picture");
const SOFT_MASK_KEY = Symbol("soft mask");

export { MAX_EMBEDDED_IMAGE_PIXELS };

export interface EmbeddedImage {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  /** The bytes are a VIEW of the file (an unencrypted JPEG under the DCT filter alone): they hold no memory of their own. */
  isViewOfFile?: true;
}

export type EmbeddedImageReader = (ref: string) => EmbeddedImage | undefined;

/** The colour channels of a picture we read here: grey (1) or RGB (3, ICC-based included). CMYK is left to the caller. */
function readColourChannels(doc: PdfObjectsDocument, space: PdfValue | undefined): 1 | 3 | undefined {
  const count = countColourSpaceComponents(doc, doc.resolve(space));
  return count === 1 || count === 3 ? count : undefined;
}

/** The pixels of an 8-bit FlateDecode stream, PNG predictor (§7.4.4.4) undone if there is one. The raw bytes come from
 *  the object reader, which decrypts them: a stream of an encrypted document is compressed THEN encrypted (§7.6.2), so it
 *  is decrypted BEFORE being inflated. */
function decodeFlatePixels(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  shape: { width: number; height: number; channels: number },
  spent: { bytes: number },
): Uint8Array | undefined {
  const { width, height, channels } = shape;
  if (
    readSingleFilter(doc, stream.dictionary) !== "FlateDecode" ||
    readNumber(doc.resolve(stream.dictionary.get("BitsPerComponent"))) !== 8
  )
    return undefined;
  const contents = readRawStreamBytes(doc, stream);
  if (contents === undefined) return undefined;
  // The ceiling comes from the DECLARED size: the exact length the later checks accept, so anything
  // longer is refused by zlib itself instead of being inflated first (like `png-decode.ts`).
  const decodeParms = doc.resolve(stream.dictionary.get("DecodeParms"));
  const decodeParmsDict: PdfDictionary | undefined = decodeParms?.kind === "dict" ? decodeParms.entries : undefined;
  const readParmNumber = (key: string): number | undefined => readNumber(doc.resolve(decodeParmsDict?.get(key)));
  const declaredPredictor = decodeParmsDict === undefined ? 1 : (readParmNumber("Predictor") ?? 1);
  // A PNG predictor (10 and above) prefixes each row with its filter-type byte.
  const expectedLength = declaredPredictor >= 10 ? height * (width * channels + 1) : width * height * channels;
  // 🔴 SECURITY BOUNDS: the width x height test (`MAX_EMBEDDED_IMAGE_PIXELS`, the same size judgement as every other
  // picture reader), and the running total of what this reader has inflated (`MAX_DOCUMENT_BYTES`).
  if (
    !isImageSizeAllowed(width, height) ||
    !Number.isSafeInteger(expectedLength) ||
    expectedLength <= 0 ||
    spent.bytes + expectedLength > MAX_DOCUMENT_BYTES
  )
    return undefined;
  const samples = inflateWithinBudget(contents, expectedLength, spent);
  if (samples === undefined) return undefined;
  return undoPredictor(samples, { decodeParms, decodeParmsDict, readParmNumber }, shape);
}

/** The stream's bytes, decrypted and not decoded (`readRawStreamBytes`), or `undefined` on a refusal of the reader. */
function readRawStreamBytes(doc: PdfObjectsDocument, stream: PdfStream): Uint8Array | undefined {
  try {
    return doc.readRawStreamBytes(stream);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
}

/** The inflated samples, at most `expectedLength` bytes, charged to `spent`; `undefined` when zlib refuses them. */
function inflateWithinBudget(
  contents: Uint8Array,
  expectedLength: number,
  spent: { bytes: number },
): Uint8Array | undefined {
  try {
    const inflated = inflateSync(contents, { maxOutputLength: expectedLength });
    // A view on the Buffer's memory, not a second copy of it.
    const samples = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
    spent.bytes += samples.length;
    return samples;
  } catch {
    // Any failure is charged the declared size: zlib may have inflated all of it before it threw (a truncated stream, a
    // bad checksum), and what it did cannot be read back. A hostile file loses its own later pictures; an ordinary one
    // has no corrupt picture.
    spent.bytes += expectedLength;
    return undefined;
  }
}

/** What `/DecodeParms` declares, as `decodeFlatePixels` read it: the entry itself, its dictionary when it is one, and a
 *  reader of its numbers. */
interface DecodeParmsReading {
  readonly decodeParms: PdfValue | undefined;
  readonly decodeParmsDict: PdfDictionary | undefined;
  readonly readParmNumber: (key: string) => number | undefined;
}

/** The pixels with the PNG predictor undone (§7.4.4.4), or the samples as they are when no predictor is declared;
 *  `undefined` when the parameters are ones we do not read or the length is not the picture's. */
function undoPredictor(
  samples: Uint8Array,
  { decodeParms, decodeParmsDict, readParmNumber }: DecodeParmsReading,
  shape: { width: number; height: number; channels: number },
): Uint8Array | undefined {
  const { width, height, channels } = shape;
  const checkUnpredicted = (): Uint8Array | undefined =>
    samples.length === width * height * channels ? samples : undefined;
  if (decodeParms === undefined) return checkUnpredicted();
  if (decodeParmsDict === undefined) return undefined;
  const predictor = readParmNumber("Predictor") ?? 1;
  if (predictor === 1) return checkUnpredicted();
  if (predictor < 10) return undefined;
  if ((readParmNumber("Colors") ?? 1) !== channels) return undefined;
  if ((readParmNumber("BitsPerComponent") ?? 8) !== 8) return undefined;
  if ((readParmNumber("Columns") ?? 1) !== width) return undefined;
  return unfilterPngRows(samples, width, height, channels);
}

/** The alpha of a soft mask (§11.6.5.3) of the same size as the picture, one byte per pixel, or `undefined` when we do
 *  not read it. */
function readSoftMaskAlpha(
  doc: PdfObjectsDocument,
  mask: PdfValue | undefined,
  size: { width: number; height: number },
  state: { spent: { bytes: number }; cache: DocumentCache },
): Uint8Array | undefined {
  const { width, height } = size;
  if (mask?.kind !== "stream") return undefined;
  if (
    readNumber(doc.resolve(mask.dictionary.get("Width"))) !== width ||
    readNumber(doc.resolve(mask.dictionary.get("Height"))) !== height
  )
    return undefined;
  if (readColourChannels(doc, mask.dictionary.get("ColorSpace")) !== 1) return undefined;
  // A soft mask shared by several pictures is inflated and charged once.
  return state.cache.getOrCompute<Uint8Array | undefined>(
    SOFT_MASK_KEY,
    mask,
    (alpha) => alpha?.length ?? 0,
    () => decodeFlatePixels(doc, mask, { width, height, channels: 1 }, state.spent),
  );
}

/** Opens the document with OUR reader; it throws what that reader throws (a refusal), which the caller turns into "no embedded images". */
export async function openEmbeddedImages(source: Uint8Array | PdfObjectsDocument): Promise<EmbeddedImageReader> {
  // The document of the reading is passed when there is one: opening the file again would parse its cross-reference
  // table and object streams a second time. This reader inflates a picture itself and charges the document only the
  // bytes it reads from the file (`readRawStreamBytes`), so sharing the document's budget with the first pass costs it
  // little: a budget of its own was considered and left (it would add a second kind of document view).
  const doc = source instanceof Uint8Array ? openPdfObjects(source) : source;
  const cache = resolveDocumentCache(doc);
  // A JPEG we pass through is a VIEW of the file when it is not encrypted (a decrypted one is a copy): it holds no
  // memory of its own, so the cache does not price it, and a scan of large JPEGs does not push out the pages and forms
  // that do cost memory.
  const isEncrypted = doc.readTrailer().has("Encrypt");
  const spent = { bytes: 0 };
  // A picture placed on many pages (a letterhead, a background) is read ONCE: the result, `undefined` included, is kept
  // by reference. Without it each placement would inflate, re-encode and re-charge the picture, and a long document would
  // run out of budget. The cache is the document's, capped: what does not fit is read again, not refused. The key is the
  // object NUMBER, as `resolve` reads it (the generation number is ignored): `5R`, `5R0` and `5R1` are one.
  const readOnce = (ref: string): EmbeddedImage | undefined => {
    const refMatch = /^(\d+)R(\d*)$/.exec(ref);
    return cache.getOrCompute<EmbeddedImage | undefined>(
      EMBEDDED_IMAGE_KEY,
      refMatch === null ? `raw:${ref}` : `${Number(refMatch[1])}`,
      (image) => (image === undefined || image.isViewOfFile === true ? 0 : image.bytes.length),
      // One image read alone: a bound it trips on its own objects skips it (decision of 29/11/2026, `readImagePart`).
      () => readImagePart(() => readImage(ref)),
    );
  };

  const readImage = (ref: string): EmbeddedImage | undefined => {
    const refMatch = /^(\d+)R(\d*)$/.exec(ref);
    if (!refMatch) return undefined;
    let stream: PdfValue | undefined;
    try {
      stream = doc.resolve({
        kind: "ref",
        objectNumber: Number(refMatch[1]),
        generationNumber: refMatch[2] ? Number(refMatch[2]) : 0,
      });
    } catch (error) {
      // A refusal for security refuses the document; the others leave the picture unread.
      rethrowSecurityRefusal(error);
      return undefined;
    }
    if (stream?.kind !== "stream") return undefined;
    const dict = stream.dictionary;
    if (readName(doc.resolve(dict.get("Subtype"))) !== "Image") return undefined;
    // Read by its value, not its presence: `/ImageMask false` is legal and is no stencil.
    const imageMask = readEntry(doc, dict, "ImageMask");
    if (imageMask?.kind === "bool" && imageMask.value) return undefined;
    // `/Decode` by its value too: a dead reference is not a decode array.
    if (readEntry(doc, dict, "Decode") !== undefined) return undefined;
    const width = readNumber(doc.resolve(dict.get("Width")));
    const height = readNumber(doc.resolve(dict.get("Height")));
    const channels = readColourChannels(doc, dict.get("ColorSpace"));
    if (width === undefined || height === undefined || channels === undefined) return undefined;
    if (readNumber(doc.resolve(dict.get("BitsPerComponent"))) !== 8) return undefined;
    // By its value too: producers write `/SMask null`, and read as a mask it would cost an unmasked picture its
    // byte-for-byte path.
    const softMask = readEntry(doc, dict, "SMask");

    // `readImageFilter`: a JPEG compressed again (`/Filter [/FlateDecode /DCTDecode]`) is published byte for byte too,
    // once the Flate is undone — the bytes delivered are then the JPEG the document really carries.
    if (readImageFilter(doc, dict) === "DCTDecode") {
      if (softMask !== undefined) return undefined;
      return readJpegAsIs(doc, stream, { width, height }, isEncrypted);
    }
    return encodeFlateImage(doc, stream, { width, height, channels }, softMask, { spent, cache });
  };
  return readOnce;
}

/** A JPEG image XObject's own bytes, checked to be a JPEG, or `undefined`. */
function readJpegAsIs(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  size: { width: number; height: number },
  isEncrypted: boolean,
): EmbeddedImage | undefined {
  const { width, height } = size;
  let raw: Uint8Array;
  try {
    raw = doc.readImageStream(stream).data;
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
  // 🔴 WE NEVER DELIVER BYTES WHOSE DECLARED TYPE DOES NOT MATCH THE CONTENT. `/DCTDecode` ANNOUNCES a JPEG;
  // three bytes (the SOI marker and the next marker's FF) suffice to check that it IS one, rather than return the
  // stream on the word of the dictionary. The guard does not speak of encryption, and that is deliberate: it
  // catches the whole family — ciphertext read as a stream, a truncated stream, a misread filter, a fanciful
  // producer. The abstention hands control back to `extractPdf`, which goes back through the pixels that OUR
  // reader decodes (`pdf-images.ts`).
  if (!(raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff)) return undefined;
  // Nor a JPEG whose format our decoder does not read (arithmetic-coded, lossless, hierarchical, 12-bit, more than
  // four components): a viewer may not display it either, and what we cannot check we do not publish. The picture
  // goes to our decoder, which refuses it, and is counted unreadable, cause `codec` (`findJpegFormatRefusal` of
  // `jpeg-skryba`).
  const frame = readJpegFrame(raw);
  if (frame !== undefined && findJpegFormatRefusal(frame) !== undefined) return undefined;
  // A view only under the DCT filter alone: a chain (`[/FlateDecode /DCTDecode]`) inflated these bytes just now.
  const isViewOfFile = !isEncrypted && readSingleFilter(doc, stream.dictionary) === "DCTDecode";
  return {
    bytes: raw,
    mimeType: "image/jpeg",
    width,
    height,
    ...(isViewOfFile ? { isViewOfFile: true as const } : {}),
  };
}

/** An 8-bit Flate image XObject as a PNG: its pixels, with the alpha of its soft mask when it has one. */
function encodeFlateImage(
  doc: PdfObjectsDocument,
  stream: PdfStream,
  shape: { width: number; height: number; channels: 1 | 3 },
  softMask: PdfValue | undefined,
  state: { spent: { bytes: number }; cache: DocumentCache },
): EmbeddedImage | undefined {
  const { width, height, channels } = shape;
  const pixels = decodeFlatePixels(doc, stream, { width, height, channels }, state.spent);
  if (pixels === undefined) return undefined;
  let output = pixels;
  let outputChannels: 1 | 2 | 3 | 4 = channels;
  if (softMask !== undefined) {
    const alpha = readSoftMaskAlpha(doc, softMask, { width, height }, state);
    if (alpha === undefined) return undefined;
    outputChannels = channels === 3 ? 4 : 2;
    output = interleaveAlpha(pixels, alpha, width * height, { channels, outputChannels });
  }
  const png = encodePngDeflate(width, height, outputChannels, output);
  return png === undefined ? undefined : { bytes: png, mimeType: "image/png", width, height };
}

/** The pixels with the alpha appended to each one: `channels` colour bytes, then the alpha byte. */
function interleaveAlpha(
  pixels: Uint8Array,
  alpha: Uint8Array,
  pixelCount: number,
  layout: { channels: number; outputChannels: number },
): Uint8Array {
  const { channels, outputChannels } = layout;
  const output = new Uint8Array(pixelCount * outputChannels);
  // A flat loop: a `subarray` per pixel would be one view per pixel.
  for (
    let pixel = 0, inputOffset = 0, outputOffset = 0;
    pixel < pixelCount;
    pixel++, inputOffset += channels, outputOffset += outputChannels
  ) {
    for (let channel = 0; channel < channels; channel++)
      output[outputOffset + channel] = pixels[inputOffset + channel]!;
    output[outputOffset + channels] = alpha[pixel]!;
  }
  return output;
}

/** Kept here for the existing importers; the one implementation lives in `png-unfilter.ts`. */
export { unfilterPngRows };
