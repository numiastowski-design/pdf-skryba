/** Our baseline JPEG decoder against the vendored one (`vendor/jpeg-js-decoder.cjs#decodeRaw`), on JPEGs built here:
 *  every layout the decoder takes must give the same bytes, size, component count and flags, at the native size and
 *  resampled; every stream it does not take is refused by our error, so the caller can hand it to the vendored
 *  decoder. */
import { describe, expect, it } from "vitest";

import { decodeRaw, type DecodeOptions } from "../vendor/jpeg-js-decoder.cjs";
import { decodeBaselineJpeg } from "./decode-baseline";
import { JpegDataError, JpegNotHandledError } from "./errors";
import {
  buildJpeg,
  flatQuantTable,
  rampQuantTable,
  seededCoefficients,
  type BuiltComponent,
  type BuiltJpeg,
} from "./jpeg-builder.test.support";

const TABLES = new Map([
  [0, rampQuantTable()],
  [1, flatQuantTable(3)],
]);
const one = (id: number, h = 1, v = 1, tq = 0): BuiltComponent => ({ id, h, v, tq });

function spec(name: string, overrides: Partial<BuiltJpeg> & Pick<BuiltJpeg, "components">): [string, BuiltJpeg] {
  return [
    name,
    { width: 37, height: 21, quantTables: TABLES, coefficient: seededCoefficients(name.length), ...overrides },
  ];
}

const LAYOUTS: [string, BuiltJpeg][] = [
  spec("grey", { components: [one(1)] }),
  spec("grey sampled 2x2", { components: [one(1, 2, 2)] }),
  spec("grey with restarts", { width: 32, height: 16, components: [one(1)], restartInterval: 2 }),
  spec("YCbCr 4:2:0", { components: [one(1, 2, 2), one(2, 1, 1, 1), one(3, 1, 1, 1)] }),
  spec("YCbCr 4:2:0 with restarts", {
    components: [one(1, 2, 2), one(2, 1, 1, 1), one(3, 1, 1, 1)],
    restartInterval: 3,
  }),
  spec("YCbCr 4:2:2", { width: 33, height: 17, components: [one(1, 2, 1), one(2), one(3)] }),
  spec("YCbCr 4:4:4", { components: [one(1), one(2), one(3)] }),
  spec("RGB, Adobe transform 0", { components: [one(1), one(2), one(3)], adobeTransform: 0 }),
  spec("YCbCr, Adobe transform 1", { components: [one(1), one(2), one(3)], adobeTransform: 1 }),
  spec("two components", { components: [one(1), one(2, 1, 1, 1)] }),
  spec("CMYK, Adobe transform 0", { components: [one(1), one(2), one(3), one(4)], adobeTransform: 0 }),
  spec("YCCK, Adobe transform 2", {
    components: [one(1), one(2), one(3), one(4)],
    adobeTransform: 2,
    restartInterval: 5,
  }),
  spec("YCCK 4:2:0", { components: [one(1, 2, 2), one(2), one(3), one(4, 2, 2)], adobeTransform: 2 }),
  spec("one scan per component", {
    width: 32,
    height: 16,
    components: [one(1), one(2, 1, 1, 1), one(3, 1, 1, 1)],
    scans: [[1], [2], [3]],
  }),
  spec("luma alone, then chroma interleaved", {
    width: 32,
    height: 16,
    components: [one(1, 2, 2), one(2, 1, 1, 1), one(3, 1, 1, 1)],
    scans: [[1], [2, 3]],
  }),
  spec("extended sequential (SOF1)", { components: [one(1), one(2), one(3)], frameMarker: 0xc1 }),
  spec("progressive grey", { components: [one(1)], progressive: true }),
  spec("progressive YCbCr 4:2:0 with restarts", {
    components: [one(1, 2, 2), one(2, 1, 1, 1), one(3, 1, 1, 1)],
    progressive: true,
    restartInterval: 3,
  }),
  spec("progressive YCCK", { components: [one(1), one(2), one(3), one(4)], adobeTransform: 2, progressive: true }),
];

/** The sizes each layout is decoded at: native, half, and enlarged by half. */
function sizesOf(built: BuiltJpeg): (DecodeOptions | undefined)[] {
  return [
    undefined,
    { width: Math.max(1, built.width >> 1), height: Math.max(1, built.height >> 1) },
    { width: Math.round(built.width * 1.5), height: Math.round(built.height * 1.5) },
  ];
}

const summary = (raw: { width: number; height: number; numComponents: number; ycck: boolean; transform: boolean }) => [
  raw.width,
  raw.height,
  raw.numComponents,
  raw.ycck,
  raw.transform,
];

describe("our baseline decoder gives the vendored decoder's bytes", () => {
  it.each(LAYOUTS)("%s", (_, built) => {
    const bytes = buildJpeg(built);
    for (const size of sizesOf(built)) {
      const reference = decodeRaw(bytes, { ...size });
      const ours = decodeBaselineJpeg(bytes, { ...size });
      expect(summary(ours)).toEqual(summary(reference));
      expect(Buffer.from(ours.data).equals(Buffer.from(reference.data)), `bytes at ${JSON.stringify(size)}`).toBe(true);
    }
  });

  it("follows the colorTransform option for three components without an Adobe marker", () => {
    const bytes = buildJpeg(LAYOUTS.find(([name]) => name === "YCbCr 4:4:4")![1]);
    for (const colorTransform of [true, false]) {
      expect(decodeBaselineJpeg(bytes, { colorTransform }).transform).toBe(
        decodeRaw(bytes, { colorTransform }).transform,
      );
    }
  });
});

describe("what our baseline decoder does not take, it refuses by its own error", () => {
  const base = { width: 16, height: 16, quantTables: TABLES, coefficient: seededCoefficients(9) };

  it.each([
    ["arithmetic coding", { ...base, components: [one(1)], frameMarker: 0xc9 }, "frame-type"],
    ["12-bit precision", { ...base, components: [one(1)], precision: 12 }, "precision"],
    [
      "four components without an Adobe marker",
      { ...base, components: [one(1), one(2), one(3), one(4)] },
      "adobe-marker-missing",
    ],
  ] as const)("%s", (_, built, reason) => {
    const decode = () => decodeBaselineJpeg(buildJpeg(built));
    expect(decode).toThrow(JpegNotHandledError);
    expect(decode).toThrow(reason);
  });

  it("refuses a frame above the resolution limit, as the vendored decoder does", () => {
    const bytes = buildJpeg({ ...base, width: 1200, height: 1000, components: [one(1)], coefficient: () => 0 });
    const options = { maxResolutionInMP: 1 };
    expect(() => decodeRaw(bytes, options)).toThrow();
    expect(() => decodeBaselineJpeg(bytes, options)).toThrow(new JpegDataError("resolution-limit"));
  });

  it("refuses at the memory budget the vendored decoder counts, at the same picture size", () => {
    // The vendored decoder counts 128 bytes per block, 1 byte per decoded sample, 1 per output byte, and the tables:
    // for a 512 x 512 grey picture 512 + 256 + 256 KB plus the tables, just above 1 MB. A 2 MB budget passes.
    const bytes = buildJpeg({ ...base, width: 512, height: 512, components: [one(1)], coefficient: () => 0 });
    expect(() => decodeRaw(bytes, { maxMemoryUsageInMB: 1 })).toThrow();
    expect(() => decodeBaselineJpeg(bytes, { maxMemoryUsageInMB: 1 })).toThrow(new JpegDataError("memory-limit"));
    expect(decodeBaselineJpeg(bytes, { maxMemoryUsageInMB: 2 }).width).toBe(
      decodeRaw(bytes, { maxMemoryUsageInMB: 2 }).width,
    );
  });

  it("refuses a stream cut inside its scan, as the vendored decoder does", () => {
    const bytes = buildJpeg({ ...base, components: [one(1), one(2), one(3)] });
    const cut = bytes.subarray(0, bytes.length - 20);
    expect(() => decodeRaw(cut, {})).toThrow();
    expect(() => decodeBaselineJpeg(cut)).toThrow(JpegDataError);
  });

  it("refuses bytes that are not a JPEG", () => {
    expect(() => decodeBaselineJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toThrow(
      new JpegDataError("start-of-image"),
    );
  });
});
