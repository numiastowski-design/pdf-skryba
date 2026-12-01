/** Both JPEG paths of the image reader, the RGB/grey one (`decodeJpegRgb`) and the CMYK one (`cmykToRgb`), take their
 *  raw components from the decoder choice (`codecs/jpeg-decoder-choice.ts`): with the switch on, our decoder answers,
 *  and the pixels are the same as with the vendored decoder. Our decoder is wrapped here to count its calls. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { setOwnJpegDecoder } from "./codecs/jpeg-decoder-choice";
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

afterEach(() => {
  setOwnJpegDecoder(false);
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
});
