/** Every specimen of the family « contents by depth » (`./contents-depth.ts`; specimens in
 *  `./contents-depth-specimens.test.support.ts`), replayed on its real page: each entry the specimen selects sits at the
 *  depth the owner gave it. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../extractor/pdf";
import { CONTENTS_BY_DEPTH_SPECIMENS } from "./contents-depth-specimens.test.support";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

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

/** Each paragraph of a page with its depth in nested lists. */
const depthsOf = (blocks: readonly IRBlock[], depth = 0): { text: string; depth: number }[] =>
  blocks.flatMap((block) => {
    if (block.kind === "paragraph")
      return [
        {
          text: block.inlines
            .map((inline) => inline.text)
            .join("")
            .replace(/\s+/gu, " ")
            .trim(),
          depth,
        },
      ];
    if (block.kind === "list") return block.items.flatMap((item) => depthsOf(item, depth + 1));
    return [];
  });

describe("family « contents by depth »: each specimen keeps the owner's verdict", () => {
  for (const specimen of CONTENTS_BY_DEPTH_SPECIMENS)
    it(`${specimen.file} page ${String(specimen.page)}`, async () => {
      const page = depthsOf((await extracted(specimen.file)).pages[specimen.page - 1] ?? []);
      // FAILS WITH (16/12/2026, before the family): every entry at depth 0, « 1.1 Legislative … » included.
      for (const [selects, depth] of specimen.depths) {
        const selected = page.filter(({ text }) => selects.test(text));
        expect(selected.length, `${selects.source} selects no paragraph`).toBe(1);
        expect(selected[0]!.depth, selects.source).toBe(depth);
      }
    });
});
