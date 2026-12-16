/** FAMILY « SIGNATURE BLOCK »: two short lines drawn side by side, a signature line in each column, between a row of
 *  two pieces above them (« Original Signed By | Signature dated January 29th, 2016 ») and a row of two pieces under them
 *  (« Marc Brouillard | Date »), then the signer's title lines under the left one. Read on the grid, each row was a
 *  layout of two columns and the title lines paragraphs of the page, the three blocks of 08-tbs page 5 one run with no
 *  separation. The owner, 16/12/2026, after an A/B/C trial on a real page: ONE TABLE OF TWO COLUMNS PER BLOCK, faithful
 *  to the PDF; the drawn lines are not drawn again, they are the measured evidence of the block.
 *  Measured condition, two readings that must agree:
 *  1. THE DRAWING: exactly two thin rules at one height (`SAME_HEIGHT_PT`), each at least `MIN_RULE_SQUARES` long, an
 *     empty square or more between them (`../pdf-grid-rules.ts` joins the pieces of one rule first, so the cell borders
 *     of a table, which touch, are one rule and no pair).
 *  2. THE TEXT: the row right above the rules stands `ABOVE_EM` over them and the row right under them `BELOW_EM` under
 *     them; each has exactly two pieces, the first starting on the left rule's left edge, the second on the right
 *     rule's (`EDGE_PT`).
 *  The block runs on, row by row, while a row of one or two pieces starts on a rule's left edge at most `PITCH_EM` under
 *  the row above it, with no rule between them: the title lines. It ends at the white before the next block.
 *  Table: row 1 the row above the rules, row 2 the rest; a piece starting on the right rule's edge or right of it is in
 *  the second column.
 *  Written limit (16/12/2026): a page with a picture, a frame or a column cut never reaches the grid
 *  (`extractor/pdf-page-stages.ts#gridPage`), so its signature blocks are read as before.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { GridFacts, GridRowFacts, GridRule, GridTableBlock, GridTableFamily } from "./index";

/** Starting values to calibrate. THE TWO POPULATIONS (16/12/2026, the pairs of rules of the 194 fixture PDFs, two at one
 *  height an empty square apart, 127 pairs): the signature lines of 08-tbs p5 against every other pair.
 *  Two pieces of one rule, or two rules, this close in height are at one height: Word draws its borders at one y. */
const SAME_HEIGHT_PT = 1;
/** A signature line is 13.5 squares long (191 pt); tick marks, check boxes and crop marks pair up at 0.4 to 1.3
 *  squares (6 to 18 pt, 49-GrandSoissons p4, 06-sshrcs p38, a crop-marked page). */
const MIN_RULE_SQUARES = 3;
/** The row above stands 1.56 to 1.57 font sizes over the rules (three blocks); an underlined line, its underline
 *  0.13 to 0.16 font sizes under its baseline (the links of 08-tbs p7, 04-nserc p25, 18-rapport p6). */
const ABOVE_EM = { min: 1, max: 2 };
/** The row under stands 2.64 to 2.66 font sizes under the rules (three blocks). */
const BELOW_EM = { min: 1, max: 3 };
/** The pieces of the two rows start 0 to 0.2 pt off their rule's left edge (three blocks, both columns). */
const EDGE_PT = 2;
/** The title lines step 16.8 to 16.9 pt at 12 pt (1.4 font sizes); the next block stands 84 pt (7 font sizes) under. */
const PITCH_EM = 1.5;

/** The pairs of rules at one height, left rule first, that pass the drawing's reading (condition 1). */
function rulePairs(rules: readonly GridRule[], square: number): [GridRule, GridRule][] {
  const heights: GridRule[][] = [];
  for (const rule of [...rules].sort((a, b) => b.y - a.y || a.left - b.left)) {
    const last = heights.at(-1);
    if (last !== undefined && Math.abs(last[0]!.y - rule.y) <= SAME_HEIGHT_PT) last.push(rule);
    else heights.push([rule]);
  }
  return heights.flatMap((height): [GridRule, GridRule][] => {
    if (height.length !== 2) return [];
    const [left, right] = height as [GridRule, GridRule];
    const isLong = (rule: GridRule): boolean => rule.right - rule.left >= MIN_RULE_SQUARES * square;
    return isLong(left) && isLong(right) && right.left - left.right >= square ? [[left, right]] : [];
  });
}

/** Whether a row has two pieces, each starting on its rule's left edge (condition 2). */
const standsOn = (row: GridRowFacts | undefined, pair: readonly GridRule[]): boolean =>
  row?.pieces.length === 2 && row.pieces.every((piece, index) => Math.abs(piece.left - pair[index]!.left) <= EDGE_PT);

const isWithin = (value: number, range: { min: number; max: number }): boolean =>
  value >= range.min && value <= range.max;

/** The last row of a block opened at `named`: the rows under it of one or two pieces that each start on a rule's left
 *  edge, stepping at most `PITCH_EM`, with no rule between two of them. */
function lastRowOf(facts: GridFacts, named: number, pair: readonly GridRule[]): number {
  const { rows, rules } = facts;
  let last = named;
  for (let index = named + 1; index < rows.length; index += 1) {
    const [above, row] = [rows[last]!, rows[index]!];
    const isOnEdges =
      row.pieces.length <= 2 &&
      row.pieces.every((piece) => pair.some((rule) => Math.abs(piece.left - rule.left) <= EDGE_PT));
    const isRuledApart = rules.some((rule) => rule.y < above.y && rule.y > row.y);
    if (!isOnEdges || isRuledApart || above.y - row.y > PITCH_EM * above.size) break;
    last = index;
  }
  return last;
}

/** The signature blocks of a page, top first. */
function signatureBlocks(facts: GridFacts): GridTableBlock[] {
  const { rows, square } = facts;
  return rulePairs(facts.rules, square).flatMap(([left, right]): GridTableBlock[] => {
    const named = rows.findIndex((row) => row.y < left.y);
    const [signed, under] = [rows[named - 1], rows[named]];
    if (named < 1 || signed === undefined || under === undefined) return [];
    const isPlaced =
      isWithin((signed.y - left.y) / signed.size, ABOVE_EM) && isWithin((left.y - under.y) / under.size, BELOW_EM);
    if (!isPlaced || !standsOn(signed, [left, right]) || !standsOn(under, [left, right])) return [];
    return [
      {
        first: named - 1,
        last: lastRowOf(facts, named, [left, right]),
        rowStarts: [named],
        columnStarts: [right.left],
      },
    ];
  });
}

export const SIGNATURE_BLOCK: GridTableFamily = {
  name: "signature block",
  tables: signatureBlocks,
  specimens: [
    {
      file: "docx-heading-reel/08-tbs-open-government-implementation-plan-2015-2016-Word.pdf",
      page: 5,
      tables: [
        [
          [["Original Signed By"], ["Signature dated January 29th, 2016"]],
          [
            [
              "Marc Brouillard",
              "Acting Executive Director and Chief Information Officer, and Information Management Senior Official",
              "Information Management and Technology Directorate, Corporate Services Sector",
              "Treasury Board of Canada Secretariat",
            ],
            ["Date"],
          ],
        ],
        [
          [["Original Signed By"], ["Signature dated January 29th, 2016"]],
          [
            [
              "Renée LaFontaine",
              "Assistant Secretary",
              "Corporate Services Sector",
              "Treasury Board of Canada Secretariat",
            ],
            ["Date"],
          ],
        ],
        [
          [["Original Signed By Iain Stewart on behalf of"], ["Signature dated February 11th, 2016"]],
          [["Yaprak Baltacıoğlu", "Secretary of the Treasury Board", "Treasury Board of Canada Secretariat"], ["Date"]],
        ],
      ],
      date: "2026-12-16",
      why: "three signature blocks of an approvals page read as six layouts and loose paragraphs, no separation; the owner chose one two-column table per block after a trial on a real page",
    },
  ],
};
