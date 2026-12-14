/** The Flate pictures with a soft mask (`pdf-flate-images.ts`). The prefixes were pdf.js's own output (`readImage`, RGBA),
 *  sha256 of its pixels, first 16 hex, measured on `fixtures/pdf/digital-flate-smask.pdf` (1/11/2026): ours are equal. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { builtPdf } from "./built-pdf.test.support";
import { decodeFlateImageObject } from "./pdf-flate-images";
import { openPdfObjects } from "./pdf-objects/document";

const RGBA_32 = 4;
const KINDS = { rgb: 3, rgba: RGBA_32 };
const FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-flate-smask.pdf")));

describe("flateImageObjectOf: a Flate image with a soft mask, in RGBA as pdf.js gave it", () => {
  it.each([
    ["Im1", "b73644e357bb40e4"],
    ["Im2", "d6084ec32145eec5"],
    ["Im3", "4a5f84049bb59100"],
  ])(
    "%s (RGB 8 × 6 with a 4 × 3 mask; indexed; 1-bit indexed with its 1-bit mask) gives the bytes pdf.js gave",
    (name, prefix) => {
      const doc = openPdfObjects(FILE);
      const image = decodeFlateImageObject(doc, doc.readPages()[0]!, name, KINDS)!;
      expect(image.kind).toBe(RGBA_32);
      expect(image.data.length).toBe(image.width * image.height * 4);
      expect(createHash("sha256").update(image.data).digest("hex").slice(0, 16)).toBe(prefix);
    },
  );
});

const RGB_24 = 3;

/** The `Im1` picture of the fixture, with one thing changed in the file (the mask's dictionary, or the picture's), as a PDF
 *  writer saved it, then frozen (14/12/2026): `fixtures/pdf-built/pdf-flate-images/<name>.pdf`; « unchanged » is the
 *  fixture saved again by the same writer, the reference the changed ones are compared with. */
const changed = (name: string): ReturnType<typeof decodeFlateImageObject> => {
  const doc = openPdfObjects(builtPdf("pdf-flate-images", name));
  return decodeFlateImageObject(doc, doc.readPages()[0]!, "Im1", KINDS);
};

describe("flateImageObjectOf: an image without a soft mask is decoded as RGB (03/11/2026)", () => {
  it("the same image, its /SMask removed, gives 24-bit RGB and no longer nothing", () => {
    const image = changed("no smask")!; // the picture's /SMask removed
    expect(image.kind).toBe(RGB_24);
    expect(image.data.length).toBe(image.width * image.height * 3);
  });
});

describe("flateImageObjectOf: the two mask refusals lifted on 03/11/2026", () => {
  it("a grey mask declared ICCBased (N 1) is read, and gives the same bytes as the same mask in DeviceGray", () => {
    const reference = changed("unchanged")!;
    // The mask's /ColorSpace set to [/ICCBased <a stream /N 1 of 4 bytes our code never reads>].
    const image = changed("mask iccbased")!;
    expect(image.kind).toBe(RGBA_32);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      createHash("sha256").update(reference.data).digest("hex"),
    );
  });

  it("a RunLength-coded mask is read, and gives the same bytes as the same mask in Flate", () => {
    const reference = changed("unchanged")!;
    // The mask's samples coded again in RunLength (§7.4.5, literal runs only), its /DecodeParms removed.
    const image = changed("mask runlength")!;
    expect(image.kind).toBe(RGBA_32);
    expect(createHash("sha256").update(image.data).digest("hex")).toBe(
      createHash("sha256").update(reference.data).digest("hex"),
    );
  });
});

describe("flateImageObjectOf: a mask we CANNOT read refuses the whole image", () => {
  // The product rule decides this, not caution: nothing invisible in the source is published. A picture published
  // opaque would SHOW what its mask hides, so the picture is left out and counted unreadable instead.
  // 🔴 THESE TWO ARE NOT GUARDS ON `isMaskSupported`, AND IT WAS MEASURED (03/11/2026): with `JPXDecode` added to its
  // filters and 16 bits added to its depths, both tests still pass. What refuses these masks is the stream reader's
  // own filter table (an image codec is never a stream filter) and `unpackSamples` (it unpacks 1, 2, 4 and 8 bits).
  // They assert the OUTCOME, which two layers hold, not the list in `isMaskSupported`.
  it("a JPEG 2000 /SMask (never decoded) leaves the image refused", () => {
    const image = changed("mask jpx"); // the mask's /Filter set to /JPXDecode
    expect(image).toBeUndefined();
  });

  it("a 16-bit-per-component /SMask leaves the image refused", () => {
    const image = changed("mask 16 bit"); // the mask's /BitsPerComponent set to 16
    expect(image).toBeUndefined();
  });
});

/** `/Mask` and `/Decode` are read by their value, never by their presence: `/Mask 12 0 R` whose object 12 is free or
 *  null still makes `dict.has("Mask")` true, and an incrementally updated PDF whose mask object was deleted lost
 *  its image. */
describe("flateImageObjectOf: a dead reference is not a mask", () => {
  it("🔴 an image whose /Mask points to a free object is read, instead of being lost", () => {
    const image = changed("mask to a free object"); // /SMask removed, /Mask 9999 0 R
    expect(image?.kind).toBe(RGB_24);
  });

  it("🔴 and neither is a dead /Decode", () => {
    const image = changed("decode to a free object"); // /SMask removed, /Decode 9998 0 R
    expect(image?.kind).toBe(RGB_24);
  });
});

/** A PNG predictor the stream reader undoes (`pdf-objects/streams.ts`), read when its parameters agree with the picture,
 *  as the embedded reader reads it (`pdf-embedded-images.ts`). 14/12/2026: since a picture the page clips is encoded from
 *  our pixels (07/12/2026), the six charts of `49-GrandSoissons` (700 x 400 RGB, `/Predictor 15 /Colors 3 /Columns 700`)
 *  were lost, counted unreadable. */
describe("flateImageObjectOf: a PNG predictor", () => {
  const SOISSONS = new Uint8Array(
    readFileSync(join(__dirname, "../../fixtures/pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf")),
  );

  it("🔴 whose parameters agree with the picture is undone: 49-GrandSoissons p6, R48", () => {
    // FAILS WITH: AssertionError: expected [ undefined, undefined, …(2) ] to deeply equal [ 700, 400, 3, 840000 ]
    const doc = openPdfObjects(SOISSONS);
    const image = decodeFlateImageObject(doc, doc.readPages()[5]!, "R48", KINDS);
    expect([image?.width, image?.height, image?.kind, image?.data.length]).toEqual([700, 400, RGB_24, 700 * 400 * 3]);
  });

  it("🔴 whose rows are not the picture's is refused: the same file with /Colors 6 /Columns 350", () => {
    // Rows of the same byte length (6 x 350 = 3 x 700), unfiltered with 6 bytes per pixel: pixels of the right count
    // and the wrong colours. FAILS WITH (guard removed): expected { ref: '59R', width: 700, …(3) } to be undefined.
    const patched = Buffer.from(SOISSONS)
      .toString("latin1")
      .replaceAll("/Colors 3", "/Colors 6")
      .replaceAll("/Columns 700", "/Columns 350");
    const doc = openPdfObjects(new Uint8Array(Buffer.from(patched, "latin1")));
    expect(decodeFlateImageObject(doc, doc.readPages()[5]!, "R48", KINDS)).toBeUndefined();
  });
});
