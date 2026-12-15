/** Every specimen of every family of alignment (`./index.ts`), replayed on its real page: each paragraph or heading
 *  whose text the specimen selects carries the alignment the owner gave it, and the specimen selects one at least.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { ALIGNMENT_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

type Extraction = Awaited<ReturnType<typeof extractPdf>>;
const read = new Map<string, Promise<Extraction>>();
/** One extraction per file for the whole test file. */
const extracted = (file: string): Promise<Extraction> => {
  let found = read.get(file);
  if (found === undefined) {
    found = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    read.set(file, found);
  }
  return found;
};

/** Each paragraph or heading of a page: its text, and its alignment (« left » when none is written). */
const alignments = (blocks: readonly IRBlock[]): { text: string; align: string }[] => {
  const found: { text: string; align: string }[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      found.push({
        text: block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim(),
        align: block.align ?? "left",
      });
  });
  return found;
};

describe("families of alignment: each specimen keeps the owner's verdict", () => {
  for (const family of ALIGNMENT_FAMILIES)
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}, ${specimen.selects.source} is ${specimen.align}`, async () => {
        const selected = alignments((await extracted(specimen.file)).pages[specimen.page - 1] ?? []).filter(
          ({ text }) => specimen.selects.test(text),
        );
        // FAILS WITH (15/12/2026, before the families): 02-policing p4, 29 entries « right »; 10-lpc p3, 32 entries
        // « right »; 55-PA p3, « the unauthorized use … » and « Annual Report to Parliament on the administration … »
        // « center ».
        expect(selected.length, "the specimen selects no block").toBeGreaterThan(0);
        expect(selected.filter(({ align }) => align !== specimen.align)).toEqual([]);
      });
});
