/** Where one paragraph ends and the next begins INSIDE a table cell — the ordinary rules applied only where they still
 *  hold, and a line break rather than a paragraph blank everywhere else.
 *  NOT here: the lines themselves and the wraps inside them (`./cell-text.ts`), the page flow's own predicates
 *  (`paragraphs/pdf-line-breaks.ts`, copied here on 10/12/2026), nor the paragraphs of the prose AROUND a table (`paragraphs/pdf-paragraphs.ts`).
 *  Called by: `./pdf-table-render.ts`, `./pdf-cell-lists.ts`. */

/**
 * A CELL JOINS ITS LINES ONLY IN A TABLE OF ONE CONTENT COLUMN. The caller applies that condition; this file assumes it.
 *
 * WHY ONE COLUMN. « Did the next word fit » is asked against a MARGIN, and a narrow cell has none — the margin is set by
 * the OTHER line of the pair, so the shorter of the two never has room and everything rejoins: applied in every cell,
 * the rule glued distinct entries (a subject and its teacher, two grades). IN A TABLE OF ONE COLUMN THE CELL IS THE WHOLE
 * WIDTH, so the margin is real again and the question becomes valid again. The condition restores the situation
 * `paragraphsFromLines` was calibrated in, instead of sorting its results afterwards.
 *
 * A SECOND CONDITION, WHICH APPLIES WITH THE FIRST: A PIECE THAT IS ONLY A NUMBER NEVER JOINS ANYTHING. A single column
 * can hold figures, and two neighbouring numbers are never one sentence cut in two: a written and an oral grade of the
 * same subject would come out as one value the document does not carry. `NUMBER_ALONE` is that guard.
 *
 * A THIRD, THE GRAVEST: THE JOIN MUST NOT FABRICATE A NUMBER — see `wouldFabricateNumber`.
 *
 * NO THRESHOLD, NO LANGUAGE, NO SHAPE OF WORD. The conditions are structural and the predicates below are copies of the
 * ordinary ones, at equal value (10/12/2026: tuning paragraphs never moves a cell):
 *  1. a CHANGE OF SIZE always opens a paragraph — signal 1 of `paragraphs/pdf-paragraphs.ts`, a strict equality;
 *  2. a VERTICAL GAP wider than `PARAGRAPH_BREAK_GAP_RATIO` opens one — signal 2 of the same file, its value copied into
 *     `tables/rules.ts`;
 *  3. a DELIBERATE BREAK ends it — `isDeliberateBreak`;
 *  4. a MARKER on a line that steps back opens an item — `startsNewItem`.
 * Joins only: this file never ADDS a boundary `recomposeCellText` did not draw.
 *
 * Signal 1 is kept though the one-column condition covers the case it was found on (a large title of one column falling
 * between two body lines of another): it is one of the ordinary rules.
 *
 * TRIED AND SET ASIDE: a « both pieces are prose » gate (the first piece ends mid-sentence, the second opens on a
 * lowercase letter). It depends on the language and loses a wrapped ALL-CAPS title.
 *
 * PURE: no I/O, no clock, no randomness, and its input is never mutated.
 */

import type { CellLine } from "./cell-text";
import { isCutAcrossLines } from "../../cut-words";
import type { Fragment } from "doc-ir/internal";
import { readMarker } from "../../lists";
import type { Line } from "../../extractor/pdf-model";
import { SAME_LINE_PT } from "../rules";
import { DELIBERATE_BREAK_SPARE_EM, PARAGRAPH_BREAK_GAP_RATIO } from "./rules";

/**
 * A PIECE THAT IS ONLY A NUMBER — a grade, an amount, a percentage, a count.
 *
 * The grammar is SHORT AND CLOSED, on the model of
 * `furniture/page-furniture.ts#PAGE_NUMBER_ALONE`: an optional sign, digits with
 * an optional thousands separator, an optional decimal part behind a comma OR a
 * dot, and an optional percent or currency symbol on either side. Nothing else
 * — no exotic case is invented, and there is no threshold anywhere in it.
 *
 * It is asked of BOTH pieces: a number never continues a sentence, and no
 * sentence continues into a number.
 */
// eslint-disable-next-line sonarjs/super-linear-regex -- judged safe: runs on one trimmed table-cell line
const NUMBER_ALONE = /^[-+−–]?\s*[€$£¥]?\s*\d+(?:[\s.,]\d{3})*(?:[.,]\d+)?\s*[%€$£¥]?$/u;

/** True when the piece, once trimmed, is nothing but a number. */
export const isNumberAlone = (text: string): boolean => NUMBER_ALONE.test(text.trim());

const ENDS_ON_A_FIGURE = /\d[.,]?$/u;
const OPENS_ON_A_FIGURE = /^\d/u;

/**
 * THE JOIN WOULD FABRICATE A NUMBER — the gravest defect a reader can produce. A line ending « 7, » followed by a line
 * opening « 6 » does not give a badly assembled sentence when joined: it gives `7,6`, A VALUE THAT IS NOWHERE IN THE
 * DOCUMENT. With a dot, « 7. » then « 6 » gives `7.6`. An invented FIGURE is worse than an invented word, because the
 * page looks perfectly normal and the number is false.
 *
 * Refused whenever the first piece ends on a digit — with a comma, with a dot, or with nothing at all, which would run
 * two digits together — and the second opens on a digit.
 */
export const wouldFabricateNumber = (previous: string, next: string): boolean =>
  ENDS_ON_A_FIGURE.test(previous.trimEnd()) && OPENS_ON_A_FIGURE.test(next.trimStart());

/** A cell line dressed as a page line, so that the SAME predicates decide inside a cell and outside one — copying them
 *  here would let the two copies drift. Only the fields those predicates read carry a measurement. */
const asLine = (line: CellLine): Line => ({
  y: line.middle,
  fontSize: line.fontSize,
  text: line.text,
  runs: [{ text: line.text, isBold: false }],
  left: line.left,
  right: line.right,
  firstWordWidth: line.firstWordWidth,
  maxInnerGap: 0,
});

/**
 * Do these two logical lines of one cell continue the same paragraph? `marginRight` is the cell's DRAWN right edge — see
 * `joinCellLines`.
 *
 * ABSTENTION: without the next line's first-word advance the typographer's question has no answer, and an unanswered
 * question SEPARATES here. Outside a cell the same absence stops a split; here it stops a join.
 */
/** The cells' own copies of the page flow's two line-break questions (`paragraphs/pdf-line-breaks.ts`, copied on
 *  10/12/2026 so that tuning paragraphs never moves a cell): the next line's first word would have fitted, with spare
 *  room, before the margin; a marker on an outdented line, or on a flush line after a marker of its kind, opens an
 *  item. */
const isDeliberateBreak = (line: Line, next: Line, marginRight: number): boolean =>
  next.firstWordWidth > 0 &&
  marginRight - line.right - next.firstWordWidth >= DELIBERATE_BREAK_SPARE_EM * line.fontSize;
const startsNewItem = (line: Line, next: Line): boolean => {
  const marker = readMarker(next.text);
  if (marker === undefined) return false;
  const isFlushSibling = Math.abs(line.left - next.left) <= SAME_LINE_PT && readMarker(line.text)?.kind === marker.kind;
  return line.left - next.left > SAME_LINE_PT || isFlushSibling;
};

const continuesCellParagraph = (previous: CellLine, next: CellLine, marginRight: number): boolean =>
  next.firstWordWidth > 0 &&
  !isNumberAlone(previous.text) &&
  !isNumberAlone(next.text) &&
  !wouldFabricateNumber(previous.text, next.text) &&
  previous.fontSize === next.startFontSize &&
  next.startFontSize > 0 &&
  (previous.endMiddle - next.middle) / next.startFontSize <= PARAGRAPH_BREAK_GAP_RATIO &&
  !startsNewItem(asLine(previous), asLine(next)) &&
  !isDeliberateBreak(asLine(previous), asLine(next), marginRight);

/** The fragments of two joined lines in reading order, or none when either line has none: half an order is no order. */
const joinedFragments = (
  first: { fragments?: readonly Fragment[] },
  second: { fragments?: readonly Fragment[] },
): readonly Fragment[] | undefined =>
  first.fragments !== undefined && second.fragments !== undefined
    ? [...first.fragments, ...second.fragments]
    : undefined;

/** The union of two lines' raised calls, or none (`CellLine.raised`). */
const joinedRaised = (
  first: { raised?: ReadonlySet<Fragment> },
  second: { raised?: ReadonlySet<Fragment> },
): ReadonlySet<Fragment> | undefined =>
  first.raised === undefined && second.raised === undefined
    ? undefined
    : new Set([...(first.raised ?? []), ...(second.raised ?? [])]);

/** Sets `raised` on a line or paragraph being built, or removes it. */
const setRaised = (target: { raised?: ReadonlySet<Fragment> }, raised: ReadonlySet<Fragment> | undefined): void => {
  if (raised === undefined) delete target.raised;
  else target.raised = raised;
};

/** Sets `fragments` on a line or paragraph being built, or removes it. */
const setFragments = (
  target: { fragments?: readonly Fragment[] },
  fragments: readonly Fragment[] | undefined,
): void => {
  if (fragments === undefined) delete target.fragments;
  else target.fragments = fragments;
};

/** Two logical lines joined into one: the first one's place, the last one's end, one space between their texts. */
const joinedLine = (previous: CellLine, line: CellLine): CellLine => {
  const joined: CellLine = {
    ...previous,
    text: `${previous.text.trimEnd()} ${line.text.trimStart()}`,
    right: line.right,
    widest: Math.max(previous.widest, line.widest),
    fontSize: line.fontSize,
    endMiddle: line.endMiddle,
  };
  setFragments(joined, joinedFragments(previous, line));
  setRaised(joined, joinedRaised(previous, line));
  return joined;
};

/**
 * The cell's logical lines, with the ones that continue each other joined. The joined line keeps the FIRST piece's place
 * in the cell — its middle orders it against the images — and ends where the last piece ends.
 *
 * `marginRight` IS THE CELL'S DRAWN RIGHT EDGE, not the widest line it holds. « Did the next word fit » is asked against
 * the edge the text could have reached. The widest line of a cell is not that edge: a list of short entries may stop far
 * short of the cell's border, so every entry would look as though it had no room and join its neighbour. The drawn edge
 * is the document's own answer, and it needs no threshold. (A narrow column with padding of its own would join wrongly
 * against its drawn edge; the one-column condition keeps such grids out.)
 */
export const joinCellLines = (lines: readonly CellLine[], marginRight: number): CellLine[] => {
  if (lines.length < 2) return [...lines];
  const out: CellLine[] = [];
  for (const line of lines) {
    const previous = out[out.length - 1];
    if (previous !== undefined && continuesCellParagraph(previous, line, marginRight)) {
      out[out.length - 1] = joinedLine(previous, line);
      continue;
    }
    out.push(line);
  }
  return out;
};

/** One paragraph of a cell: its text, line breaks included as `\n`, and the vertical middle of the FIRST line it opens
 *  on — the ordinate an image placed in the same cell is ordered against (`pdf-table-render.ts`). */
export interface CellParagraph {
  text: string;
  /** The FIRST line's middle — what orders the paragraph among its neighbours. */
  middle: number;
  /** Top of the FIRST line and bottom of the LAST: a paragraph covers several visual lines, so
   *  `pdf-table-render.ts#computeImageFrontier` needs the whole extent it occupies, not one line's. */
  top: number;
  bottom: number;
  /** Its lines' fragments in reading order — see `CellLine.fragments`. Absent when a line has none. */
  fragments?: readonly Fragment[];
  /** The union of its lines' raised calls — see `CellLine.raised`. Absent when none. */
  raised?: ReadonlySet<Fragment>;
}

/**
 * One more logical line added to the paragraph being gathered: a `\n`, which a renderer writes as a line break, unless the
 * paper cut a word across the two (`cut-words/cut-word.ts#isCutAcrossLines`): the upper line ends on a hyphen glued to a
 * LETTER, and the lower line starts on a LETTER. Nothing else.
 *
 * WHY NOT THE WRAP SEPARATOR OF `./cell-text.ts#wrapSeparator`. It joins on « - » or « _ », and that is right where
 * it lives: it is only ever reached for a line that truly WRAPPED, one whose last word did not fit the cell's drawn edge.
 * At a logical junction there is no such precondition, and the wide rule would produce:
 *   « Signature ______ » + « Date »     → « Signature ______Date »
 *   « Chapter 1 - » + « Introduction »  → « Chapter 1 -Introduction »
 *   « Total - » + « 12,00 »             → « Total -12,00 », a NUMBER that is nowhere in the document
 * The narrower rule keeps real cut words (« Net-Zero », « Gender-Based ») and refuses the three counter-examples by the
 * letter-before-hyphen condition alone.
 * ABSTAINED ON, DELIBERATELY: a lower line starting with a DIGIT (« AG- » + « 002. » is a real cut word on paper). No
 * discriminant separates it from a fabricated number, so the word stays cut rather than risk the figure.
 */
const continuedWith = (previous: string, line: string): string =>
  isCutAcrossLines(previous, line) ? `${previous}${line}` : `${previous}\n${line}`;

/**
 * THE LINES OF A CELL GROUPED INTO PARAGRAPHS: a real paragraph blank opens a new one, an ORDINARY line spacing becomes a
 * line break inside the current one.
 *
 * WHY, AND IT IS A QUESTION OF WHAT WE CLAIM. Every line of a cell published as its own paragraph would put a paragraph
 * blank between each two lines of prose, which is not what the document looks like. A line break CLAIMS LESS than a
 * paragraph: it says « there is a line break here », which is true by construction — the PDF drew one. A paragraph says
 * « these are two distinct paragraphs », which we do not know. Nothing is merged and no word moves.
 *
 * THE SIGNAL IS THE ONE THAT ALREADY EXISTS: the vertical gap of `PARAGRAPH_BREAK_GAP_RATIO`, signal 2 of
 * `paragraphs/pdf-paragraphs.ts`, its value copied into `tables/rules.ts` — one value, the page flow's and the cells' own.
 *
 * IT RUNS AFTER `joinCellLines`, NEVER INSTEAD OF IT. That rule produces really continuous prose where it is sure — one
 * column, no number, no fabricated figure. This one only decides how what it LEAVES is presented: a line break instead
 * of a paragraph blank. It applies to EVERY table cell, one column or not, because the claim it makes holds everywhere.
 *
 * AN UNMEASURABLE GAP GIVES A LINE BREAK: with no text size (`startFontSize` 0, a line carrying no measurable glyph) the
 * ratio has no meaning, so no paragraph break is PROVED, and the weaker claim is the line break.
 *
 * ONLY TABLE CELLS. The page flow keeps its own paragraphs (`paragraphs/pdf-paragraphs.ts`).
 *
 * PURE: no I/O, no clock, no randomness, and its input is never mutated.
 */
export const cellParagraphs = (lines: readonly CellLine[]): CellParagraph[] => {
  const out: CellParagraph[] = [];
  let previous: CellLine | undefined;
  for (const line of lines) {
    const text = line.text.trim();
    if (text.length === 0) continue;
    const last = out[out.length - 1];
    const opensParagraph =
      last === undefined ||
      previous === undefined ||
      (line.startFontSize > 0 && (previous.endMiddle - line.middle) / line.startFontSize > PARAGRAPH_BREAK_GAP_RATIO);
    if (opensParagraph) {
      out.push({
        text,
        middle: line.middle,
        top: line.middle + line.startFontSize / 2,
        bottom: line.endMiddle - line.fontSize / 2,
        ...(line.fragments !== undefined ? { fragments: line.fragments } : {}),
        ...(line.raised !== undefined ? { raised: line.raised } : {}),
      });
    } else {
      last.text = continuedWith(last.text, text);
      last.bottom = line.endMiddle - line.fontSize / 2;
      setFragments(last, joinedFragments(last, line));
      setRaised(last, joinedRaised(last, line));
    }
    previous = line;
  }
  return out;
};
