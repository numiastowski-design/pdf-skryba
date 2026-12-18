/** The review of 18/12/2026, lines and paragraphs: each page read by our reader keeps what its PDF page shows (lines of
 *  a box kept apart, a page number out of the block beside it, a running foot in two pieces on every page, a sentence
 *  kept whole, a running head that is no heading). Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { beforeAll, describe, expect, it } from "vitest";

import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

const textOf = (block: IRBlock): string =>
  "inlines" in block ? block.inlines.map((inline) => inline.text).join("") : "";

/** Every block with inlines, as « kind: text », line breaks as `\n`. */
const textsOf = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  walkBlocks([...blocks], (block) => {
    if ("inlines" in block) texts.push(`${block.kind}: ${textOf(block)}`);
  });
  return texts;
};

const readPages = async (file: string, firstPages: number, language: string): Promise<IRBlock[][]> =>
  (await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), language, { firstPages })).pages;

describe("review of 18/12/2026, lines and paragraphs: the specimen pages read as their PDF shows them", () => {
  it("🔴 49-GrandSoissons p27: the four lines of the foot's box stay whole, the page number after them", async () => {
    // FAILS WITH: expected [ 'paragraph: 6,67', …(4) ] to deeply equal [ …(5) ] — « Date de télétransmission : 29/09/2022 27 Date de
    // réception préfecture : 29/09/2022 », one paragraph.
    const pages = await readPages("pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf", 27, "fr");
    expect(textsOf(pages[26]!).slice(-5)).toEqual([
      "paragraph: Accusé de réception en préfecture",
      "paragraph: 002-240200477-20220922-22_02823-DE",
      "paragraph: Date de télétransmission : 29/09/2022",
      "paragraph: Date de réception préfecture : 29/09/2022",
      "paragraph: 27",
    ]);
  }, 120_000);

  it("🔴 31-Guide p1: the first bullet keeps its three lines", async () => {
    // FAILS WITH: expected 'paragraph: si vous avez déjà un compt…' to be … — « … demarches-simplifiees.fr : cliquez sur « J’ai déjà
    // un compte » saisissez votre e-mail… », one line.
    const pages = await readPages("pdf/31-Guide-Demarche-AAP-LibreOffice.pdf", 1, "fr");
    const texts = textsOf(pages[0]!);
    expect(texts.find((text) => text.includes("si vous avez déjà"))).toBe(
      "paragraph: si vous avez déjà un compte sur demarches-simplifiees.fr :\ncliquez sur « J’ai déjà un compte »\nsaisissez votre e-mail et votre mot de passe",
    );
    // The third bullet wraps: « … vous n’avez pas de » then « compte France Connect » is one sentence.
    expect(texts.some((text) => text.includes("pas de compte France Connect"))).toBe(true);
  }, 120_000);

  it("🔴 38-SOP: the foot « Version 4 » and « Page N of 9 » stand side by side on every page that has both", async () => {
    // FAILS WITH: expected [ 'Version 4 Page 2 of 9', …(5) ] to deeply equal [ [ [ 'Version 4' ], …(1) ], …(5) ] — p2, p3, p6, p7.
    const pages = await readPages("pdf/38-SOP-Video-Appraisals-Word365.pdf", 7, "en");
    const feet = [2, 3, 4, 5, 6, 7].map((page) => {
      const last = pages[page - 1]!.at(-1)!;
      return last.kind === "columns" ? last.cells.map((cell) => cell.map(textOf)) : textOf(last);
    });
    expect(feet).toEqual([2, 3, 4, 5, 6, 7].map((page) => [["Version 4"], [`Page ${String(page)} of 9`]]));
  }, 120_000);

  it("05-canada p11: a foot read apart keeps its right margin, the rows above stay one paragraph each", async () => {
    // Failure value, the foot taken out of the margins too: « Principal 363 722 CEBA financial institution fees 3 125 175
    // Total received from CRF 488 897 … », one paragraph.
    const file = "docx-heading-reel/05-canada-account-annual-report-march-31-2024-final_en-Word.pdf";
    const texts = textsOf((await readPages(file, 11, "en"))[10]!);
    expect(texts).toContain("paragraph: CEBA financial institution fees 3 125 175");
    expect(texts.slice(-2)).toEqual(["paragraph: Canada Account Annual Report 2023-2024", "paragraph: 11"]);
  }, 120_000);

  it("🔴 signed_verified p1: a sentence in brackets is not cut inside them", async () => {
    // FAILS WITH: AssertionError: expected false to be true — « … top-level card AND », then « every signature… » apart.
    const pages = await readPages("pdf/pdfjs-tests/signed_verified.pdf", 1, "en");
    expect(textsOf(pages[0]!).some((text) => text.includes("card AND every signature in the document"))).toBe(true);
  }, 120_000);

  describe("55-PA", () => {
    let pages: IRBlock[][];
    beforeAll(async () => {
      pages = await readPages("pdf/55-PA-Annual-Report-2022-Word.pdf", 33, "en");
    }, 120_000);

    it("🔴 p14: « an approximate » / « 4% decrease » is one sentence", () => {
      // FAILS WITH: AssertionError: expected false to be true — two paragraphs.
      expect(textsOf(pages[13]!).some((text) => text.includes("an approximate 4% decrease"))).toBe(true);
    });

    it("🔴 p19: « Most of these requests, » / « 24,038 in total » is one sentence", () => {
      // FAILS WITH: AssertionError: expected false to be true — two paragraphs.
      expect(textsOf(pages[18]!).some((text) => text.includes("Most of these requests, 24,038 in total"))).toBe(true);
    });

    it("🔴 p29 to p33: the running head is a paragraph on every page", () => {
      // FAILS WITH: expected [ …(5) ] to deeply equal [ …(5) ] — « heading: 2021-2022 Annual Report… » on p31 and p32.
      const heads = [29, 30, 31, 32, 33].map((page) => textsOf(pages[page - 1]!)[0]);
      expect(heads).toEqual(heads.map(() => "paragraph: 2021-2022 Annual Report to Parliament on the Privacy Act"));
    });
  });
});
