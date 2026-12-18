/** FAMILY « BLOCK OF SHORT LINES BESIDE ANOTHER »: a block set beside another (a cell of a row of columns, one side of a
 *  side-by-side split) whose lines do not fill it: an address, a contact, a letterhead. Each line is a paragraph of its
 *  own: the general rule reads the block's widest line as its margin, and joined two lines that both reach it
 *  (47-GrandSoissons p23: « à CAISSE DES DEPOTS ET CONSIGNATIONS » and « DIRECTION REGIONALE HAUTS-DE-FRANCE »).
 *  The owner, 17/12/2026: « one line per line » in both blocks.
 *  Two readings must agree. The GEOMETRY: the block stands beside another (the caller's: a cell of a row of bands), it
 *  is no prose (its median line fills less than `columns/pdf-page-columns.ts#PROSE_FILL` of its width, `isProse`;
 *  47 p23's right block 0.52), and it holds at most `MAX_LINES` lines. The TEXT: every line but the first opens on a
 *  capital or a figure (« DIRECTION… », « 60 rue… », « CS 91142 », « 80011 Amiens… »): a wrapped line goes on in small
 *  letters or a bracket (06-sshrcs p8: « (43 international4) », « process: 79 », « group questions) »).
 *  Decides: the condition of this family. NOT here: the paragraphs (`paragraphs/pdf-paragraphs.ts`, `keepsLines`).
 *  Called by: `../pdf-framed-blocks.ts#renderFramedCell`, for each cell of a row of bands (`../pdf-image-anchors.ts#renderRow`). */
import { isProse } from "../../columns";
import type { PdfTextRun } from "../../extractor/pdf-source";

/** Starting value to calibrate (17/12/2026): the most lines a block of short lines holds. Two populations: the
 *  addresses of 47 p23, 4 and 5 lines; the cells of a row of charts, 24 and more (06-sshrcs p79, whose captions and
 *  questions, all opening on capitals, were cut in two). */
const MAX_LINES = 8;

/** Opens on a capital or a figure. */
const opensOnCapital = (text: string): boolean => /^\s*[\p{Lu}\p{Nd}]/u.test(text);

/** Two baselines this close are one line: the value `isProse` groups its lines with (`columns/rules.ts#SAME_ROW_PT`). */
const SAME_LINE_PT = 1;

/** A page where the family was seen: one paragraph per line expected. */
export interface ShortLineSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  /** Lines that must each be a paragraph of their own. */
  readonly lines: readonly string[];
  readonly date: string;
  readonly why: string;
}

/** What is measured on a block set beside another, nothing more: the family is written in these facts only. */
export interface ShortLineFacts {
  /** Its lines (baselines within `SAME_LINE_PT`), turned and blank runs left out. */
  readonly lines: number;
  /** Every line but the first opens on a capital or a figure. */
  readonly laterLinesOnCapital: boolean;
  /** Its median line fills its width as prose does (`columns/pdf-page-columns.ts#isProse`). */
  readonly prose: boolean;
}

export const SHORT_LINE_CELL = {
  name: "block of short lines beside another",
  /** What the family decides when it applies: each line of the block is a paragraph of its own. */
  decision: "one paragraph per line",
  applies: (facts: ShortLineFacts): boolean =>
    facts.lines >= 2 && facts.lines <= MAX_LINES && facts.laterLinesOnCapital && !facts.prose,
  specimens: [
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 23,
      lines: ["à CAISSE DES DEPOTS ET CONSIGNATIONS", "DIRECTION REGIONALE HAUTS-DE-FRANCE", "60 rue de la Vallée"],
      date: "2026-12-17",
      why: "the owner: the right-hand address glued into one paragraph, one line per line",
    },
  ] as readonly ShortLineSpecimen[],
};

/** The facts of a block set beside another. */
export function shortLineFactsOf(block: readonly (readonly PdfTextRun[])[]): ShortLineFacts {
  const runs = block.flat().filter((run) => !run.isRotated && run.text.trim() !== "");
  const openers = new Map<number, PdfTextRun>();
  for (const run of runs) {
    const key = Math.round(run.y / SAME_LINE_PT);
    const opener = openers.get(key);
    if (opener === undefined || run.x < opener.x) openers.set(key, run);
  }
  const lines = [...openers.entries()].sort(([above], [below]) => below - above).map(([, opener]) => opener.text);
  return { lines: lines.length, laterLinesOnCapital: lines.slice(1).every(opensOnCapital), prose: isProse(runs) };
}

/** Whether a block set beside another keeps one paragraph per line: two to `MAX_LINES` lines, no prose, every line but
 *  the first opening on a capital or a figure. */
export const keepsItsLines = (block: readonly (readonly PdfTextRun[])[]): boolean =>
  SHORT_LINE_CELL.applies(shortLineFactsOf(block));
