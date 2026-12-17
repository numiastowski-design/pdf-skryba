/** FAMILY « THIN EMPTY ROWS »: a strip drawn between two rows of a table — a coloured band under a header, a double rule
 *  — that the grid reads as a row of its own, a row no text can fit in. It was published as an invented empty row.
 *  Seen (17/12/2026): `49-GrandSoissons` (PDFium) p11 and p12, strips 2.8 to 4.5 pt tall before « Part de la
 *  collectivité », « Part du délégataire », « Taxes et redevances »; `55-PA` p12, strips of 5.5 and 6 pt in the header
 *  (« Respondent » alone, the years on a second row); `07-gba` p9, « # Anglophone | 22 » then an empty row.
 *  The condition, two readings that agree (measured by `../refine/thin-rows.ts`):
 *   - THE TEXT: no glyph has its centre in the row;
 *   - THE HEIGHT: the row is lower than `MAX_HEIGHT_TO_TEXT` times the grid's text size (the median glyph height of the
 *     grid): not even a blank line of the table's text fits in it.
 *  Decision: the row is merged into a neighbour: of its two boundaries, the one no thin rule draws goes (the strip's
 *  edge), the drawn rule staying the boundary (07-gba p9); its top when both or neither are drawn; never the grid's own
 *  top or bottom.
 *  Decides: the condition of this family. NOT here: the measuring and the merge (`../refine/thin-rows.ts`).
 *  Called by: `../refine/thin-rows.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../refine/thin-rows.ts` measures on one row of a ruled grid. */
export interface ThinRowFacts {
  readonly height: number;
  /** The grid's text size: the median height of the glyphs inside it. */
  readonly textSize: number;
  readonly glyphs: number;
}

/** A row lower than this share of the grid's text size holds no line. Starting value to calibrate, between two
 *  populations measured on the empty rows of every ruled grid of the 193 fixture PDFs (17/12/2026): strips, 0.25 to
 *  0.54 (34 rows: 10-lpc's form frames, 49 p11-12, 55 p12, 07-gba p9-10, 05 and 17-canada p16-17, 06-sshrcs p134);
 *  real empty rows, 0.83 and more (55 p19, 7.44 pt for a 9 pt text; 19-pmogo p2, 1.19 to 1.21). */
const MAX_HEIGHT_TO_TEXT = 0.7;

export interface ThinRowFamily {
  readonly name: string;
  readonly applies: (facts: ThinRowFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const THIN_EMPTY_ROWS: ThinRowFamily = {
  name: "thin empty rows",
  applies: (facts) => facts.glyphs === 0 && facts.textSize > 0 && facts.height < MAX_HEIGHT_TO_TEXT * facts.textSize,
  specimens: [
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 12,
      firstColumn: [
        "Facture type",
        "Part de la collectivité",
        "Part fixe annuelle",
        "Part proportionnelle",
        "Montant HT de la facture de 120 m3 revenant à la collectivité",
        "Part du délégataire (en cas de délégation de service public)",
        "Part fixe annuelle",
        "Part proportionnelle",
        "Montant HT de la facture de 120 m3 revenant au délégataire",
        "Taxes et redevances",
        "Redevance pour prélèvement sur la ressource en eau (Agence de l’Eau)",
        "Redevance de pollution domestique (Agence de l’Eau)",
        "VNF Prélèvement : ......",
        "Autre : ......",
        "TVA",
        "Montant des taxes et redevances pour 120 m3",
        "Total",
        "Prix TTC au m3",
      ],
      columns: 4,
      date: "2026-12-17",
      why: "an invented empty row before « Part de la collectivité », « Part du délégataire », « Taxes et redevances »",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 12,
      firstColumn: ["Respondent", "Correctional Service Canada"],
      columns: 5,
      date: "2026-12-17",
      why: "the header split: « Respondent » alone, the years on a second row",
    },
    {
      file: "docx-heading-reel/07-gba-plus-analysis-report-virtual-assistant-Word.pdf",
      page: 9,
      firstColumn: ["# Anglophone", "# Francophone"],
      columns: 2,
      date: "2026-12-17",
      why: "« # Anglophone | 22 » then an invented empty row",
    },
  ],
};
