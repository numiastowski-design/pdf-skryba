/** FAMILY « TERM, TAB, DEFINITION »: a term, a tab, then its definition, whose next line wraps back to the term's left
 *  edge (a Word glossary set with a tab and no hanging indent, 06-homes p9; a section number and its title, 08-tbs p9).
 *  It is ONE paragraph, term then definition, never two blocks side by side: the wrap proves the two pieces are one
 *  text. Measured condition:
 *  1. A row of two pieces WRAPS when the row under it is one piece starting on the square of the term, at most
 *     `WRAP_PITCH_EM` under it, and the first word of that row would not have fit between the definition's end and the
 *     right edge of the page's text: the line was full, the text went on below.
 *  2. Its SIBLINGS are read whole too: in the run of rows starting on the term's square, a row of two pieces whose
 *     definition starts on the square of a wrapping row's definition (the same tab stop). A one-line definition proves
 *     nothing on its own (« “the Agency” | means Homes England » is a CV's « 2018 | Certification » too); the tab it
 *     shares with a wrapped one does.
 *  Abstains without the text's right edge. Owner's decision (15/12/2026): such a paragraph gets no alignment; read
 *  whole, its lines start on the term's edge and the alignment rule reads it left.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { GridFacts, GridFamily, GridRowFacts } from "./index";

/** Starting value to calibrate: a row wraps onto a row at most this many font sizes under it, baseline to baseline.
 *  THE TWO POPULATIONS (06-homes p9, 15/12/2026): a definition and its wrapped line 15.8 pt apart at 12 pt (1.32 em);
 *  two definitions, a paragraph apart, 31.6 pt (2.63 em). */
const WRAP_PITCH_EM = 2;

const squareOf = (x: number, square: number): number => Math.floor(x / square);

/** Whether `row` is a term and its definition that wraps onto `next` (condition 1). */
const wraps = (row: GridRowFacts, next: GridRowFacts | undefined, square: number, textRight: number): boolean =>
  row.pieces.length === 2 &&
  next?.pieces.length === 1 &&
  squareOf(next.pieces[0]!.left, square) === squareOf(row.pieces[0]!.left, square) &&
  row.y - next.y <= WRAP_PITCH_EM * row.size &&
  textRight - row.pieces[1]!.right < next.firstWordWidth;

/** The rows of the family: the wrapping ones and, in their run, their siblings on the same tab (condition 2). */
const definitionRows = ({ rows, square, textRight }: GridFacts): ReadonlySet<number> => {
  const whole = new Set<number>();
  if (textRight === undefined) return whole;
  const startOf = (index: number): number => squareOf(rows[index]!.pieces[0]!.left, square);
  let runStart = 0;
  for (let index = 1; index <= rows.length; index += 1) {
    if (index < rows.length && startOf(index) === startOf(runStart)) continue;
    const run = Array.from({ length: index - runStart }, (_, offset) => runStart + offset);
    const tabs = new Set(
      run
        .filter((row) => wraps(rows[row]!, rows[row + 1], square, textRight))
        .map((row) => squareOf(rows[row]!.pieces[1]!.left, square)),
    );
    for (const row of run) {
      const { pieces } = rows[row]!;
      if (pieces.length === 2 && tabs.has(squareOf(pieces[1]!.left, square))) whole.add(row);
    }
    runStart = index;
  }
  return whole;
};

export const TERM_TAB_DEFINITION: GridFamily = {
  name: "term, tab, definition",
  wholeRows: definitionRows,
  specimens: [
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 9,
      paragraphs: [
        "“the Application” means the application of which these terms form part",
        "“the Agency” means Homes England",
        "“the User Organisation” means the registered provider, local authority or other providers using the Services pursuant to the Application",
        "“the Services” means the services and facilities from time to time announced by the Agency as available through its Investment Management System online facilities",
        "“the Users” means in relation to a User Organisation the individuals granted access to the Services by the Administrator.",
      ],
      date: "2026-12-15",
      why: "six definitions of a contract, published as side-by-side blocks once the invisible strokes left the grid",
    },
    {
      file: "docx-heading-reel/08-tbs-open-government-implementation-plan-2015-2016-Word.pdf",
      page: 9,
      paragraphs: ["6.1 Roles and Responsibilities: Deputy Head and Information Management Senior Official"],
      date: "2026-12-15",
      why: "a section number, a tab, its title wrapping back under the number: the title was centred beside « 6.1 », its last word « Official » a paragraph of its own",
    },
  ],
};
