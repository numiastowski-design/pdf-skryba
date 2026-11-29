/** The pixels of a CCITT image XObject (`CCITTFaxDecode`, ISO 32000-1 §7.4.6), decoded by OUR decoder
 *  (`codecs/ccitt-fax.ts`), in the object shape the image reader takes (`pdf-images.ts`): width, height, kind, data.
 *  Decides: that an image is decoded here only when its filter is exactly `CCITTFaxDecode`, not an image mask, and its
 *  decode parameters are readable; that the rows are repacked to `ceil(width / 8)` bytes (the picture's own layout);
 *  that a `/Decode [1 0]` inverts the samples (§8.9.5.2). Anything else returns `undefined`: the image is not decoded
 *  here.
 *  NOT here: where the image is placed (`pdf-source.ts`), the decoder's bits (`codecs/ccitt-fax.ts`), the PNG (`png.ts`). */

import { decodeCcittFax } from "./codecs/ccitt-fax";
import { readSingleFilter, type PdfObjectsDocument } from "./pdf-objects/document";
import { readObjectReferenceKey, isImageSizeAllowed, type PictureScope } from "./pdf-image-pixels";
import type { PdfStream, PdfValue } from "./pdf-objects/objects";
import { readOptionalPart } from "./pdf-objects/refusal";

/** The object the image reader reads: `kind` is one of the image reader's pixel kinds (`ImageKinds`). */
export interface DecodedImageObject {
  /** The object number of the image (`<num>R`, or `<num>R<gen>` with its generation number): a block picture is read by
   *  it (`findImageReference`). */
  readonly ref: string | undefined;
  readonly width: number;
  readonly height: number;
  readonly kind: number;
  readonly data: Uint8Array;
  /** 🔴 THE BYTES THIS OBJECT RETAINS, when its `data` is LAZY and the kind alone would lie (`pdf-jpeg-images.ts`:
   *  compressed bytes before any decode, plus the pixels once decoded). The document cache charges this when it is
   *  given (`pdf-source.ts#countCachedPictureBytes`); a reader whose `data` is already materialised leaves it out and is
   *  charged by its kind. */
  readonly heldBytes?: number;
}

const numberOf = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;
const nameOf = (value: PdfValue | undefined): string | undefined => (value?.kind === "name" ? value.value : undefined);

/** A boolean entry of a dictionary: true only for a literal `true`. */
function isTrue(value: PdfValue | undefined): boolean {
  return value?.kind === "bool" && value.value;
}

/** The image stream declared under a page's resource name, when it is one we decode: an image (not a mask), filtered by
 *  CCITTFaxDecode only. */
function readCcittStream(doc: PdfObjectsDocument, declared: PdfValue | undefined): PdfStream | undefined {
  const stream = doc.resolve(declared);
  if (stream?.kind !== "stream") return undefined;
  const dict = stream.dictionary;
  if (nameOf(doc.resolve(dict.get("Subtype"))) !== "Image") return undefined;
  if (isTrue(doc.resolve(dict.get("ImageMask")))) return undefined;
  if (readSingleFilter(doc, dict) !== "CCITTFaxDecode") return undefined;
  return stream;
}

/** The image's rows repacked to `width` pixels, whatever the decoder's own layout, with `/Decode [1 0]` applied. */
function repackRows(
  image: { readonly rows: number; readonly pitch: number; readonly bits: Uint8Array },
  width: number,
  height: number,
  isInverted: boolean,
): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const data = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    const sourceRow = y < image.rows ? y : image.rows - 1;
    for (let byteIndex = 0; byteIndex < rowBytes; byteIndex += 1) {
      const packedBits = image.bits[sourceRow * image.pitch + byteIndex] ?? 0xff;
      data[y * rowBytes + byteIndex] = isInverted ? ~packedBits & 0xff : packedBits;
    }
  }
  return data;
}

/** The CCITT image `name` of the page, as an object the image reader takes, or `undefined` when it is not one we decode. */
export function decodeCcittImageObject(
  doc: PdfObjectsDocument,
  scope: PictureScope,
  name: string,
  greyOneBitKind: number,
): DecodedImageObject | undefined {
  const declared = doc.resolveDictionary(scope.resources?.get("XObject"))?.get(name);
  const stream = readCcittStream(doc, declared);
  if (stream === undefined) return undefined;
  const dict = stream.dictionary;

  const width = numberOf(doc.resolve(dict.get("Width")));
  const height = numberOf(doc.resolve(dict.get("Height")));
  // 🔴 SECURITY BOUND: the buffers of `repackRows` are sized from these two numbers, so they are bounded BEFORE
  // anything is read.
  if (width === undefined || height === undefined || !isImageSizeAllowed(width, height)) return undefined;
  const decodeParms = doc.resolveDictionary(doc.resolve(dict.get("DecodeParms")));
  const readParm = (key: string): PdfValue | undefined => doc.resolve(decodeParms?.get(key));

  // Decrypted when the file is encrypted (§7.6.2), NOT decoded: a CCITT stream is pixels, and `readStreamBytes` refuses to
  // decode it (`streams.ts`). A refusal of ours (a holder we cannot name) leaves the image unread here.
  const raw = readOptionalPart(() => doc.readRawStreamBytes(stream));
  if (raw === undefined) return undefined;
  // §7.4.6 Table 11: a missing K is 0 (Group 3, one-dimensional), missing Columns are 1728.
  const image = decodeCcittFax(raw, {
    K: numberOf(readParm("K")) ?? 0,
    EndOfLine: isTrue(readParm("EndOfLine")),
    EncodedByteAlign: isTrue(readParm("EncodedByteAlign")),
    BlackIs1: isTrue(readParm("BlackIs1")),
    Columns: numberOf(readParm("Columns")) ?? 1728,
    Rows: numberOf(readParm("Rows")) ?? height,
  });
  if (image === undefined) return undefined;

  const data = repackRows(image, width, height, hasInvertedDecode(doc, dict));
  return { ref: readObjectReferenceKey(declared), width, height, kind: greyOneBitKind, data };
}

/** `/Decode [1 0]`: the samples are inverted (§8.9.5.2). Any other array, or none, keeps them. */
function hasInvertedDecode(doc: PdfObjectsDocument, dict: ReadonlyMap<string, PdfValue>): boolean {
  const decode = doc.resolve(dict.get("Decode"));
  if (decode?.kind !== "array" || decode.items.length !== 2) return false;
  return numberOf(doc.resolve(decode.items[0])) === 1 && numberOf(doc.resolve(decode.items[1])) === 0;
}
