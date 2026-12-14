/**
 * The embedded-image reader refuses a declared size above `MAX_EMBEDDED_IMAGE_PIXELS` BEFORE inflating (the same
 * width x height test pdf.js applied before its removal), so the largest buffer it can ever hold is that cap x channels.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

let inflateCalls = 0;
vi.mock("node:zlib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:zlib")>();
  const inflateSync = (buf: Parameters<typeof actual.inflateSync>[0], options?: { maxOutputLength?: number }) => {
    inflateCalls++;
    return actual.inflateSync(buf, options);
  };
  return { ...actual, inflateSync, default: { ...actual, inflateSync } };
});

import { openEmbeddedImages } from "./pdf-embedded-images";

/** The PDFs, built with a PDF writer then frozen (14/12/2026): one image XObject, object 4, BitsPerComponent 8. */
const readerOf = (name: string) => openEmbeddedImages(builtPdf("pdf-embedded-images.pixel-cap", name));

afterEach(() => {
  inflateCalls = 0;
});

describe("pdf-embedded-images — pixel cap", () => {
  it("a 6000 x 6000 RGB image (36 M pixels, above the 25 M cap) is refused without inflating", async () => {
    // Its stream holds 10 bytes: the declared size alone refuses it.
    const read = await readerOf("rgb 6000x6000");
    inflateCalls = 0;
    expect(read("4R")).toBeUndefined();
    expect(inflateCalls).toBe(0);
  });

  it("a 4000 x 4000 gray image (16 M pixels, under the cap) is still decoded to a PNG", async () => {
    expect((await readerOf("gray 4000x4000"))("4R")?.mimeType).toBe("image/png");
  });
});
