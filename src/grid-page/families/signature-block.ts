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
 *     Or TYPED (16/12/2026, 10-pcoopen p4): a row of two runs of underscores, each alone on its part of the line, read
 *     as the same two lines (`MIN_UNDERSCORES`); that row is drawing, not text: it is not published.
 *  2. THE TEXT: the row right under the lines stands `BELOW_EM` under them, with two pieces; the row right above them,
 *     when one stands within `ABOVE_EM.max` over them, is the block's too, `ABOVE_EM` over them, with one or two pieces
 *     (none within reach, 19-pmogo p5, 16/12/2026: the block opens at its lines); in each the first piece starts on the left line's
 *     left edge, the second within the right line's reach (`EDGE_PT`).
 *  The block runs on, row by row, while a row of one or two pieces starts on a rule's left edge at most `PITCH_EM` under
 *  the row above it, with no rule between them: the title lines. It ends at the white before the next block.
 *  Table: row 1 the row above the rules, row 2 the rest (one row when nothing stands above); a piece starting on the
 *  right rule's edge or right of it is in the second column.
 *  Written limit (16/12/2026): a page with a picture, a frame, or a column cut other than the blocks' own
 *  (`../pdf-grid-page.ts#cutsLeaveGrid`) never reaches the grid (`extractor/pdf-page-stages.ts#gridPage`), so its
 *  signature blocks are read as before.
 *  Written limit (17/12/2026): two signers' labels side by side with no line of their own (« Supervisor Signature |
 *  Coordinator Signature » under a rule across the form, sample_2653, sample_2666, sample_5233 p1; « Riley Brooks |
 *  Department Lead » under the page's closing rule, sample_6166 p1) are no block of this family (condition 1 wants two
 *  lines), and their pages hold a table, so they never reach the grid: each pair is read as one line, its two labels
 *  joined by a space. No word lost. A family for them needs its own measured condition (two pieces far apart, small
 *  type, under a rule across the text); not written here.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { GridFacts, GridRowFacts, GridRule, GridTableBlock, GridTableFamily } from "./index";

/** Starting values to calibrate. THE TWO POPULATIONS (16/12/2026, the pairs of rules of the 194 fixture PDFs, two at one
 *  height an empty square apart, 127 pairs; the runs of underscores of the same PDFs, 30 runs): the signature lines of
 *  08-tbs p5 (drawn) and 10-pcoopen p4 (typed) against every other pair.
 *  Two pieces of one rule, or two rules, this close in height are at one height: Word draws its borders at one y. */
const SAME_HEIGHT_PT = 1;
/** A signature line is 13.5 squares long drawn (191 pt), 8.8 and 17.9 typed (124 and 254 pt); tick marks, check boxes
 *  and crop marks pair up at 0.4 to 1.3 squares (6 to 18 pt, 49-GrandSoissons p4, 06-sshrcs p38, a crop-marked page). */
const MIN_RULE_SQUARES = 3;
/** A typed signature line holds 25 and 51 underscores (10-pcoopen p4, 19-pmogo p5); the empty cells of a table are
 *  4 underscores each (49-GrandSoissons p16, p27). */
const MIN_UNDERSCORES = 10;
/** The row above stands 1.56 to 1.57 font sizes over drawn lines (three blocks), 2.44 over typed ones (three blocks,
 *  baseline to baseline); an underlined line, its underline 0.13 to 0.16 font sizes under its baseline (the links of
 *  08-tbs p7, 04-nserc p25, 18-rapport p6). */
const ABOVE_EM = { min: 1, max: 2.5 };
/** The row under stands 2.64 to 2.66 font sizes under drawn lines, 1.22 to 1.23 under typed ones (three blocks each). */
const BELOW_EM = { min: 1, max: 3 };
/** The first piece of the rows starts 0 to 0.2 pt off the left line's left edge (six blocks). The second piece starts
 *  on the right line's edge under drawn lines (0.2 pt), 31.8 to 36 pt into it under typed ones (« Date » under 124 pt of
 *  underscores): it must start within the right line's reach. */
const EDGE_PT = 2;
/** The title lines step 16.8 to 16.9 pt at 12 pt (1.4 font sizes), 12.1 to 12.2 pt at 10 pt (1.22); the next block
 *  stands 84 pt (7 font sizes) and 24.5 pt (2.45) under. */
const PITCH_EM = 1.5;

/** Two signature lines at one height, left first, and the row that writes them when they are typed. */
interface LinePair {
  readonly left: GridRule;
  readonly right: GridRule;
  readonly row?: number;
}

/** Whether two lines at one height are a pair: each long enough, an empty square or more between them. */
const isPair = (left: GridRule, right: GridRule, square: number): boolean => {
  const isLong = (rule: GridRule): boolean => rule.right - rule.left >= MIN_RULE_SQUARES * square;
  return isLong(left) && isLong(right) && right.left - left.right >= square;
};

/** The pairs of drawn rules at one height that pass the drawing's reading (condition 1). */
function drawnPairs(rules: readonly GridRule[], square: number): LinePair[] {
  const heights: GridRule[][] = [];
  for (const rule of [...rules].sort((a, b) => b.y - a.y || a.left - b.left)) {
    const last = heights.at(-1);
    if (last !== undefined && Math.abs(last[0]!.y - rule.y) <= SAME_HEIGHT_PT) last.push(rule);
    else heights.push([rule]);
  }
  return heights.flatMap((height): LinePair[] => {
    if (height.length !== 2) return [];
    const [left, right] = height as [GridRule, GridRule];
    return isPair(left, right, square) ? [{ left, right }] : [];
  });
}

/** The rows that type a pair of lines: two pieces, each a run of `MIN_UNDERSCORES` underscores or more, alone on its
 *  part of the line (the second reading of condition 1). */
function typedPairs(rows: readonly GridRowFacts[], square: number): LinePair[] {
  return rows.flatMap((row, index): LinePair[] => {
    if (row.pieces.length !== 2 || row.pieces.some((piece) => piece.underscores < MIN_UNDERSCORES)) return [];
    const [left, right] = row.pieces.map((piece) => ({ y: row.y, left: piece.left, right: piece.right })) as [
      GridRule,
      GridRule,
    ];
    return isPair(left, right, square) ? [{ left, right, row: index }] : [];
  });
}

/** Whether a row stands on a pair (condition 2): as many pieces as asked, the first on the left line's left edge, a
 *  second within the right line's reach. */
const standsOn = (row: GridRowFacts | undefined, { left, right }: LinePair, counts: readonly number[]): boolean =>
  row !== undefined &&
  counts.includes(row.pieces.length) &&
  Math.abs(row.pieces[0]!.left - left.left) <= EDGE_PT &&
  row.pieces.slice(1).every((piece) => piece.left >= right.left - EDGE_PT && piece.left <= right.right);

const isWithin = (value: number, range: { min: number; max: number }): boolean =>
  value >= range.min && value <= range.max;

/** The last row of a block opened at `named`: the rows under it of one or two pieces that each start on a line's left
 *  edge, stepping at most `PITCH_EM`, with no line between two of them. */
function lastRowOf(rows: readonly GridRowFacts[], named: number, pair: LinePair, heights: readonly number[]): number {
  let last = named;
  for (let index = named + 1; index < rows.length; index += 1) {
    const [above, row] = [rows[last]!, rows[index]!];
    const isOnEdges =
      row.pieces.length <= 2 &&
      row.pieces.every((piece) => [pair.left, pair.right].some((rule) => Math.abs(piece.left - rule.left) <= EDGE_PT));
    const isRuledApart = (heights[firstAbove(heights, row.y)] ?? Infinity) < above.y;
    if (!isOnEdges || isRuledApart || above.y - row.y > PITCH_EM * above.size) break;
    last = index;
  }
  return last;
}

/** The index of the first of `heights` (low first) above `y`, or `heights.length`. */
function firstAbove(heights: readonly number[], y: number): number {
  let [low, high] = [0, heights.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (heights[middle]! > y) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The signature blocks of a page, top first. */
function signatureBlocks(facts: GridFacts): GridTableBlock[] {
  const { rows, square } = facts;
  const pairs = [...drawnPairs(facts.rules, square), ...typedPairs(rows, square)];
  // The lines' heights, low first, read by halving (review of 16/12/2026: every row step scanned every line).
  const heights = pairs.flatMap((pair) => [pair.left.y, pair.right.y]).sort((a, b) => a - b);
  return pairs.flatMap((pair): GridTableBlock[] => {
    const { y } = pair.left;
    // The rows are top first: those over the lines come first.
    const above = rows.filter((row) => row.y > y + SAME_HEIGHT_PT).length - 1;
    const named = rows.findIndex((row) => row.y < y - SAME_HEIGHT_PT);
    const [signed, under] = [rows[above], rows[named]];
    // Between the two rows, nothing but the row that types the lines, if they are typed.
    const isNext = named - above === (pair.row === undefined ? 1 : 2);
    if (named < 0 || under === undefined || !isNext) return [];
    if (!isWithin((y - under.y) / under.size, BELOW_EM) || !standsOn(under, pair, [2])) return [];
    // A row within reach above the lines is the block's first, and must stand on them; none in reach (19-pmogo p5,
    // the row above 7.3 to 8.6 font sizes away): the block opens at its lines, one table row.
    const height = signed === undefined ? Number.POSITIVE_INFINITY : (signed.y - y) / signed.size;
    const hasSigned = height <= ABOVE_EM.max;
    if (hasSigned && (height < ABOVE_EM.min || !standsOn(signed, pair, [1, 2]))) return [];
    const opening = pair.row ?? named;
    return [
      {
        first: hasSigned ? above : opening,
        last: lastRowOf(rows, named, pair, heights),
        rowStarts: hasSigned ? [above + 1] : [],
        columnStarts: [pair.right.left],
        ruleRows: pair.row === undefined ? [] : [pair.row],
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
    {
      file: "docx-heading-reel/10-pcoopengovernmentimplementationplan2015-19-Word.pdf",
      page: 4,
      tables: [
        [
          [["Original signed by"], []],
          [
            [
              "Jennaeya McTavish",
              "Executive Director",
              "Information Management, Services and Technology Directorate",
              "Corporate Services Branch",
              "Privy Council Office",
            ],
            ["Date"],
          ],
        ],
        [
          [["Original signed by"], []],
          [
            ["Michelle Doucet", "Assistant Deputy Minister", "Corporate Services Branch", "Privy Council Office"],
            ["Date"],
          ],
        ],
        [
          [["Original signed by"], []],
          [
            [
              "Michael Wernick",
              "Deputy Clerk of the Privy Council and Associate Secretary to the Cabinet",
              "Privy Council Office",
            ],
            ["Date"],
          ],
        ],
      ],
      date: "2026-12-16",
      why: "the signature lines are typed underscores, not drawn rules: the blocks read in a mixed order, the last two merged; the owner asked for the same two-column tables",
    },
    {
      file: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
      page: 5,
      tables: [
        [
          [
            [
              "Eric Mc Mullen",
              "Cadre supérieur responsable de la gestion de l’information",
              "Directeur, Services corporatifs",
              "Commission des libérations conditionnelles du Canada",
            ],
            ["Date"],
          ],
        ],
        [
          [
            ["Talal Dakalbab", "Directeur général exécutif", "Commission des libérations conditionnelles du Canada"],
            ["Date"],
          ],
        ],
        [[["Harvey Cenaiko", "Président", "Commission des libérations conditionnelles du Canada"], ["Date"]]],
      ],
      date: "2026-12-16",
      why: "typed signature lines with nothing written above them: the blocks needed a row above their lines and were read as text",
    },
  ],
};
