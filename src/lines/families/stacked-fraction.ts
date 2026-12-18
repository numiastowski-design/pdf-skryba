/** FAMILY « STACKED FRACTION »: a fraction drawn in a line of text, its numerator above a short rule and its denominator
 *  below. Three baselines for one sentence: the two pieces came out as lines of their own, before and after it (the owner,
 *  18/12/2026, « fraction sur la ligne : (c − a)/(b − a) »).
 *  Two readings must agree: the rule is as wide as the wider of two pieces, both centred on it, one just above and one
 *  just below; and a text of the line stands beside it, its baseline between the two pieces, the rule at the height of
 *  its minus sign. An underline has the text of its own line above it and no text beside it at half a line; a table's
 *  rule, a footnote separator, a signature line, an axis are wider than what stands above and below them.
 *  Decides: the condition, and what is sure enough (a radical, a sum or an integral: abstain). NOT here: how the facts are
 *  measured and the line written (`../stacked-fractions.ts`). */

/** Starting values to calibrate, measured on the specimens (18/12/2026), in em of the line's text: the bar is within
 *  0.14 of its wider piece, the pieces' centres within 0.01 of the bar's, the bar 0.28 to 0.29 above the line's baseline,
 *  the line's nearest text 0.17 to 0.25 from the bar. The other population is written in the header, not measured: no
 *  other rule of the 193 fixture PDFs passes. */
const MAX_WIDTH_GAP_EM = 0.25;
const MAX_CENTRE_GAP_EM = 0.2;
const MIN_BAR_HEIGHT_EM = 0.1;
const MAX_BAR_HEIGHT_EM = 0.5;
const MAX_TEXT_GAP_EM = 1;
/** A piece is written no larger than its line's text, a little margin apart (51-Programme p8: 1.03). */
const MAX_PIECE_SIZE_RATIO = 1.2;

/** Signs of a formula one line cannot write: a root, a sum, a product, an integral, the pieces of tall brackets. */
const TALL_SIGNS = /[√∛∜∑∏∐∫-∳⎛-⎳]/u;

/** What is measured of a short rule and the items around it, nothing more; lengths in em of the line's text. */
export interface StackedFractionFacts {
  readonly numerator: string;
  readonly denominator: string;
  /** The bar's width less the wider piece's. */
  readonly widthGap: number;
  /** The farther of the two pieces' centres from the bar's. */
  readonly centreGap: number;
  /** The bar above the baseline of the text beside it. */
  readonly barHeight: number;
  /** The white between the bar and the text beside it. */
  readonly textGap: number;
  /** The larger piece's size over the text's. */
  readonly sizeRatio: number;
}

/** A page where the family was seen. */
export interface StackedFractionSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  /** The fraction as its line must hold it. */
  readonly written: string;
  readonly date: string;
  readonly why: string;
}

const PROGRAMME = "pdf/51-Programme-Terminale-Maths-Word2010.pdf";

export const STACKED_FRACTION = {
  name: "stacked fraction",
  /** What the family decides when it applies. */
  decision: "written in its line, numerator/denominator",
  applies: (facts: StackedFractionFacts): boolean =>
    Math.abs(facts.widthGap) <= MAX_WIDTH_GAP_EM &&
    facts.centreGap <= MAX_CENTRE_GAP_EM &&
    facts.barHeight >= MIN_BAR_HEIGHT_EM &&
    facts.barHeight <= MAX_BAR_HEIGHT_EM &&
    facts.textGap <= MAX_TEXT_GAP_EM &&
    facts.sizeRatio <= MAX_PIECE_SIZE_RATIO &&
    !TALL_SIGNS.test(facts.numerator + facts.denominator),
  specimens: [
    { page: 7, written: "= 1/2 (", why: "« 1 » raised as a call, « 2 2i » a line of its own under the item" },
    { page: 7, written: "= 1/(2i) (", why: "the second fraction of the same line" },
    { page: 8, written: "un argument de (c − a)/(b − a).", why: "« c − a » before the item, « b − a » after it" },
    { page: 8, written: "de 2π/5, construction du pentagone", why: "« 2π » before the item, « 5 » after it" },
  ].map((seen): StackedFractionSpecimen => ({ file: PROGRAMME, date: "2026-12-18", ...seen })),
};
