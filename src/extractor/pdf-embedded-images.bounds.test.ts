/**
 * A Flate image stream is inflated with a ceiling derived from its DECLARED size
 * (width x height x channels, plus one filter byte per row under a PNG predictor), like `png-decode.ts`.
 * Without it a few kilobytes of zeros inflate to gigabytes before the length check can refuse them.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

const inflateOptions: Array<{ maxOutputLength?: number } | undefined> = [];
vi.mock("node:zlib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:zlib")>();
  const inflateSync = (buf: Parameters<typeof actual.inflateSync>[0], options?: { maxOutputLength?: number }) => {
    inflateOptions.push(options);
    return actual.inflateSync(buf, options);
  };
  return { ...actual, inflateSync, default: { ...actual, inflateSync } };
});

import { openEmbeddedImages } from "./pdf-embedded-images";

/** The PDFs, built with a PDF writer then frozen (14/12/2026): one image XObject, Width 10, Height 10, BitsPerComponent 8,
 *  ColorSpace DeviceRGB, its raw zlib stream holding zeros (5 KB on disk for 5 MB inflated); with a mask, the mask is object 4
 *  (DeviceGray, 10x10) and the image object 5, otherwise the image is object 4. */
const readerOf = (name: string) => openEmbeddedImages(builtPdf("pdf-embedded-images.bounds", name));

afterEach(() => {
  inflateOptions.length = 0;
});

describe("pdf-embedded-images — inflate ceiling", () => {
  it("refuses a 10x10 RGB image whose stream inflates to 5 MB, and asks zlib for a ceiling", async () => {
    const read = await readerOf("rgb 10x10 inflating to 5 MB");
    inflateOptions.length = 0;
    expect(read("4R")).toBeUndefined();
    expect(inflateOptions.length).toBeGreaterThan(0);
    for (const o of inflateOptions) {
      expect(o?.maxOutputLength, "inflateSync called without maxOutputLength").toBeDefined();
      expect(o!.maxOutputLength!).toBeLessThan(10_000);
    }
  });

  it("a stream of exactly width x height x channels bytes still decodes to a PNG", async () => {
    expect((await readerOf("rgb 10x10 exact"))("4R")?.mimeType).toBe("image/png");
  });

  it("a PNG-predictor stream of exactly height x (stride + 1) bytes still decodes (the ceiling counts the filter bytes)", async () => {
    // DecodeParms: Predictor 15, Colors 3, BitsPerComponent 8, Columns 10; 10 x (10 x 3 + 1) bytes.
    expect((await readerOf("rgb 10x10 png predictor exact"))("4R")?.mimeType).toBe("image/png");
  });

  it("the SMask (alpha) path is bounded too: a 5 MB mask on a legitimate 10x10 image is refused, with a ceiling", async () => {
    const read = await readerOf("rgb 10x10 with a 5 MB mask");
    inflateOptions.length = 0;
    expect(read("5R")).toBeUndefined();
    expect(inflateOptions.length).toBe(2);
    for (const o of inflateOptions)
      expect(o?.maxOutputLength, "inflateSync called without maxOutputLength").toBeDefined();
    expect(inflateOptions[1]!.maxOutputLength!).toBeLessThan(10_000);
  });

  it("a legitimate image with its mask still decodes to a 4-channel PNG", async () => {
    expect((await readerOf("rgb 10x10 with its mask"))("5R")?.mimeType).toBe("image/png");
  });
});
