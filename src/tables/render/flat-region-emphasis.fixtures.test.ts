/** A one-column region published flat (`./pdf-table-render.ts#flatOneColumnRegion`) is prose: its bold and its heading
 *  sizes come out as they do on a page without a grid (owner's review of 17/12/2026, dgf p1 and p3, 55-PA p8 and p9).
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** A top-level block's kind, its text (white space folded) and whether every inked inline is bold. */
const shown = (block: IRBlock): { kind: string; text: string; bold: boolean } => {
  const inlines = "inlines" in block ? block.inlines : [];
  const inked = inlines.filter((inline) => inline.text.trim().length > 0);
  return {
    kind: block.kind,
    text: inlines
      .map((inline) => inline.text)
      .join("")
      .replace(/\s+/gu, " ")
      .trim(),
    bold: inked.length > 0 && inked.every((inline) => inline.marks?.includes("strong") === true),
  };
};

const pagesOf = async (file: string): Promise<{ kind: string; text: string; bold: boolean }[][]> => {
  const result = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
  return result.pages.map((page) => page.map(shown));
};

describe("a one-column region published flat keeps its bold and its headings", () => {
  let dgf: { kind: string; text: string; bold: boolean }[][] = [];
  let pa: { kind: string; text: string; bold: boolean }[][] = [];
  beforeAll(async () => {
    dgf = await pagesOf("pdf/sauvages-revus/dgf-587c284cc386.pdf");
    pa = await pagesOf("pdf/55-PA-Annual-Report-2022-Word.pdf");
  }, 120_000);

  it("dgf p1 and p3: the bold 25 pt title and the bold 15 pt sub-headings are bold headings", () => {
    const find = (page: number, start: string) => dgf[page - 1]!.find((block) => block.text.startsWith(start));
    // FAILS WITH (17/12/2026): expected { kind: 'paragraph', text: 'Sosies de messagerie : …', bold: false } to match
    // object { kind: 'heading', bold: true } — the region was published from its cells, which carried no weight nor size.
    expect(find(1, "Sosies de messagerie : deux grandes")).toMatchObject({ kind: "heading", bold: true });
    expect(find(1, "Pourquoi un sosie d'adresse mail est dangereux")).toMatchObject({ kind: "heading", bold: true });
    expect(find(3, "Ce qu'une entreprise peut faire")).toMatchObject({ kind: "heading", bold: true });
    // The body around stays plain paragraphs.
    expect(find(1, "Nous avons testé")).toMatchObject({ kind: "paragraph", bold: false });
  });

  it("55-PA p8 and p9: the bold run-in sub-heads « Pillar 1 », « Pillar 2 », « Pillar 3 » stay bold", () => {
    const find = (page: number, text: string) => pa[page - 1]!.find((block) => block.text === text);
    // FAILS WITH (17/12/2026): expected { kind: 'paragraph', text: 'Pillar 1: Our Resources and People', bold: false }
    // to match object { bold: true }.
    expect(find(8, "Pillar 1: Our Resources and People")).toMatchObject({ bold: true });
    expect(find(9, "Pillar 2: Our Infrastructure")).toMatchObject({ bold: true });
    expect(find(9, "Pillar 3: Our Culture and Practices")).toMatchObject({ bold: true });
  });
});
