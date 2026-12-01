/** A JPEG's format read from its frame header alone (`format.ts`), without decoding: what the copy of a JPEG as it is
 *  and the cause of an unread picture decide on. Two readings must agree: for every frame our decoder refuses for its
 *  FORMAT, the header gives the decoder's own reason; for every JPEG of the repository (all decoded), it gives none. */
import { describe, expect, it } from "vitest";

import { decodeBaselineJpeg } from "./decode-baseline";
import { JpegNotHandledError } from "./errors";
import { findJpegFormatRefusal, readJpegFrame } from "./format";
import { buildJpeg, seededCoefficients } from "./jpeg-builder.test.support";
import { one, TABLES } from "./layouts.test.support";
import { repositoryJpegs } from "./repo-jpegs.test.support";

const base = { width: 16, height: 16, quantTables: TABLES, coefficient: seededCoefficients(9) };

describe("the format of a JPEG, from its frame header", () => {
  it("reads the frame header: marker, precision, components and size", () => {
    const jpeg = buildJpeg({ ...base, width: 37, height: 21, components: [one(1), one(2), one(3)] });
    expect(readJpegFrame(jpeg)).toEqual({ marker: 0xc0, precision: 8, components: 3, width: 37, height: 21 });
  });

  it.each([
    ["arithmetic coding (SOF9)", { ...base, components: [one(1)], frameMarker: 0xc9 }],
    ["progressive arithmetic coding (SOF10)", { ...base, components: [one(1)], frameMarker: 0xca }],
    ["lossless (SOF3)", { ...base, components: [one(1)], frameMarker: 0xc3 }],
    ["hierarchical (SOF5)", { ...base, components: [one(1)], frameMarker: 0xc5 }],
    ["12-bit precision", { ...base, components: [one(1)], precision: 12 }],
    ["five components", { ...base, components: [1, 2, 3, 4, 5].map((id) => one(id)), adobeTransform: 0 }],
  ])("%s: refused, for the reason our decoder gives", (_, built) => {
    const jpeg = buildJpeg(built);
    let reason: string | undefined;
    try {
      decodeBaselineJpeg(jpeg);
    } catch (error) {
      if (error instanceof JpegNotHandledError) reason = error.reason;
    }
    expect(reason).toBeDefined();
    expect(findJpegFormatRefusal(readJpegFrame(jpeg)!)).toBe(reason);
  });

  it("finds no format refusal on any JPEG of the repository", () => {
    const refused = repositoryJpegs()
      .map(([name, jpeg]) => [name, readJpegFrame(jpeg)] as const)
      .filter(([, frame]) => frame === undefined || findJpegFormatRefusal(frame) !== undefined);
    expect(refused).toEqual([]);
  });

  it("gives no frame for bytes that are not a JPEG, or a JPEG cut before its frame header", () => {
    expect(readJpegFrame(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined();
    expect(readJpegFrame(buildJpeg({ ...base, components: [one(1)] }).subarray(0, 10))).toBeUndefined();
  });
});
