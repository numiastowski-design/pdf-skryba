/** A sentence cut where a line opens on a no-break group (`./no-break-group.ts`, `pdf-line-breaks.ts#nextUnitWidth`),
 *  replayed on its real page: the two halves must come out as ONE paragraph. Specimens of the review of 16/12/2026,
 *  each judged on the PDF page itself. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/docx-heading-reel");

const texts = (blocks: readonly IRBlock[]): string[] => {
  const found: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      found.push(
        block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim(),
      );
  });
  return found;
};

/** One specimen: the end of the line above and the start of the line below, which must sit in one paragraph. */
interface Specimen {
  file: string;
  page: number;
  above: string;
  below: string;
}

const SPECIMENS: readonly Specimen[] = [
  // A number and its word: « 45 » (13.4 pt) fitted the 62.7 pt left, « 45 services » (60.8 pt) did not.
  { file: "14-policing_ara_technical_report_2026_fr-Word.pdf", page: 35, above: "reçus des", below: "45 services" },
  {
    file: "14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 39,
    above: "à l’exception de",
    below: "31 colonnes",
  },
  // An abbreviation and its word: « (p. ex., ».
  { file: "14-policing_ara_technical_report_2026_fr-Word.pdf", page: 39, above: "force physique", below: "(p. ex.," },
  // An opening guillemet and its word.
  {
    file: "14-policing_ara_technical_report_2026_fr-Word.pdf",
    page: 24,
    above: "définir le terme",
    below: "« impliqué »",
  },
  // Thousands.
  { file: "11-pmogo-cra-2015-Word.pdf", page: 7, above: "plus de", below: "40 000 employés" },
  // A date: « 6 décembre 2024, », « March 31st, 2020 ».
  {
    file: "16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf",
    page: 4,
    above: "Du 7 octobre 2024 au",
    below: "6 décembre 2024,",
  },
  {
    file: "10-pcoopengovernmentimplementationplan2015-19-Word.pdf",
    page: 5,
    above: "by the",
    below: "March 31st, 2020",
  },
];

/** One reading per document: four specimens share the 120-page 14-policing. */
const readings = new Map<string, ReturnType<typeof extractPdf>>();
const read = (file: string): ReturnType<typeof extractPdf> => {
  const known = readings.get(file);
  if (known !== undefined) return known;
  const reading = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
  readings.set(file, reading);
  return reading;
};

describe("no-break group: a sentence that goes on onto a line opening on a number, a guillemet or a date stays whole", () => {
  for (const specimen of SPECIMENS) {
    it(`${specimen.file} p${specimen.page}: « …${specimen.above} ${specimen.below}… » is one paragraph`, async () => {
      const { pages } = await read(specimen.file);
      const page = texts(pages[specimen.page - 1] ?? []);
      // FAILS WITH (16/12/2026, all seven): AssertionError: expected false to be true — on p35, « …Ceux-ci ont été reçus
      // des » ended one paragraph and « 45 services de police visés. » was the next.
      expect(page.some((text) => text.includes(`${specimen.above} ${specimen.below}`))).toBe(true);
      // The first specimen of a document reads it whole: 120 pages for 14-policing, 36 s alone on a loaded machine.
    }, 120_000);
  }
});
