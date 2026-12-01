/** The image reader's two JPEG paths, the RGB/grey one (`decodeJpegRgb`) and the CMYK one (`cmykToRgb`), against
 *  libjpeg-turbo: on every JPEG of the repository (native and half size) and every built layout (native, half and
 *  enlarged by half), the RGB is libjpeg-turbo's, byte for byte — for four components, our DeviceCMYK polynomial on
 *  libjpeg-turbo's CMYK (`codecs/jpeg/libjpeg-reference.test.support.ts` says how the reference was made). Two
 *  components have no path: the reader gives nothing. */
import { describe, expect, it } from "vitest";

import { buildJpeg } from "./codecs/jpeg/jpeg-builder.test.support";
import { LAYOUTS, one, sizesOf, TABLES } from "./codecs/jpeg/layouts.test.support";
import {
  LAYOUT_REFERENCE,
  REPOSITORY_REFERENCE,
  sha256,
  sizeKey,
  type ReferenceHashes,
} from "./codecs/jpeg/libjpeg-reference.test.support";
import { repositoryJpegs } from "./codecs/jpeg/repo-jpegs.test.support";
import { seededCoefficients } from "./codecs/jpeg/jpeg-builder.test.support";
import { readJpegFrame } from "./codecs/jpeg/format";
import { cmykToRgb, decodeJpegRgb } from "./pdf-image-pixels";

const sizeOf = (key: string): { width: number; height: number } | undefined => {
  if (key === "native") return undefined;
  const [width, height] = key.split("x").map(Number);
  return { width: width!, height: height! };
};

/** The reader's RGB of `jpeg` at `key`, as the image XObject asks for it (CMYK always at a drawn size). */
function readerRgb(jpeg: Uint8Array, key: string): string {
  const frame = readJpegFrame(jpeg)!;
  const size = sizeOf(key);
  const rgb =
    frame.components === 4
      ? cmykToRgb(jpeg, undefined, size ?? { width: frame.width, height: frame.height })
      : decodeJpegRgb(jpeg, size);
  return rgb === undefined ? "nothing" : sha256(rgb.data);
}

/** Each size of `reference` whose RGB differs from the reader's. */
function differences(name: string, jpeg: Uint8Array, reference: Readonly<Record<string, ReferenceHashes>>): string[] {
  return Object.entries(reference)
    .map(([key, expected]) => [key, readerRgb(jpeg, key), expected.rgb] as const)
    .filter(([, actual, expected]) => actual !== expected)
    .map(([key, actual]) => `${name} at ${key}: ${actual}`);
}

describe("the image reader's JPEG RGB is libjpeg-turbo's", () => {
  it("on every JPEG of the repository, at the native size and at half size", () => {
    const jpegs = repositoryJpegs();
    expect(jpegs.length).toBeGreaterThanOrEqual(95);
    expect(jpegs.flatMap(([name, jpeg]) => differences(name, jpeg, REPOSITORY_REFERENCE[name] ?? {}))).toEqual([]);
  }, 120_000);

  it("on every built layout, at its three sizes", () => {
    const found = LAYOUTS.flatMap(([name, built]) => {
      const reference = LAYOUT_REFERENCE[name] ?? {};
      expect(Object.keys(reference).sort()).toEqual(sizesOf(built).map(sizeKey).sort());
      return differences(name, buildJpeg(built), reference);
    });
    expect(found).toEqual([]);
  });

  it("gives nothing for a two-component JPEG", () => {
    const jpeg = buildJpeg({
      width: 37,
      height: 21,
      quantTables: TABLES,
      coefficient: seededCoefficients(14),
      components: [one(1), one(2, 1, 1, 1)],
    });
    expect(decodeJpegRgb(jpeg)).toBeUndefined();
  });
});
