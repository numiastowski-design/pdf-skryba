/** The pixels of a DCT (JPEG) or Flate image XObject (ISO 32000-1 §8.9.5, filters §7.4.4 and §7.4.8), as the image
 *  reader takes them (RGB, 24 bits). The decoding rules reproduce, for byte-identical output, the reference decoder
 *  this reader was measured against:
 *  - a JPEG's raw components come from the decoder choice (`codecs/jpeg-decoder-choice.ts`: the vendored decoder, or
 *    ours behind its switch); a DeviceRGB or DeviceGray JPEG (or an ICCBased with N = 3 or 1) is converted to RGB with
 *    the reference decoder's constants (`decodeJpegRgb`), a DeviceCMYK one with our DeviceCMYK conversion
 *    (`cmykToRgb`);
 *  - a `/Decode` array (§8.9.5.2) is applied sample by sample (`applyDecode`, `decodeSample`).
 *  NOT here: the soft mask (`pdf-smask.ts`), the image XObject (`pdf-jpeg-images.ts`), the colour formulas
 *  (`pdf-colour-ours.ts`). */

import { convertCmykToRgb } from "./pdf-colour-ours";
import { decodeJpegComponents } from "./codecs/jpeg-decoder-choice";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import { rethrowSecurityRefusal } from "./pdf-objects/refusal";
import { formatReferenceKey, type PdfDictionary, type PdfValue } from "./pdf-objects/objects";

export const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;
export const readNumber = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;

/** 🔴 THE VALUE A DICTIONARY REALLY CARRIES for a key, which `dict.has` does NOT tell. `parse.ts` drops an entry
 *  written as `null` on the spot, so `has` is honest for a DIRECT value; it is not for `/Mask 12 0 R` whose object 12
 *  is free or null (§7.3.10: a reference to a free object is the null object), which an incremental update produces.
 *  Read by presence, such an entry would refuse a readable picture and the counter would blame « mask », the wrong
 *  place to look. Absent, free, or null: all three answer `undefined`. */
export const readEntry = (doc: PdfObjectsDocument, dict: PdfDictionary, key: string): PdfValue | undefined => {
  const value = doc.resolve(dict.get(key));
  return value === undefined || value.kind === "null" ? undefined : value;
};

/** Declared-size cap (width x height) above which a picture is refused BEFORE any buffer is sized from it. Starting
 *  value to calibrate. The largest buffer held is this cap x 4 channels.
 *  🔴 SECURITY BOUND: every reader asks `isImageSizeAllowed` before it sizes a buffer from the dictionary's `Width` and
 *  `Height`; without it, a few kilobytes declaring a huge picture would allocate gigabytes. */
export const MAX_EMBEDDED_IMAGE_PIXELS = 25_000_000;

/** The memory the JPEG decoder may count while it decodes (both decoders count it alike, `memory-budget.ts`), passed on every call: its own default is the whole
 *  memory of a small runtime. Starting value to calibrate. The resolution limit passed beside it is the pixel ceiling
 *  above, not the decoder's default.
 *  Defence in depth, NOT SEEN BITING and written rather than disguised: no cheap test tells this limit apart from the
 *  decoder's own; what tests hold is `isImageSizeAllowed` on the dictionary and on the frame header, upstream of the
 *  decoder. */
export const MAX_JPEG_DECODE_MEMORY_MB = 256;

const JPEG_DECODE_OPTIONS = {
  maxResolutionInMP: MAX_EMBEDDED_IMAGE_PIXELS / 1_000_000,
  maxMemoryUsageInMB: MAX_JPEG_DECODE_MEMORY_MB,
};

/** Whether a declared picture size may be allocated: two positive integers whose product is within the ceiling. */
export function isImageSizeAllowed(width: number, height: number): boolean {
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width > 0 &&
    height > 0 &&
    width * height <= MAX_EMBEDDED_IMAGE_PIXELS
  );
}

/** The component count and size a JPEG declares in its frame header (SOF), or `undefined` when none is found before
 *  the scan. */
export function readJpegFrame(raw: Uint8Array): { components: number; width: number; height: number } | undefined {
  // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC): a frame header is FF Cn, length, precision, height, width, Nf.
  let offset = 2;
  while (offset + 4 <= raw.length) {
    if (raw[offset] !== 0xff) return undefined;
    const marker = raw[offset + 1]!;
    if (marker === 0xda || marker === 0xd9) return undefined; // start of scan or end of image: no frame header before it
    const length = (raw[offset + 2]! << 8) | raw[offset + 3]!;
    if (length < 2) return undefined;
    if (isStartOfFrameMarker(marker)) {
      if (offset + 10 > raw.length) return undefined;
      const height = (raw[offset + 5]! << 8) | raw[offset + 6]!;
      const width = (raw[offset + 7]! << 8) | raw[offset + 8]!;
      return { components: raw[offset + 9]!, width, height };
    }
    offset += 2 + length;
  }
  return undefined;
}

/** Whether a JPEG marker is a start of frame: the range SOF0..SOF15 (C0..CF), less the three markers of that range
 *  that are not frame headers, DHT (C4), JPG (C8) and DAC (CC). */
function isStartOfFrameMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** The components the colour space declares (§8.6.4, §8.6.5.5): 4 for DeviceCMYK, 3 for DeviceRGB and ICCBased N = 3,
 *  1 for DeviceGray and ICCBased N = 1. `undefined` for any other space (not decoded here). */
export function countColourSpaceComponents(doc: PdfObjectsDocument, space: PdfValue | undefined): number | undefined {
  const family = readName(space);
  if (family === "DeviceCMYK") return 4;
  if (family === "DeviceRGB") return 3;
  if (family === "DeviceGray") return 1;
  const spaceArray = space?.kind === "array" ? space.items : undefined;
  if (spaceArray === undefined || readName(doc.resolve(spaceArray[0])) !== "ICCBased") return undefined;
  const iccComponents = readNumber(doc.resolve(doc.resolveDictionary(spaceArray[1])?.get("N")));
  return iccComponents === 3 || iccComponents === 1 ? iccComponents : undefined;
}

/** A RGB or grey JPEG, as RGB bytes. */
export function decodeJpegRgb(
  raw: Uint8Array,
  drawn?: { width: number; height: number },
): { width: number; height: number; data: Uint8Array } | undefined {
  let decoded;
  try {
    // Drawn at another size, the JPEG is resampled to it.
    decoded = decodeJpegComponents(raw, { ...JPEG_DECODE_OPTIONS, ...drawn });
  } catch {
    return undefined;
  }
  const pixelCount = decoded.width * decoded.height;
  const data = new Uint8Array(pixelCount * 3);
  if (decoded.numComponents === 1) writeGreyAsRgb(decoded.data, data, pixelCount);
  else if (decoded.numComponents !== 3) return undefined;
  else if (decoded.transform) writeYCbCrAsRgb(decoded.data, data, pixelCount);
  else data.set(decoded.data.subarray(0, pixelCount * 3));
  return { width: decoded.width, height: decoded.height, data };
}

/** One grey sample per pixel, written three times into `data`. */
function writeGreyAsRgb(grey: Uint8Array, data: Uint8Array, pixelCount: number): void {
  for (let pixel = 0; pixel < pixelCount; pixel += 1) data.fill(grey[pixel]!, pixel * 3, pixel * 3 + 3);
}

/** Y, Cb, Cr per pixel, converted into R, G, B in `data` with the reference decoder's constants and rounding. */
function writeYCbCrAsRgb(yCbCr: Uint8Array, data: Uint8Array, pixelCount: number): void {
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const first = yCbCr[pixel * 3]!;
    const second = yCbCr[pixel * 3 + 1]!;
    const third = yCbCr[pixel * 3 + 2]!;
    data[pixel * 3] = roundToByte(first - 179.456 + 1.402 * third);
    data[pixel * 3 + 1] = roundToByte(first + 135.459 - 0.344 * second - 0.714 * third);
    data[pixel * 3 + 2] = roundToByte(first - 226.816 + 1.772 * second);
  }
}

/** A value stored in an 8-bit clamped array: clamped to [0, 255], rounded half to even (the rounding of
 *  `Uint8ClampedArray`, which the reference decoder wrote its colours into). */
function roundToByte(value: number): number {
  const clamped = Math.min(255, Math.max(0, value));
  const floor = Math.floor(clamped);
  const fraction = clamped - floor;
  if (fraction > 0.5) return floor + 1;
  if (fraction < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

/** The `/Decode` array (§8.9.5.2), one `[Dmin, Dmax]` per component: `undefined` when absent or the default `[0 1]`
 *  (nothing to do), `null` when malformed (not decoded here). */
export function decodeArrayOf(
  doc: PdfObjectsDocument,
  dict: ReadonlyMap<string, PdfValue>,
  components: number,
): (readonly [number, number])[] | undefined | null {
  // `readEntry`, not `resolve`: a null `/Decode` is an absent one. Read otherwise it counts as a malformed array and
  // refuses an image the Flate path decodes: one dictionary, two verdicts.
  const array = readEntry(doc, dict, "Decode");
  if (array === undefined) return undefined;
  if (array.kind !== "array" || array.items.length !== components * 2) return null;
  const numbers = array.items.map((item) => readNumber(doc.resolve(item)));
  if (numbers.some((value) => value === undefined)) return null;
  const pairs: [number, number][] = [];
  for (let component = 0; component < components; component += 1)
    pairs.push([numbers[2 * component]!, numbers[2 * component + 1]!]);
  return pairs.every(([decodeMin, decodeMax]) => decodeMin === 0 && decodeMax === 1) ? undefined : pairs;
}

/** One 8-bit sample under a `/Decode` pair: `Dmin·255 + x·(Dmax − Dmin)`, the linear mapping of §8.9.5.2, stored in a
 *  clamped 8-bit array (clamped, rounded half to even: `roundToByte`). */
export function decodeSample(x: number, pair: readonly [number, number]): number {
  return roundToByte(pair[0] * 255 + x * (pair[1] - pair[0]));
}

/** An RGB or grey image's pixels under its `/Decode`, when it has one. */
export function applyDecode(
  image: { width: number; height: number; data: Uint8Array } | undefined,
  decodes: readonly (readonly [number, number])[] | undefined | null,
): { width: number; height: number; data: Uint8Array } | undefined {
  if (image === undefined || decodes === undefined || decodes === null) return image;
  const componentCount = decodes.length;
  const data = image.data;
  for (let i = 0; i < data.length; i += 1) data[i] = decodeSample(data[i]!, decodes[componentCount === 1 ? 0 : i % 3]!);
  return image;
}

/** A CMYK JPEG: the decoder's raw components, converted with our DeviceCMYK conversion. A YCCK colour transform is
 *  undone with the reference decoder's constants and rounding. */
export function cmykToRgb(
  raw: Uint8Array,
  decodes: readonly (readonly [number, number])[] | undefined,
  drawn: { width: number; height: number },
): { width: number; height: number; data: Uint8Array } | undefined {
  let decoded;
  try {
    decoded = decodeJpegComponents(raw, { ...JPEG_DECODE_OPTIONS, ...drawn });
  } catch {
    return undefined;
  }
  if (decoded.numComponents !== 4) return undefined;
  const pixelCount = decoded.width * decoded.height;
  const data = new Uint8Array(pixelCount * 3);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    // Four components, in the order C M Y K. With a colour transform (YCCK) they come as Y Cb Cr K, converted here to
    // C M Y with the reference decoder's constants and rounding; K is unchanged.
    let c = decoded.data[pixel * 4]!;
    let m = decoded.data[pixel * 4 + 1]!;
    let y = decoded.data[pixel * 4 + 2]!;
    const k = decoded.data[pixel * 4 + 3]!;
    if (decoded.ycck) {
      const luma = c;
      const cb = m;
      const cr = y;
      c = roundToByte(434.456 - luma - 1.402 * cr);
      m = roundToByte(119.541 - luma + 0.344 * cb + 0.714 * cr);
      y = roundToByte(481.816 - luma - 1.772 * cb);
    }
    if (decodes !== undefined) {
      c = decodeSample(c, decodes[0]!);
      m = decodeSample(m, decodes[1]!);
      y = decodeSample(y, decodes[2]!);
    }
    const decodedK = decodes !== undefined ? decodeSample(k, decodes[3]!) : k;
    const [red, green, blue] = convertCmykToRgb(c / 255, m / 255, y / 255, decodedK / 255);
    data[pixel * 3] = Math.min(255, Math.max(0, Math.round(red)));
    data[pixel * 3 + 1] = Math.min(255, Math.max(0, Math.round(green)));
    data[pixel * 3 + 2] = Math.min(255, Math.max(0, Math.round(blue)));
  }
  return { width: decoded.width, height: decoded.height, data };
}

/** The `formatReferenceKey` name of an indirect value, or `undefined` for a direct one. */
export function readObjectReferenceKey(declared: PdfValue | undefined): string | undefined {
  return declared?.kind === "ref" ? formatReferenceKey(declared) : undefined;
}

/** The bytes of an `/Indexed` lookup table (§8.6.6.3): a string's, or a stream's decoded; `undefined` for anything else
 *  or a refusal. */
function readLookupTable(doc: PdfObjectsDocument, table: PdfValue | undefined): Uint8Array | undefined {
  if (table?.kind === "string") return table.bytes;
  if (table?.kind !== "stream") return undefined;
  try {
    return doc.readStreamBytes(table);
  } catch (error) {
    // A refusal for security refuses the document; the others leave the picture unread.
    rethrowSecurityRefusal(error);
    return undefined;
  }
}

/** An `/Indexed` colour space (§8.6.6.3): its base's component count (1 or 3), its highest index (`hival`), and its
 *  lookup table (the bytes of the string or the stream). `undefined` when the space is not indexed or its base or table
 *  is one we do not read. */
export function readIndexedColourSpace(
  doc: PdfObjectsDocument,
  space: PdfValue | undefined,
): { base: number; hival: number; lookup: Uint8Array } | undefined {
  if (space?.kind !== "array" || space.items.length !== 4) return undefined;
  if (readName(doc.resolve(space.items[0])) !== "Indexed") return undefined;
  const base = countColourSpaceComponents(doc, doc.resolve(space.items[1]));
  if (base !== 1 && base !== 3) return undefined;
  const hival = readNumber(doc.resolve(space.items[2]));
  if (hival === undefined || hival < 0 || hival > 255) return undefined;
  const lookup = readLookupTable(doc, doc.resolve(space.items[3]));
  if (lookup === undefined) return undefined;
  if (lookup.length < (hival + 1) * base) return undefined;
  return { base, hival, lookup };
}

/** The samples of an image with 1, 2, 4 or 8 bits per component, one byte per sample (its value, not scaled). Each row
 *  starts on a byte boundary (§8.9.3). `undefined` when the bytes are too few for the image. */
export function unpackSamples(
  bytes: Uint8Array,
  width: number,
  height: number,
  components: number,
  bitsPerComponent: number,
): Uint8Array | undefined {
  if (bitsPerComponent !== 1 && bitsPerComponent !== 2 && bitsPerComponent !== 4 && bitsPerComponent !== 8)
    return undefined;
  const rowBytes = Math.ceil((width * components * bitsPerComponent) / 8);
  if (bytes.length < rowBytes * height) return undefined;
  const samplesPerRow = width * components;
  const samples = new Uint8Array(samplesPerRow * height);
  const sampleMask = (1 << bitsPerComponent) - 1;
  for (let y = 0; y < height; y += 1) {
    for (let i = 0; i < samplesPerRow; i += 1) {
      const bitOffset = i * bitsPerComponent;
      const packedByte = bytes[y * rowBytes + (bitOffset >> 3)]!;
      samples[y * samplesPerRow + i] = (packedByte >> (8 - bitsPerComponent - (bitOffset & 7))) & sampleMask;
    }
  }
  return samples;
}

/** Where a picture is painted: the resource dictionary that names it (the page's, or that of the form XObject that
 *  paints it, §7.8.3). */
export interface PictureScope {
  readonly resources: PdfDictionary | undefined;
}
