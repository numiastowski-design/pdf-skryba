/** The JPEG decoder this package uses (`jpeg-skryba`, through its public entry, with the limits the image reader passes)
 *  against libjpeg-turbo on the repository's own JPEGs (`repo-jpegs.test.support.ts`: every public JPEG file and every
 *  DCT image of every public PDF, 95 on 01/12/2026). For each, the components at the native size and at half size are
 *  libjpeg-turbo's, byte for byte, at half size its scaled decode (`libjpeg-reference.test.support.ts` says how the
 *  reference was made). None is refused: every picture here is one the decoder takes. A new release of the dependency
 *  that renders one of them otherwise shows here. */
import { decodeJpeg } from "jpeg-skryba";
import { describe, expect, it } from "vitest";

import { comparableComponents, REPOSITORY_REFERENCE, sha256, sizeKey } from "./libjpeg-reference.test.support";
import { repositoryJpegs } from "./repo-jpegs.test.support";

const LIMITS = { maxResolutionInMP: 25, maxMemoryUsageInMB: 256 };

/** The size a reference key names, `undefined` for the native one. */
const sizeOf = (key: string): { width: number; height: number } | undefined => {
  if (key === "native") return undefined;
  const [width, height] = key.split("x").map(Number);
  return { width: width!, height: height! };
};

/** Each size the reference holds for `name` whose components differ from libjpeg-turbo's (or are refused). */
function differences(name: string, jpeg: Uint8Array): string[] {
  const found: string[] = [];
  for (const [key, expected] of Object.entries(REPOSITORY_REFERENCE[name] ?? {})) {
    const size = sizeOf(key);
    let actual: string;
    try {
      const raw = decodeJpeg(jpeg, { ...LIMITS, ...size });
      actual = size === undefined || sizeKey(raw) === key ? sha256(comparableComponents(raw)) : `size ${sizeKey(raw)}`;
    } catch (error) {
      actual = `refused: ${(error as Error).message}`;
    }
    if (actual !== expected.components) found.push(`${name} at ${key}: ${actual}`);
  }
  return found;
}

describe("the JPEG decoder on the repository's JPEGs", () => {
  const jpegs = repositoryJpegs();

  it("has a libjpeg-turbo reference for each, at two sizes (an empty population would prove nothing)", () => {
    expect(jpegs.length).toBeGreaterThanOrEqual(95);
    expect(jpegs.filter(([name]) => Object.keys(REPOSITORY_REFERENCE[name] ?? {}).length !== 2)).toEqual([]);
  });

  it("gives libjpeg-turbo's components on each, at the native size and at half size", () => {
    expect(jpegs.flatMap(([name, jpeg]) => differences(name, jpeg))).toEqual([]);
  }, 120_000);
});
