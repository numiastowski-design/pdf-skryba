/** THE CASES WRITTEN BY HAND for the specimen store (`./measure.ts`): the false cases a sweep refused, whose page a
 *  family's comment names (negative cases), and the defects the owner validated in review with their decision. Their
 *  identity only: the measures are the reader's (`./generate.ts`). A family's own specimens and near misses are not
 *  written here: they are read from the family (`./families.ts`).
 *  Decides: which written cases the store holds. */
import type { SpecimenSource } from "./schema";

/** A measure the case's call must show: equal to a number or a yes/no, or within bounds. */
export type MeasureRange = number | boolean | { readonly min?: number; readonly max?: number };

export interface WrittenCase {
  /** The family's name (`./families.ts#STORED_FAMILIES`). */
  readonly family: string;
  /** Under `fixtures/`. */
  readonly pdf: string;
  /** Counted from 1. */
  readonly page: number;
  /** The family's name when it must apply, `none` when it must not. */
  readonly expected: string;
  readonly source: Exclude<SpecimenSource, "family">;
  readonly date: string;
  /** Where the family's comment names the case. */
  readonly why: string;
  /** Which of the page's calls is the case: the first whose measures fall in these. Absent: the page's first call of
   *  the family with the expected verdict. */
  readonly where?: Readonly<Record<string, MeasureRange>>;
}

/** The refused populations the families' comments name page by page (17/12/2026). Not written: the dgf p1 logo of
 *  « outlined labels » (no curve family is asked about it: an earlier one decides first); the grids of 10-pcoopen p12
 *  and 19-pmogo p14 the « stat cards » sweep names (the reader, run on the document, never asks the family about them:
 *  the sweep measured them apart); the review defects of the 17/12 lot (each one a family took became that family's
 *  specimen). */
export const WRITTEN_CASES: readonly WrittenCase[] = [
  {
    family: "thin empty rows",
    pdf: "pdf/55-PA-Annual-Report-2022-Word.pdf",
    page: 19,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a real empty row, 7.44 pt for a 9 pt text: a blank line fits in it (`src/tables/families/thin-empty-rows.ts`)",
    where: { glyphs: 0, height: { min: 7, max: 8 } },
  },
  {
    family: "thin empty rows",
    pdf: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
    page: 2,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "real empty rows, 1.19 to 1.21 times the text size (`src/tables/families/thin-empty-rows.ts`)",
    where: { glyphs: 0 },
  },
  {
    family: "outlined labels",
    pdf: "pdf/38-SOP-Video-Appraisals-Word365.pdf",
    page: 1,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a watermark's letters, one or two contours each, 59 to 100 pt (`src/figures/families/outlined-labels.ts`)",
    where: { largestContour: { min: 59 } },
  },
  {
    family: "stat cards",
    pdf: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
    page: 105,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "stat cards",
    pdf: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
    page: 107,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "stat cards",
    pdf: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
    page: 116,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "stat cards",
    pdf: "docx-heading-reel/15-2025-12-08-guide-trousse-doutils-de-communication-Word.pdf",
    page: 4,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "stat cards",
    pdf: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
    page: 8,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "stat cards",
    pdf: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
    page: 22,
    expected: "none",
    source: "rejected",
    date: "2026-12-17",
    why: "a grid of panels as regular as the cards, with text between its panels, opening on body-size text (`src/tables/families/stat-cards.ts`)",
  },
  {
    family: "pictogram note",
    pdf: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
    page: 24,
    expected: "none",
    source: "rejected",
    date: "2026-12-16",
    why: "a survey callout: picture 48-67 pt wide, 4 to 6 lines in two paragraphs, overshoot 7.5 to 34 pt (`src/page-plan/families/pictogram-note.ts`)",
  },
  {
    family: "pictogram note",
    pdf: "pdf/40-School-Improvement-Planning-Word365.pdf",
    page: 1,
    expected: "none",
    source: "rejected",
    date: "2026-12-16",
    why: "a 107 x 43 pt banner logo beside a two-line title (`src/page-plan/families/pictogram-note.ts`)",
  },
];
