/** Every specimen and near miss of every cover family, replayed on its real page: the size its picture is published at.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { jpegHeader } from "doc-ir/internal";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { COVER_FAMILIES, type CoverFamilySpecimen } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** A PNG's or a JPEG's pixel size, from its header. */
const sizeOf = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (bytes[0] !== 0x89) return jpegHeader(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
};

/** The pixel sizes of the pictures published on the specimen's page. */
async function publishedSizes(specimen: CoverFamilySpecimen): Promise<{ width: number; height: number }[]> {
  const extraction = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))), "en", {
    firstPages: specimen.page,
  });
  const shas = new Set<string>();
  walkBlocks(extraction.pages[specimen.page - 1] ?? [], (block) => {
    if (block.kind === "image") shas.add(block.ref.sha256);
  });
  return (extraction.images ?? []).flatMap((image) => {
    const size = shas.has(image.sha256) ? sizeOf(image.bytes) : undefined;
    return size === undefined ? [] : [{ width: size.width, height: size.height }];
  });
}

/** The cover among a page's pictures: the largest. Its logos are published beside it since 16/12/2026 (a picture of a
 *  marker's height that no word follows is a block, `../pdf-page-images.ts`: NSERC p1's logo, 16-exactitude p1's two). */
const coverOf = (sizes: readonly { width: number; height: number }[]): { width: number; height: number } | undefined =>
  [...sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0];

describe("cover families: each specimen's picture is cut, each near miss's is left whole", () => {
  for (const family of COVER_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${specimen.page} is published ${specimen.width} x ${specimen.height}`, async () => {
        // FAILS WITH (16/12/2026, both NSERC p1): AssertionError: expected 1184 to be less than or equal to 4 — the
        // cover published whole, 2412 px tall, its plain top band under the title.
        const cover = coverOf(await publishedSizes(specimen));
        expect(cover?.width).toBe(specimen.width);
        // Within 4 px: the band ends on a whole row of the picture.
        expect(Math.abs((cover?.height ?? 0) - specimen.height)).toBeLessThanOrEqual(4);
      });
    }
    for (const nearMiss of family.nearMisses) {
      it(`${family.name}: ${nearMiss.file} page ${nearMiss.page} keeps ${nearMiss.width} x ${nearMiss.height}`, async () => {
        expect(coverOf(await publishedSizes(nearMiss))).toEqual({ width: nearMiss.width, height: nearMiss.height });
      });
    }
  }
});
