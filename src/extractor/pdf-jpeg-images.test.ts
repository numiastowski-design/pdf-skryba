/** The JPEG image XObjects of digital pages, as the image reader takes them (`pdf-jpeg-images.ts`). Each RGB hash is
 *  libjpeg-turbo's pixels for the same stream at the dictionary's size, computed 01/12/2026 with Pillow 12.3.0 over
 *  libjpeg-turbo 3.1.4.1 (`jpeg-reference/libjpeg-reference.test.support.ts`): for one or three components its RGB, for
 *  four our DeviceCMYK polynomial on its CMYK, a `/Decode` applied by our sample mapping (`decodeSample`), a drawn size
 *  smaller than the JPEG's by libjpeg-turbo's scaled decode, then the reader's nearest-sample rule (02/12/2026,
 *  `jpeg-skryba` 0.5.0; before, that rule on the full-size pixels). The hashes replace those of pdf.js (1/11/2026), which
 *  held the rendering of the decoder removed on 01/12/2026. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decodeJpegImageObject } from "./pdf-jpeg-images";
import { openPdfObjects } from "./pdf-objects/document";

const RGB_24 = 3;
const KINDS = { rgb: RGB_24, rgba: 4 };
const RGB_SHA256 = "4a14635b5d78a3a551e0979b68a94c63cb0305e72fac8ce0a8045b274ff99df7";
const FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-cmyk-jpeg.pdf")));

describe("jpegImageObjectOf: a CMYK JPEG image read by our decoder", () => {
  it("gives libjpeg-turbo's CMYK through our polynomial, at the image's size, in 24-bit format", () => {
    const doc = openPdfObjects(FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    expect([image.width, image.height, image.kind, image.data.length]).toEqual([64, 48, RGB_24, 64 * 48 * 3]);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(RGB_SHA256);
  });

  it("an image that is not a CMYK JPEG is not decoded here", () => {
    const ccitt = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/60-Image-CCITT-Groupe4.pdf")));
    const doc = openPdfObjects(ccitt);
    expect(decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)).toBeUndefined();
  });
});

const RGB_GRAY_FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-rgb-gray-jpeg.pdf")));

describe("jpegImageObjectOf: the RGB and grey JPEGs", () => {
  it("the grey one gives libjpeg-turbo's bytes", () => {
    const doc = openPdfObjects(RGB_GRAY_FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im2", KINDS)!;
    expect([image.width, image.height, image.kind]).toEqual([64, 48, RGB_24]);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      "123ddb98b3fb2fbfc8c3e8704398d45d90c81e4184842e9f67a82e2e6c4b3cfe",
    );
  });

  it("the RGB one gives libjpeg-turbo's bytes: its YCbCr conversion and rounding", () => {
    const doc = openPdfObjects(RGB_GRAY_FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      "9fca7ff0917a525c725260aee6669b92ce1923f362c072826c1670c61e821d8f",
    );
  });
});

/** The RGB fixture's page, with the image `Im1`'s dictionary edited by `edit` (pdf-lib, in memory). */
async function fixtureWithImage(
  edit: (dict: import("@cantoo/pdf-lib").PDFDict, ctx: import("@cantoo/pdf-lib").PDFContext) => void,
): Promise<Uint8Array> {
  const { PDFDocument, PDFName } = await import("@cantoo/pdf-lib");
  const pdf = await PDFDocument.load(RGB_GRAY_FILE);
  const ctx = pdf.context;
  const page = pdf.getPage(0);
  const xobjects = page.node.Resources()!.lookup(PDFName.of("XObject")) as import("@cantoo/pdf-lib").PDFDict;
  const ref = xobjects.get(PDFName.of("Im1"))!;
  const stream = ctx.lookup(ref) as import("@cantoo/pdf-lib").PDFRawStream;
  const dict = stream.dict;
  edit(dict, ctx);
  return pdf.save();
}

describe("jpegImageObjectOf: the refused cases are not decoded here", () => {
  it("a soft mask: refused", async () => {
    const { PDFName } = await import("@cantoo/pdf-lib");
    const smask = await fixtureWithImage((dict, ctx) => dict.set(PDFName.of("SMask"), ctx.obj(1)));
    for (const file of [smask]) {
      const doc = openPdfObjects(file);
      expect(decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)).toBeUndefined();
    }
  });
});

const YCCK_FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-ycck-jpeg.pdf")));

describe("jpegImageObjectOf: a YCCK JPEG (transform 2, four components)", () => {
  it("gives libjpeg-turbo's YCCK -> CMYK, through our polynomial", () => {
    const doc = openPdfObjects(YCCK_FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    expect([image.width, image.height, image.kind]).toEqual([64, 48, RGB_24]);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      "0013bd5be406a501f21ba49dbb339bdc50b3bb6b3f9ea8f14a26d94586ff564f",
    );
  });
});

const DECODE_FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-decode-jpeg.pdf")));

describe("jpegImageObjectOf: a /Decode, applied sample by sample to libjpeg-turbo's pixels", () => {
  // First 16 hex of the sha256.
  it.each([
    ["DecodeInv", "05cff4825527d882"],
    ["DecodeHalf", "924bdcf1c4db952a"],
    ["GrayDecode", "a498637e74ccf4df"],
  ])("%s gives libjpeg-turbo's pixels under its /Decode", (name, prefix) => {
    const doc = openPdfObjects(DECODE_FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, name, KINDS)!;
    expect(createHash("sha256").update(image.data).digest("hex").slice(0, 16)).toBe(prefix);
  });
});

describe("jpegImageObjectOf: a JPEG in an encrypted PDF (decrypted stream, filter as an array)", () => {
  // Fixture 59 is a made-up ENCRYPTED document (its generator, through qpdf) whose image `Im1` is the file
  // `fixtures/jpeg/ours-420-64x48.jpg`, its filter the one-element array [/DCTDecode]. The same file put in a CLEAR PDF
  // built here gives the pixels to expect.
  it("Im1 of the encrypted document gives the pixels of the same JPEG read in the clear", async () => {
    const jpeg = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/jpeg/ours-420-64x48.jpg")));
    const { PDFDocument, PDFName } = await import("@cantoo/pdf-lib");
    const clearPdf = await PDFDocument.create();
    const ref = clearPdf.context.register(
      clearPdf.context.stream(jpeg, {
        Type: "XObject",
        Subtype: "Image",
        Width: 64,
        Height: 48,
        ColorSpace: "DeviceRGB",
        BitsPerComponent: 8,
        Filter: "DCTDecode",
      }),
    );
    clearPdf.addPage([200, 200]).node.normalizedEntries().XObject.set(PDFName.of("Im1"), ref);
    const clearDoc = openPdfObjects(await clearPdf.save());
    const clear = decodeJpegImageObject(clearDoc, clearDoc.readPages()[0]!, "Im1", KINDS)!;
    expect([clear.width, clear.height, clear.data.length]).toEqual([64, 48, 64 * 48 * 3]);

    const file = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/59-Document-Chiffre-RC4.pdf")));
    // The stream is NOT the JPEG in the file as written: an unencrypted fixture would make this test say nothing.
    expect(Buffer.from(file).includes(Buffer.from(jpeg.subarray(0, 64)))).toBe(false);
    const doc = openPdfObjects(file);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    expect([image.width, image.height]).toEqual([64, 48]);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      createHash("sha256").update(clear.data).digest("hex"),
    );
  });
});

describe("jpegImageObjectOf: a size that differs from the JPEG's: resampled to the drawn size", () => {
  // The fixture draws a 64 × 48 JPEG at 10 × 10: libjpeg-turbo's decode scaled to 1/4 (16 × 12, the smallest of its
  // scales that covers 10 × 10), nearest-sampled. First 16 hex of the sha256. It was 000ad30dedccb1ea until
  // `jpeg-skryba` 0.5.0: the full-size pixels, nearest-sampled.
  it("SizeMismatch gives libjpeg-turbo's pixels at the drawn size", () => {
    const doc = openPdfObjects(DECODE_FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "SizeMismatch", KINDS)!;
    expect([image.width, image.height]).toEqual([10, 10]);
    expect(createHash("sha256").update(image.data).digest("hex").slice(0, 16)).toBe("859a6ca4b6ed6866");
  });
});

describe("jpegImageObjectOf: a CMYK JPEG whose size differs, resampled", () => {
  // The fixture declares a 64 × 48 CMYK JPEG as 10 × 10: libjpeg-turbo's CMYK scaled to 1/4 (16 × 12), nearest-sampled,
  // through our polynomial. It was 431f10a6f7907919 until `jpeg-skryba` 0.5.0 (the full-size CMYK, nearest-sampled).
  it("gives libjpeg-turbo's pixels at the drawn size", () => {
    const file = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-cmyk-size-jpeg.pdf")));
    const doc = openPdfObjects(file);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    expect([image.width, image.height]).toEqual([10, 10]);
    expect(createHash("sha256").update(image.data).digest("hex").slice(0, 16)).toBe("52fe7245616bf8a6");
  });
});

/** What the object holds, not what it would show. Its `data` is a lazy accessor: a JPEG the page republishes byte for
 *  byte is never decoded, and the object then holds its compressed bytes only. Charged at the price of its pixels
 *  alone, it evicted from the document cache the entries really held (page content, forms). */
describe("jpegImageObjectOf: the bytes the object may hold", () => {
  it("🔴 declares its compressed bytes PLUS the pixels a decoding would materialise, before and after", () => {
    // Failed with `heldBytes` absent (pixels alone, without the `raw` the closure keeps), then with `raw.length`
    // alone before decoding (far less than what is held once the byte-for-byte path abstains). A ceiling is held
    // by excess.
    const doc = openPdfObjects(FILE);
    const image = decodeJpegImageObject(doc, doc.readPages()[0]!, "Im1", KINDS)!;
    const pixels = image.width * image.height * RGB_24;
    const declared = image.heldBytes!;
    expect(declared).toBeGreaterThan(pixels);
    expect(image.data.length).toBe(pixels);
    expect(image.heldBytes).toBe(declared);
  });
});
