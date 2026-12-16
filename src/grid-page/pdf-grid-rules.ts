/** THE THIN HORIZONTAL RULES a page draws, as the grid families read them (`./families/index.ts#GridRule`): the
 *  signature lines of a signature block (`./families/signature-block.ts`), the cell borders of a table, a footnote
 *  separator, an underline. Kept from the page's visible marks before they are dropped (`extractor/pdf-document-signals.ts`).
 *  Decides: which mark is a thin horizontal rule, and which pieces are one rule. NOT here: what a rule means (the
 *  families). */
import type { GridRule } from "./families";

/** A mark as the page's visible marks give it (`extractor/pdf-visible-marks.ts#VisibleMark`), read for its box only. */
interface RuleMark {
  readonly kind: string;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** A rule is at most this thick: Word draws a border 0.5 pt thick (`rows/pdf-row-zones.ts` reads its rules alike). */
const MAX_RULE_PT = 1.5;
/** Pieces of one rule, at most this far apart along it and across it: Word cuts a border at each cell edge. */
const RULE_JOINT_PT = 1;

/** A piece of a rule: its height and its span. */
interface Flat {
  y: number;
  left: number;
  right: number;
}

/** The page's thin horizontal rules, by band of height top first, then left to right within a band (its rules may
 *  differ by up to `RULE_JOINT_PT` in height); touching pieces at one height joined.
 *
 *  One pass per height (review of 16/12/2026: each piece was compared with every rule kept so far, so a page of dashes
 *  that never join cost the square of its marks): the pieces, top first, fall into bands, a band holding the pieces
 *  within `RULE_JOINT_PT` of its first; a band's pieces, left first, join while each starts within `RULE_JOINT_PT` of
 *  the rule before. A rule keeps the height of its top piece. */
export function gridRulesOf(marks: readonly RuleMark[]): GridRule[] {
  const flats: Flat[] = marks
    .filter((mark) => mark.kind !== "image" && mark.yMax - mark.yMin <= MAX_RULE_PT && mark.xMax > mark.xMin)
    .map((mark) => ({ y: (mark.yMin + mark.yMax) / 2, left: mark.xMin, right: mark.xMax }))
    .sort((a, b) => b.y - a.y || a.left - b.left);
  const bands: Flat[][] = [];
  for (const flat of flats) {
    const band = bands.at(-1);
    if (band !== undefined && band[0]!.y - flat.y <= RULE_JOINT_PT) band.push(flat);
    else bands.push([flat]);
  }
  return bands.flatMap((band) => {
    const rules: Flat[] = [];
    for (const flat of band.sort((a, b) => a.left - b.left)) {
      const last = rules.at(-1);
      if (last !== undefined && flat.left <= last.right + RULE_JOINT_PT) {
        last.right = Math.max(last.right, flat.right);
        last.y = Math.max(last.y, flat.y);
      } else rules.push({ ...flat });
    }
    return rules;
  });
}
