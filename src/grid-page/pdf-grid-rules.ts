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

/** The page's thin horizontal rules, top first, then left to right; touching pieces at one height joined. */
export function gridRulesOf(marks: readonly RuleMark[]): GridRule[] {
  const flats = marks
    .filter((mark) => mark.kind !== "image" && mark.yMax - mark.yMin <= MAX_RULE_PT && mark.xMax > mark.xMin)
    .map((mark) => ({ y: (mark.yMin + mark.yMax) / 2, left: mark.xMin, right: mark.xMax }))
    .sort((a, b) => b.y - a.y || a.left - b.left);
  const rules: { y: number; left: number; right: number }[] = [];
  for (const flat of flats) {
    const joined = rules.find(
      (rule) =>
        Math.abs(rule.y - flat.y) <= RULE_JOINT_PT &&
        flat.left <= rule.right + RULE_JOINT_PT &&
        flat.right >= rule.left - RULE_JOINT_PT,
    );
    if (joined === undefined) rules.push({ ...flat });
    else {
      joined.left = Math.min(joined.left, flat.left);
      joined.right = Math.max(joined.right, flat.right);
    }
  }
  return rules;
}
