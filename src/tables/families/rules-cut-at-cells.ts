/** FAMILY « RULES CUT AT THE CELLS »: a table drawn with horizontal rules only, each rule painted cell by cell, every row
 *  one line of text. A browser prints a table styled with a bottom border per cell so (Chromium, `dgf-587c284cc386` p2,
 *  17/12/2026: « Technique | Exemple fictif pour « exemple.com » | Sosies », six rows, each rule three thin fills
 *  0.75 pt tall meeting at x = 288 and 504.75). No vertical is drawn, so the vote finds no column
 *  (`../detect/vector-grid.ts`), and the rows came out as six paragraphs, their cells run together. The owner,
 *  17/12/2026: « every row one line, published as a table ».
 *  The condition, two readings that agree (measured by `../detect/ruled-rows.ts`):
 *   - THE INK: `MIN_RULES` rules or more, stacked, each cut at the same joints (`SAME_POSITION_PT`), one joint or more;
 *   - THE TEXT: every row between two rules holds exactly one line, the line above the first rule (the header, within
 *     one row's height) at most one; no word crosses a joint or stands beside the rules; every column holds text.
 *  Decision: the table, its columns at the joints, its rows at the rules, the line above the first rule its header row.
 *  Decides: the condition of this family. NOT here: the measuring and the grid (`../detect/ruled-rows.ts`), the render.
 *  Called by: `../detect/ruled-rows.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../detect/ruled-rows.ts` measures on a stack of rules cut at the same joints. */
export interface RuledRowsFacts {
  /** Rules in the stack, each cut at the same joints. */
  readonly rules: number;
  readonly columns: number;
  /** Text lines between each pair of rules, top down. */
  readonly linesPerRow: readonly number[];
  /** Text lines above the first rule, within one row's height. */
  readonly headerLines: number;
  /** Words that cross a joint, or lie wholly left or right of the rules, in the stack's height. */
  readonly strayWords: number;
  /** Columns holding a word. */
  readonly contentColumns: number;
}

/** Starting value to calibrate. Measured on the 193 fixture PDFs (17/12/2026): the specimen draws seven rules; every
 *  other stack cut at the same joints (Word tables, 2 to 47 rules) lies inside a grid whose verticals the vote already
 *  reads, and is left to it (`../detect/ruled-rows.ts#withRuledRows`); two rules alone also draw a box's top and foot
 *  (282-dsfa, 18-rapport, 06-sshrcs). */
const MIN_RULES = 3;

export interface RuledRowsFamily {
  readonly name: string;
  readonly applies: (facts: RuledRowsFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const RULES_CUT_AT_CELLS: RuledRowsFamily = {
  name: "rules cut at the cells",
  applies: (facts) =>
    facts.rules >= MIN_RULES &&
    facts.columns >= 2 &&
    facts.linesPerRow.every((lines) => lines === 1) &&
    facts.headerLines <= 1 &&
    facts.strayWords === 0 &&
    facts.contentColumns === facts.columns,
  specimens: [
    {
      file: "pdf/sauvages-revus/dgf-587c284cc386.pdf",
      page: 2,
      firstColumn: [
        "Technique",
        "Une lettre changée, oubliée, doublée ou inversée",
        "Un mot ajouté",
        "Une autre extension",
        "Une lettre jumelle (chiffre, cyrillique, accent)",
        "Un tiret déplacé ou ajouté",
        "Combinaisons",
      ],
      columns: 3,
      date: "2026-12-17",
      why: "the owner: « every row one line, published as a table » (six paragraphs before)",
    },
  ],
};
