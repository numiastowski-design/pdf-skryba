/** FAMILY « CELL SHADED BY A STROKE »: a producer that shades a table cell with ONE stroke as wide as the cell, instead of
 *  a fill. The stroke reaches the detector as its centre line (`../detect/page-walk.ts#pathThickness`), in the middle of
 *  the cell: once two such centre lines stood at one abscissa they united into a vertical across the table and became a
 *  false column boundary.
 *  Seen (17/12/2026): `47-GrandSoissons` (PDFium) p10, « Offre CDC », the shading of the title row and of « Phase
 *  d'amortissement » painted by strokes 135.7 and 84.7 pt wide whose centre lines made two false columns at x = 124.8
 *  and 490.3; pp. 29-40, the header and Total cells of the amortisation tables painted by vertical strokes 70.5 to
 *  212.2 pt wide, which cut the header words and had the table refused.
 *  The condition, two readings that agree (measured by `../detect/stroke-areas.ts`):
 *   - THE WIDTH: the stroke is as wide as a cell (`MIN_WIDTH_PT`);
 *   - THE RULES: both its long sides (centre ± width / 2) run along a thin rule of the page (`sideOnRulePt`), over
 *     `MIN_SIDE_RULED` of their length: the area it paints is a cell of the grid.
 *  Decision: the stroke is read as the rectangle it paints (ISO 32000-1 §8.5.3), its four edges, like a fill.
 *  TRIED AND SET ASIDE (17/12/2026): the width alone, at 20 pt (the general rule of `fix/simple-tables`); and the
 *  grid's own line between a rule and a fill (`../detect/vector-grid.ts#MAX_SEPARATOR_THICKNESS`, 2 pt) as the width:
 *  the 2.25 pt legend samples of 28 chart pages became closed boxes, and a picture beside a paragraph lost its column
 *  (06-sshrcs p38, p49).
 *  Decides: the condition of this family. NOT here: the measuring and the edges (`../detect/stroke-areas.ts`).
 *  Called by: `../detect/stroke-areas.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../detect/stroke-areas.ts` measures on one wide axis-aligned stroke. */
export interface ShadingStrokeFacts {
  /** The stroke's width, pt. */
  readonly width: number;
  /** For each long side of the area it paints, the share of its length a thin rule of the page runs along. */
  readonly sidesRuled: readonly [number, number];
}

/** A stroke this wide or wider may paint a cell. Starting value to calibrate, between two populations measured on the
 *  193 fixture PDFs (17/12/2026, axis-aligned strokes wider than 2 pt): lines drawn thick, 2.25 pt (chart legend
 *  samples, 67 on 28 pages) and 4 pt (55-PA, 35); cell shading, 70.5 to 475.75 pt (47-GrandSoissons, 171 on 14
 *  pages). */
const MIN_WIDTH_PT = 20;

/** A side of the painted area lies on a rule within this distance, pt. Starting value to calibrate. */
const SIDE_ON_RULE_PT = 0.15;

/** A side runs along rules over at least this share of its length. Starting value to calibrate. */
const MIN_SIDE_RULED = 0.5;

export interface StrokeFamily {
  readonly name: string;
  readonly sideOnRulePt: number;
  readonly applies: (facts: ShadingStrokeFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const CELL_SHADING_STROKE: StrokeFamily = {
  name: "cell shaded by a stroke",
  sideOnRulePt: SIDE_ON_RULE_PT,
  applies: (facts) => facts.width >= MIN_WIDTH_PT && facts.sidesRuled.every((share) => share >= MIN_SIDE_RULED),
  specimens: [
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 10,
      firstColumn: [
        "Offre CDC",
        "Caractéristiques de la Ligne du Prêt",
        "Enveloppe",
        "Identifiant de la Ligne du Prêt",
        "Montant de la Ligne du Prêt",
        "Commission d'instruction",
        "Durée de la période",
        "Taux de période",
        "TEG de la Ligne du Prêt",
        "Phase d'amortissement",
        "Durée",
        "Index1",
        "Marge fixe sur index",
        "Taux d'intérêt2",
        "Périodicité",
        "Profil d'amortissement",
        "Condition de remboursement anticipé volontaire",
        "Modalité de révision",
        "Taux de progressivité de l'échéance",
        "Taux plancher de progressivité des échéances",
        "Mode de calcul des intérêts",
        "Base de calcul des intérêts",
      ],
      columns: 4,
      date: "2026-12-17",
      why: "the shading of « Offre CDC » and « Phase d'amortissement » made two false columns at x = 124.8 and 490.3",
    },
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 32,
      firstColumn: ["N° d'échéance", "40", "Total"],
      columns: 9,
      date: "2026-12-17",
      why: "the header and Total shading cut the header words, and the table was refused",
    },
  ],
};
