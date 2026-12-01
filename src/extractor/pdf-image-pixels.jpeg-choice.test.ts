/** Both JPEG paths of the image reader, the RGB/grey one (`decodeJpegRgb`) and the CMYK one (`cmykToRgb`), take their
 *  raw components from the decoder choice (`codecs/jpeg-decoder-choice.ts`): with the switch on, our decoder answers,
 *  and the pixels are the same as with the vendored decoder. Our decoder is wrapped here to count its calls. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jpegRendering, setJpegRendering, setOwnJpegDecoder } from "./codecs/jpeg-decoder-choice";
import { openPdfObjects } from "./pdf-objects/document";
import { cmykToRgb, decodeJpegRgb } from "./pdf-image-pixels";

const ours = vi.hoisted(() => ({ calls: 0 }));

vi.mock("./codecs/jpeg/decode-baseline", async (importOriginal) => {
  const original = await importOriginal<typeof import("./codecs/jpeg/decode-baseline")>();
  return {
    ...original,
    decodeBaselineJpeg: (...args: Parameters<typeof original.decodeBaselineJpeg>) => {
      ours.calls += 1;
      return original.decodeBaselineJpeg(...args);
    },
  };
});

const YCBCR_JPEG = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/jpeg/ours-420-64x48.jpg")));

/** The four-component Adobe JPEG of `fixtures/pdf/digital-cmyk-jpeg.pdf` (image `Im1`). */
function cmykJpeg(): Uint8Array {
  const file = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/digital-cmyk-jpeg.pdf")));
  const doc = openPdfObjects(file);
  const stream = doc.resolve(doc.resolveDictionary(doc.readPages()[0]!.resources?.get("XObject"))?.get("Im1"));
  if (stream?.kind !== "stream") throw new Error("fixture image missing");
  return file.subarray(stream.start, stream.start + stream.length);
}

/** libjpeg-turbo's RGB of `fixtures/jpeg/ours-420-64x48.jpg`, read through Pillow 12.3 (`Image.convert("RGB")`),
 *  01/12/2026. */
const LIBJPEG_TURBO_RGB_SHA256 = "1bcf8dd6d13038eea9da484a19e7d3c7e99729e29e8c9b45d0c05c7b89b728f3";

// Each test starts from the vendored decoder's rendering and turns on what it measures; the default is read apart.
beforeEach(() => {
  setOwnJpegDecoder(false);
  setJpegRendering({});
});

afterEach(() => {
  setOwnJpegDecoder(false);
  setJpegRendering({});
  ours.calls = 0;
});

describe("the image reader's JPEG paths go through the decoder choice", () => {
  it("gives the same pixels through our decoder, which it calls once per picture", () => {
    const drawn = { width: 40, height: 30 };
    const vendored = [decodeJpegRgb(YCBCR_JPEG, drawn)!.data, cmykToRgb(cmykJpeg(), undefined, drawn)!.data];
    expect(ours.calls).toBe(0);
    setOwnJpegDecoder(true);
    const withOurs = [decodeJpegRgb(YCBCR_JPEG, drawn)!.data, cmykToRgb(cmykJpeg(), undefined, drawn)!.data];
    expect(ours.calls).toBe(2);
    expect(withOurs.map((data, i) => Buffer.from(data).equals(Buffer.from(vendored[i]!)))).toEqual([true, true]);
  });

  it("🔴 gives libjpeg-turbo's RGB BY DEFAULT: our decoder and the three options are on at load (01/12/2026)", async () => {
    vi.resetModules();
    const fresh = await import("./pdf-image-pixels");
    const rgb = fresh.decodeJpegRgb(YCBCR_JPEG, { width: 64, height: 48 })!.data;
    expect(createHash("sha256").update(rgb).digest("hex")).toBe(LIBJPEG_TURBO_RGB_SHA256);
  });

  it("renders as the vendored decoder once the options are cleared", () => {
    expect(jpegRendering()).toEqual({});
  });

  it("gives libjpeg-turbo's RGB with our decoder and the three libjpeg options on", () => {
    setOwnJpegDecoder(true);
    setJpegRendering({ idct: "islow", upsampling: "fancy", colour: "libjpeg" });
    const rgb = decodeJpegRgb(YCBCR_JPEG, { width: 64, height: 48 })!.data;
    expect(createHash("sha256").update(rgb).digest("hex")).toBe(LIBJPEG_TURBO_RGB_SHA256);
  });
});
