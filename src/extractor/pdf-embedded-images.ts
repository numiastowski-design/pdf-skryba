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
 *  8 bits, JPEG with a soft mask — returns `undefined`. An approximate image would be plausible and wrong.
 */
import { inflateSync } from "node:zlib";

import { encodePngDeflate } from "doc-ir/internal";
import { unfilterPngRows } from "doc-ir/internal";
import { imageFilterOf, openPdfObjects, singleFilterOf, type PdfObjectsDocument } from "./pdf-objects/document";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import type { PdfDict, PdfStream, PdfValue } from "./pdf-objects/objects";
import {
  componentsOfSpace,
  entryOf,
  MAX_EMBEDDED_IMAGE_PIXELS,
  nameOf,
  numberOf,
  pictureSizeOk,
} from "./pdf-image-pixels";
import { MAX_DOCUMENT_BYTES } from "./pdf-objects/bounds";
import { documentCacheOf, type DocumentCache } from "./document-cache";

const EMBEDDED_IMAGE_KEY = Symbol("embedded picture");
const SOFT_MASK_KEY = Symbol("soft mask");

export { MAX_EMBEDDED_IMAGE_PIXELS };

export interface EmbeddedImage {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  /** The bytes are a VIEW of the file (an unencrypted JPEG under the DCT filter alone): they hold no memory of their own. */
  viewOfFile?: true;
}

export type EmbeddedImageReader = (ref: string) => EmbeddedImage | undefined;

/** The colour channels of a picture we read here: grey (1) or RGB (3, ICC-based included). CMYK is left to the caller. */
function readColourChannels(doc: PdfObjectsDocument, space: PdfValue | undefined): 1 | 3 | undefined {
  const count = componentsOfSpace(doc, doc.resolve(space));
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
    singleFilterOf(doc, stream.dict) !== "FlateDecode" ||
    numberOf(doc.resolve(stream.dict.get("BitsPerComponent"))) !== 8
  )
    return undefined;
  let contents: Uint8Array;
  try {
    contents = doc.rawStreamBytes(stream);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
  // The ceiling comes from the DECLARED size: the exact length the later checks accept, so anything
  // longer is refused by zlib itself instead of being inflated first (like `png-decode.ts`).
  const decodeParms = doc.resolve(stream.dict.get("DecodeParms"));
  const decodeParmsDict: PdfDict | undefined = decodeParms?.kind === "dict" ? decodeParms.entries : undefined;
  const readParmNumber = (key: string): number | undefined => numberOf(doc.resolve(decodeParmsDict?.get(key)));
  const declaredPredictor = decodeParmsDict === undefined ? 1 : (readParmNumber("Predictor") ?? 1);
  // A PNG predictor (10 and above) prefixes each row with its filter-type byte.
  const expectedLength = declaredPredictor >= 10 ? height * (width * channels + 1) : width * height * channels;
  // 🔴 SECURITY BOUNDS: the width x height test (`MAX_EMBEDDED_IMAGE_PIXELS`, the same size judgement as every other
  // picture reader), and the running total of what this reader has inflated (`MAX_DOCUMENT_BYTES`).
  if (
    !pictureSizeOk(width, height) ||
    !Number.isSafeInteger(expectedLength) ||
    expectedLength <= 0 ||
    spent.bytes + expectedLength > MAX_DOCUMENT_BYTES
  )
    return undefined;
  let samples: Uint8Array;
  try {
    const inflated = inflateSync(contents, { maxOutputLength: expectedLength });
    // A view on the Buffer's memory, not a second copy of it.
    samples = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
    spent.bytes += samples.length;
  } catch {
    // Any failure is charged the declared size: zlib may have inflated all of it before it threw (a truncated stream, a
    // bad checksum), and what it did cannot be read back. A hostile file loses its own later pictures; an ordinary one
    // has no corrupt picture.
    spent.bytes += expectedLength;
    return undefined;
  }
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
    numberOf(doc.resolve(mask.dict.get("Width"))) !== width ||
    numberOf(doc.resolve(mask.dict.get("Height"))) !== height
  )
    return undefined;
  if (readColourChannels(doc, mask.dict.get("ColorSpace")) !== 1) return undefined;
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
  // bytes it reads from the file (`rawStreamBytes`), so sharing the document's budget with the first pass costs it
  // little: a budget of its own was considered and left (it would add a second kind of document view).
  const doc = source instanceof Uint8Array ? openPdfObjects(source) : source;
  const cache = documentCacheOf(doc);
  // A JPEG we pass through is a VIEW of the file when it is not encrypted (a decrypted one is a copy): it holds no
  // memory of its own, so the cache does not price it, and a scan of large JPEGs does not push out the pages and forms
  // that do cost memory.
  const isEncrypted = doc.trailer().has("Encrypt");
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
      (image) => (image === undefined || image.viewOfFile === true ? 0 : image.bytes.length),
      () => readImage(ref),
    );
  };

  const readImage = (ref: string): EmbeddedImage | undefined => {
    const refMatch = /^(\d+)R(\d*)$/.exec(ref);
    if (!refMatch) return undefined;
    let stream: PdfValue | undefined;
    try {
      stream = doc.resolve({ kind: "ref", num: Number(refMatch[1]), gen: refMatch[2] ? Number(refMatch[2]) : 0 });
    } catch (error) {
      // A refusal for security refuses the document; the others leave the picture unread.
      rethrowSecurityRefusal(error);
      return undefined;
    }
    if (stream?.kind !== "stream") return undefined;
    const dict = stream.dict;
    if (nameOf(doc.resolve(dict.get("Subtype"))) !== "Image") return undefined;
    // Read by its value, not its presence: `/ImageMask false` is legal and is no stencil.
    const imageMask = entryOf(doc, dict, "ImageMask");
    if (imageMask?.kind === "bool" && imageMask.value) return undefined;
    // `/Decode` by its value too: a dead reference is not a decode array.
    if (entryOf(doc, dict, "Decode") !== undefined) return undefined;
    const width = numberOf(doc.resolve(dict.get("Width")));
    const height = numberOf(doc.resolve(dict.get("Height")));
    const channels = readColourChannels(doc, dict.get("ColorSpace"));
    if (width === undefined || height === undefined || channels === undefined) return undefined;
    if (numberOf(doc.resolve(dict.get("BitsPerComponent"))) !== 8) return undefined;
    // By its value too: producers write `/SMask null`, and read as a mask it would cost an unmasked picture its
    // byte-for-byte path.
    const softMask = entryOf(doc, dict, "SMask");

    // `imageFilterOf`: a JPEG compressed again (`/Filter [/FlateDecode /DCTDecode]`) is published byte for byte too,
    // once the Flate is undone — the bytes delivered are then the JPEG the document really carries.
    if (imageFilterOf(doc, dict) === "DCTDecode") {
      if (softMask !== undefined) return undefined;
      let raw: Uint8Array;
      try {
        raw = doc.imageStreamOf(stream).data;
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
      // A view only under the DCT filter alone: a chain (`[/FlateDecode /DCTDecode]`) inflated these bytes just now.
      const isViewOfFile = !isEncrypted && singleFilterOf(doc, dict) === "DCTDecode";
      return {
        bytes: raw,
        mimeType: "image/jpeg",
        width,
        height,
        ...(isViewOfFile ? { viewOfFile: true as const } : {}),
      };
    }

    const pixels = decodeFlatePixels(doc, stream, { width, height, channels }, spent);
    if (pixels === undefined) return undefined;
    let output = pixels;
    let outputChannels: 1 | 2 | 3 | 4 = channels;
    if (softMask !== undefined) {
      const alpha = readSoftMaskAlpha(doc, softMask, { width, height }, { spent, cache });
      if (alpha === undefined) return undefined;
      outputChannels = channels === 3 ? 4 : 2;
      output = new Uint8Array(width * height * outputChannels);
      // A flat loop: a `subarray` per pixel would be one view per pixel.
      for (
        let pixel = 0, inputOffset = 0, outputOffset = 0;
        pixel < width * height;
        pixel++, inputOffset += channels, outputOffset += outputChannels
      ) {
        for (let channel = 0; channel < channels; channel++)
          output[outputOffset + channel] = pixels[inputOffset + channel]!;
        output[outputOffset + channels] = alpha[pixel]!;
      }
    }
    const png = encodePngDeflate(width, height, outputChannels, output);
    return png === undefined ? undefined : { bytes: png, mimeType: "image/png", width, height };
  };
  return readOnce;
}

/** Kept here for the existing importers; the one implementation lives in `png-unfilter.ts`. */
export { unfilterPngRows };
