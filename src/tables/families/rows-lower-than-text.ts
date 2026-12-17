/** FAMILY « ROWS LOWER THAN THEIR TEXT »: a table whose rows are set lower than the size of their text. The glyph box
 *  (the baseline plus the font size) then crosses the rule above, by more than the assignment tolerates, while the ink
 *  of the letters (the baseline plus about three quarters of the size) stays inside its row: the grid was refused and
 *  its text published as loose paragraphs.
 *  Seen (17/12/2026): `55-PA` (Word) p16, the grey table « Exemption Description | Number of Times Applied », rows 12.7
 *  to 13.7 pt for an 11 pt text; each glyph box crosses its top rule by 1.2 to 2.0 pt on 10 rows of 11.
 *  The condition, readings that agree (measured by `../render/ink-rows.ts`):
 *   - THE RULES: every row boundary is drawn by a rule across the grid (`../detect/row-ruling.ts`);
 *   - THE TEXT: `MIN_TEXT_ROWS` rows or more hold text; every glyph that crosses a boundary crosses only the top of its
 *     row, its baseline inside the row, by at most `MAX_OVERFLOW_SHARE` of its size.
 *  Decision: the overlap is judged on the ink, the glyph box cut to `INK_SHARE` of its size.
 *  Decides: the condition of this family. NOT here: the measuring and the assignment (`../render/ink-rows.ts`).
 *  Called by: `../render/ink-rows.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../render/ink-rows.ts` measures on a ruled grid whose glyphs cross a boundary. */
export interface InkRowsFacts {
  readonly rows: number;
  /** Row boundaries, top and bottom included, drawn by a rule across the grid. */
  readonly ruledBoundaries: number;
  readonly rowsWithText: number;
  /** The largest share of its size by which a crossing glyph passes the top of its row; `Infinity` when one crosses
   *  anything else (a column boundary, the bottom of its row) or its baseline lies outside its row. */
  readonly worstOverflowShare: number;
}

/** Starting value to calibrate: the share of the font size the letters' ink is taken to reach above the baseline. On
 *  the specimen, the baseline plus this share stays under every row's top rule (by 0.75 to 1.55 pt), the full size does
 *  not (1.2 to 2.0 pt over). */
export const INK_SHARE = 0.75;

/** Starting value to calibrate. Two populations measured on the 193 fixture PDFs (17/12/2026), every ruled grid
 *  whose glyphs pass the top of a row other than the first, baseline inside:
 *   - to change: 55 p16, 18 glyphs over by 0.109 to 0.174 of their size;
 *   - to keep (16 grids, tables already published or refused for other reasons): per grid, worst overflow 0.086 (06-sshrcs
 *     p78), 0.172 (11-pmogo p24), 0.187 (06-sshrcs p86), 0.205 (19-pmogo p12), 0.223 (06-sshrcs p81), 0.294 (55 p30),
 *     0.301 (06-sshrcs p84), 0.31 (18-rapport p20, p22; 19-pmogo p16), 0.419 (55 p18), 0.428 to 0.43 (18-rapport p16,
 *     p22; 10-lpc p31), 0.484 (11-pmogo p23), 0.5 (19-pmogo p14).
 *  The share does NOT separate them alone: 0.086 to 0.223 overlap the specimen. The rules do: every one of the 16
 *  leaves a row boundary undrawn (2 to 10 drawn of 3 to 26; nearest, 18-rapport p16, p20, p22, one short), so none
 *  passes `ruledBoundaries === rows + 1`. Kept at 0.25, above the specimen (gap 0.174 to 0.25), under the first kept
 *  grid past it (0.294, 55 p30). */
const MAX_OVERFLOW_SHARE = 0.25;

/** Starting value to calibrate: three rows of text, so that a box around one line, or a header and a value, stay as
 *  they are read. */
const MIN_TEXT_ROWS = 3;

export interface InkRowsFamily {
  readonly name: string;
  readonly applies: (facts: InkRowsFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const ROWS_LOWER_THAN_TEXT: InkRowsFamily = {
  name: "rows lower than their text",
  applies: (facts) =>
    facts.ruledBoundaries === facts.rows + 1 &&
    facts.rowsWithText >= MIN_TEXT_ROWS &&
    facts.worstOverflowShare <= MAX_OVERFLOW_SHARE,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 16,
      firstColumn: [
        "Exemption Description",
        "Obtained in Confidence",
        "International Affairs and Defence",
        "Law Enforcement and Investigation",
        "Individuals Sentenced for an Offence",
        "Safety of Individuals",
        "Personal Information",
        "Solicitor-Client Privilege",
        "Medical Records",
        "Library/Museum Material",
        "Total",
      ],
      columns: 2,
      date: "2026-12-17",
      why: "the grey table refused, its eleven rows published as loose paragraphs",
    },
  ],
};
