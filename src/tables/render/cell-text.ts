/**
 * The glyphs assigned to one table cell turned back into readable lines: the last link of the analysis chain, after
 * `assignFragmentsToCells` has placed each glyph in exactly one cell. A line's first-word advance comes from the rule it
 * shares with the page reader (`layout/first-word-width.ts`).
 * Not here: the assignment itself (`tables/detect/fragment-cells.ts`), nor the document blocks: the caller wraps the lines
 * (`./pdf-table-render.ts`), nor where a line gets its spaces (`./cell-words.ts`).
 *
 * It returns a NEUTRAL structure, not document blocks, so the recomposition is tested with hand-written glyphs,
 * without a PDF.
 * Called by: `./pdf-table-render.ts`, `./pdf-cell-lists.ts`, `./pdf-cell-paragraphs.ts`.
 */

import { computeMinimum } from "../../util";
import { measureFirstWordWidth } from "../../layout";
import { groupByBaseline } from "../../layout";
import { readDashItem, readMarker, reseatListMarkers } from "../../lists";
import { endsSentence } from "../../sentences";
import { reseatSuperscripts } from "../../superscript";
import type { Fragment } from "doc-ir/internal";
import { clusterPositions } from "../detect/position-clusters";
import { findDominantTextSize } from "../../layout";
import { findDominantSizeByCharacters } from "../../layout";
import {
  BULLET,
  SUPERSCRIPT_MAX_RISE_EM,
  SUPERSCRIPT_MAX_SIZE_RATIO,
  SUPERSCRIPT_MIN_RISE_EM,
  CELL_MARKER_RESEAT,
  CELL_RESEAT,
  PARAGRAPH_BREAK_GAP_RATIO,
  WRAP_PITCH_SPREAD_EM,
  WRAP_SIZE_SPREAD_PT,
} from "./rules";
import { joinGlyphs } from "./cell-words";
import { isNumberAlone, wordWouldHaveFitted } from "./cell-line-breaks";
import { SAME_LINE_PT, SIZE_STEP_PT } from "../rules";

/** The column boundaries that delimit the cell, in page space. */
export interface CellBounds {
  left: number;
  right: number;
}

export interface CellLine {
  /** The text of the logical line: one visual line, or several if the text wrapped there. Never empty. */
  text: string;
  /** Indentation depth: `0` if the line starts at the cell's margin, `1` if it is indented. **Binary, deliberately**
   *  (see the computation): counting distinct abscissae would fabricate levels that the document does not declare.
   *
   *  This value is MEASURED and RECORDED, not INTERPRETED. The distinction is not one of form:
   *
   *  - preserving the SEPARATION of lines asserts nothing: they are the document's visual lines, as it draws them;
   *  - deciding that "indented" means "subordinate" is an assertion of a different class, which the document does not
   *    make.
   *
   *  Rendering the hierarchy (for example as a nested list) is not done. `depth` is carried because the information is
   *  measured: throwing it away would force a full traversal again. */
  depth: number;
  /** Vertical middle of the logical line's FIRST visual line, in page space: what an image placed in the same cell is
   *  ordered against. */
  middle: number;
  /** Vertical middle of the visual line it ENDS on: the ordinate a vertical gap to the next logical line is measured
   *  from. Equal to `middle` on a line that was never wrapped. */
  endMiddle: number;
  /**
   * THE GEOMETRY OF THE LINE, CARRIED BUT NOT READ HERE.
   *
   * This module decides where a logical line STARTS and ENDS (between visual lines, the typographer's question included:
   * `nextWordDidNotFit`); whether two logical lines are the two halves of one sentence is a different question, asked
   * one level up (`./pdf-cell-paragraphs.ts`) with the same predicate (`./cell-line-breaks.ts`). The measurements it stands on are made here
   * and nowhere else: recomposing the visual lines a second time outside would duplicate the reading, and the two
   * copies would drift.
   */
  /** Left edge of the logical line's FIRST visual line, in page space. */
  left: number;
  /** Right edge where the logical line's text STOPS: the right edge of its LAST visual line, which is the one a break
   *  is judged on. */
  right: number;
  /** The greatest right edge among its visual lines: what the cell's own right margin is taken from. */
  widest: number;
  /** Text size of the visual line the logical line ends on, in points; 0 when the line carries no measurable glyph. */
  fontSize: number;
  /** Text size of the visual line it STARTS on. Equal to `fontSize` on a line that was never wrapped; both are needed
   *  because a join compares the size one line ends at with the size the next one opens at. */
  startFontSize: number;
  /** Exact advance of the FIRST word of its first visual line, summed from the glyphs. 0 means « unreadable », never
   *  « nothing ». */
  firstWordWidth: number;
  /** The fragments whose text makes `text`, in the order their text is read: whitespace aside, `text` is their
   *  texts joined. What lets the caller tie a character back to its glyph (a link, `./pdf-table-render.ts`).
   *  Optional: a line built by hand has none. */
  fragments?: readonly Fragment[];
  /** The fragments of the line that are raised calls (footnote numbers, « m² »), read per VISUAL line with the page flow's
   *  geometry (`superscript/reseat.ts`). The text keeps them glued as drawn; the renderer marks them `sup`. Absent when none. */
  raised?: ReadonlySet<Fragment>;
}

/**
 * FILL THRESHOLD, AND THE ASYMMETRY THAT JUSTIFIES IT.
 *
 * A line that fills at least this share of its cell's useful width, AND that is followed by another, is read as a LINE
 * WRAP: the text continues, the lines join. Below it, it is a TRUE BREAK: two distinct data, the lines stay apart.
 *
 * **The value will move one day; the reason for setting it HIGH must outlive it. The two possible errors do not cost
 * the same:**
 *
 * - **threshold too LOW ⇒ two data glued together.** `"FRANCAIS"` and `"Mme FINELLE"` become
 *   `"FRANCAIS Mme FINELLE"`: **plausible, invisible, wrong**. The reader does not see that a boundary is missing.
 * - **threshold too HIGH ⇒ one line break too many** in the middle of a sentence. It is ugly, it is **visible**, and it
 *   fools nobody.
 *
 * **Between the two, the ugly is taken**: a visible failure is better than an apparent success.
 *
 * The value itself is a STARTING VALUE TO CALIBRATE, backed by a measurement on real documents: the fill of lines there
 * is 32 %, 40 %, 55 % for distinct data, and 96 % for a true line wrap. The gap is clear and nothing falls between 55 %
 * and 96 %, but six documents do not make a calibration.
 *
 * **THERE IS NO END-OF-LINE MARK AT THIS GRANULARITY.** A content stream positions glyphs; it does not say where a line
 * of text ends (ISO 32000-1 §9.4). A text-extraction layer that reports line ends computes them. Fill is therefore the
 * only signal available here.
 *
 * **THIS THRESHOLD HAS A DOMAIN OF VALIDITY, bounded by the CELL WIDTH.** The fills above were measured in wide cells.
 * In an 18.6 pt column, every value fills: the threshold no longer separates anything there. The degeneracy guard, in
 * `recomposeCellText`, handles this case; the threshold itself must not be moved to answer it.
 *
 * **A WRAP THE FILL MISSES IS CAUGHT BY THE ROOM (15/12/2026).** The fill is measured against the whole cell, margins
 * included: in a label cell 112.9 pt wide, Word wraps « Requirement for » at 92.7 pt (82 %), under the threshold (07-moj
 * p21; also 03 p4, 38 p8, 49 p6 p8 p9). The written limit of 10/12/2026 kept those breaks; the second reading,
 * `nextWordDidNotFit`, now joins a line of two words or more whose next word would not have fitted. The threshold itself
 * did not move. Tried and set aside: measuring the fill against the cell less its margins (86 % there) moved 237 pages
 * of 120 PDFs.
 */
const WRAP_FILL_RATIO = 0.85;

/**
 * Abscissa gap below which two lines start "at the same place", in multiples of the dominant body size.
 *
 * Deliberately WIDER than the geometric grouping tolerance (2 pt): the question here is not whether two strokes are the
 * same stroke, but whether two lines of text share a margin. Measured on the real case: within a single indented group,
 * the abscissae go from 78.9 to 89.4 (ten points of spread without a change of level), whereas the indent that
 * separates two levels is fifty.
 *
 * RELATIVE TO THE BODY, NEVER ABSOLUTE. Twenty points, calibrated on one generator and two templates, encoded that
 * generator: on a bulletin whose body is 6.50 pt, twenty points are worth three lines of text; on an 11 pt document,
 * less than two. Three times the body gives 19.5 pt on the bulletin, so it is wide of the same two populations, 10.5 pt
 * of intra-group spread and 50 pt of indent between levels. On the rest of the corpus, whose bodies run from 9 to 22 pt,
 * the threshold follows the source instead of contradicting it.
 *
 * **Starting value to calibrate**: the multiple still comes from a single generator. What changes is that it no longer
 * carries a page size.
 */
const INDENT_TOLERANCE_RATIO = 3;

/** When the body size is not measurable (a cell without any usable character), the absolute value is used rather than
 *  an invented scale. */
const INDENT_TOLERANCE_FALLBACK = 20;

interface VisualLine {
  readonly text: string;
  /** Abscissa of the first glyph: used for the depth. */
  readonly start: number;
  /** End abscissa of the last glyph. */
  readonly end: number;
  /** Share of the useful width actually occupied, 0 if the cell is degenerate. */
  readonly fill: number;
  /** Vertical middle of the first fragment. */
  readonly middle: number;
  /** Body size of this visual line, in points. */
  readonly size: number;
  /** Exact advance of its first word. */
  readonly firstWordWidth: number;
  readonly fragments: readonly Fragment[];
  readonly raised: ReadonlySet<Fragment>;
}

const isInk = (glyph: Fragment): boolean => glyph.text.trim().length > 0 && glyph.height > 0;

/** A note call and nothing else: digits, bare or in brackets, or stars. */
const NOTE_CALL = /^(?:\d{1,2}|\(\d{1,2}\)|\*{1,3})$/u;

/** A CALL ALONE ON ITS LINE, before blanks of the body's size (49-GrandSoissons-RPQS p6, header « Débits nominaux » then
 *  « (1) » under it, 18/12/2026): with no other ink, the call was its own host and lost its rise. The blank glyph the
 *  producer drew after it says the line's baseline and size; the text must also be a call, a small word is none. */
const blankHostOf = (line: readonly Fragment[], inkGlyphs: readonly Fragment[]): Fragment | undefined =>
  NOTE_CALL.test(inkGlyphs.map((glyph) => glyph.text).join(""))
    ? line.find((glyph) => !isInk(glyph) && glyph.height > 0)
    : undefined;

/** The raised calls of one visual line: smaller glyphs after the host (the first ink glyph of the line's DOMINANT size, a tie
 *  going to the larger: the page flow's own reading, `findDominantSizeByCharacters`) whose baseline rises by the superscript interval. */
const raisedCallsOf = (line: readonly Fragment[]): ReadonlySet<Fragment> => {
  const raised = new Set<Fragment>();
  const inkGlyphs = line.filter(isInk);
  const blankHost = blankHostOf(line, inkGlyphs);
  if (blankHost !== undefined && inkGlyphs.every((glyph) => isRaisedOver(glyph, blankHost))) return new Set(inkGlyphs);
  const hostSize = findDominantSizeByCharacters(
    inkGlyphs,
    (glyph) => glyph.text,
    (glyph) => glyph.height,
  );
  const host = inkGlyphs.find((glyph) => glyph.height === hostSize);
  if (host === undefined) return raised;
  for (const glyph of inkGlyphs) if (glyph.x > host.x && isRaisedOver(glyph, host)) raised.add(glyph);
  return raised;
};

/** Smaller than the host, its baseline up by the superscript interval. */
const isRaisedOver = (glyph: Fragment, host: Fragment): boolean => {
  const rise = glyph.y - host.y;
  return (
    glyph.height <= SUPERSCRIPT_MAX_SIZE_RATIO * host.height &&
    rise > SUPERSCRIPT_MIN_RISE_EM * host.height &&
    rise <= SUPERSCRIPT_MAX_RISE_EM * host.height
  );
};

/** A logical line under construction: the output, plus the junction state. */
interface BuildingLine extends CellLine {
  pendingWrap: boolean;
  /** The text of the LAST visual line joined into this one (never the accumulated text): the junction rules read only it. */
  lastVisualText: string;
  /** Where that last visual line starts: with `right`, its span (`isCutWord`). */
  lastVisualStart: number;
}

/** What a cell needs to join a word it cut WITHOUT a hyphen (`isCutWord`), read on the whole table and the whole document. */
export interface CutWordReading {
  /** The room the table's cells keep between a rule and their text, in points (`measureCellPadding`); 0 when unknown. */
  readonly padding: number;
  /** Is this token written whole somewhere in the document? */
  readonly isDocumentWord: (token: string) => boolean;
}

/** Two offsets closer than this, in points, are one padding. STARTING VALUE TO CALIBRATE: on orn p31 the left-aligned cells
 *  of five columns start 5.12 to 5.19 pt from their rule (spread 0.07), a centred header 8 to 40 pt. */
const PADDING_WINDOW_PT = 0.5;
/** A padding is shared by at least this many cells: one or two cells starting close to a rule are not a habit. */
const PADDING_MIN_CELLS = 3;

/**
 * THE PADDING OF A TABLE'S CELLS: the SMALLEST offset from a cell's left rule to its first ink that at least
 * `PADDING_MIN_CELLS` cells share (within `PADDING_WINDOW_PT`). Read on the table, never on one cell: in a centred cell
 * the room left of the text is centring, not padding. The smallest shared offset is the left-aligned cells' (centred and
 * indented cells start further in); a smaller padding leaves MORE room, so the biased error is to abstain. 0 when no
 * offset is shared: the rule-to-rule width stays.
 */
export const measureCellPadding = (
  cells: readonly (readonly (readonly Fragment[])[])[],
  colBoundaries: readonly number[],
): number => {
  const offsets = cells
    .flatMap((row) =>
      row.flatMap((box, col) => {
        const ink = box.filter(isInk);
        return ink.length > 0 ? [computeMinimum(ink, (glyph) => glyph.x) - colBoundaries[col]!] : [];
      }),
    )
    .filter((offset) => offset > 0)
    .sort((a, b) => a - b);
  for (let first = 0; first + PADDING_MIN_CELLS <= offsets.length; first++)
    if (offsets[first + PADDING_MIN_CELLS - 1]! - offsets[first]! <= PADDING_WINDOW_PT) return offsets[first]!;
  return 0;
};

/**
 * A WORD THE CELL CUT WITHOUT A HYPHEN, joined back only when TWO readings agree (the owner, 10/12/2026):
 *  - THE GEOMETRY: the upper visual line is ONE token, and its span plus the advance of the lower line's FIRST glyph is
 *    wider than the cell's useful width (`reading.padding` off each side). A layout engine fills a line before it breaks
 *    a word, so nothing more could have stood on that line. Alone it does not decide: a break at a real space can leave
 *    as little room (« Short / Name » in a cell that holds no more).
 *  - THE DOCUMENT: the joined token is written whole elsewhere in the same PDF (`reading.isDocumentWord`). No dictionary,
 *    no model: the document's own words.
 * Real case: orn p31, header « Mandatory » cut « Mandator / y » in a centred cell 70.1 pt wide, 59.8 pt once the 5.15 pt
 * padding is off each side; « Mandator » 54.0 + « y » 6.6 = 60.6 pt; « Mandatory » 84 times whole in the document. Also
 * the uppercase ends J1 refuses (« ORN_AGENCY_TYPE_LIS / T », « EDWARDSBURGH/CARDINA / L », orn p32, p41).
 * Either reading missing, the junction stays as the other rules leave it: a visible space or break, never a false glue.
 */
const isCutWord = (
  previous: BuildingLine,
  line: VisualLine,
  width: number,
  reading: CutWordReading | undefined,
): boolean => {
  if (reading === undefined) return false;
  const upper = previous.lastVisualText;
  const token = upper.trim();
  const lowerWord = line.text.trimStart().split(/\s/u)[0] ?? "";
  const firstInk = line.fragments.find(isInk);
  if (token.length === 0 || upper !== upper.trimEnd() || /\s/u.test(token) || lowerWord.length === 0) return false;
  if (firstInk === undefined) return false;
  const room = width - 2 * reading.padding;
  return (
    previous.right - previous.lastVisualStart + firstInk.width > room && reading.isDocumentWord(`${token}${lowerWord}`)
  );
};

/** Joins the next visual line to `previous` (a wrap): text through `wrapSeparator`, the logical line now ends on THIS visual line, so
 *  its right edge and body size are the ones an end of line is judged on. `opensWrap` is whether this line fills the cell in turn. */
function joinWrappedLine(previous: BuildingLine, line: VisualLine, opensWrap: boolean, separator: string): void {
  previous.text = `${previous.text.trimEnd()}${separator}${line.text.trimStart()}`;
  previous.lastVisualText = line.text;
  previous.lastVisualStart = line.start;
  previous.pendingWrap = opensWrap;
  previous.right = line.end;
  previous.fontSize = line.size;
  previous.endMiddle = line.middle;
  previous.widest = Math.max(previous.widest, line.end);
  previous.fragments = [...(previous.fragments ?? []), ...line.fragments];
  if (line.raised.size > 0) previous.raised = new Set([...(previous.raised ?? []), ...line.raised]);
}

/** J2 alone, named for what it is: the upper line of a WRAP ends on a hyphen or an underscore, so the two halves join with
 *  no separator at all.
 *  NOT REUSABLE OUTSIDE A WRAP. Read by the logical-line junction, this very predicate glued « Total - » to « 12,00 »:
 *  a number nowhere in the document. What makes the rule safe HERE is its caller: `wrapSeparator` is only ever reached
 *  for a line whose last word did not fit the cell's drawn edge. The logical-line junction has its own, narrower rule
 *  (`cut-words/cut-word.ts#isCutAcrossLines`: a LETTER before the hyphen, a LETTER after), measured on the same population. */
const endsOnJoiningHyphen = (upperLine: string): boolean =>
  // A blank glyph at the end of the upper line is a real separator the document wrote: nothing was cut.
  upperLine === upperLine.trimEnd() && /[-_]$/u.test(upperLine.trim());

/** The separator written at a wrap junction: nothing when the cell cut a token or a hyphenated word, else one space.
 *  J1 « cut token »: the upper VISUAL line holds ONE token (no blank once trimmed), ends with a letter or digit, and the lower line
 *  starts with a lowercase letter. Measured on 32 Word/PDF pairs (2 464 junctions): 11 of 12 true cases fixed, 0 of
 *  2 298 false positives.
 *  J2 « hyphen » (`endsOnJoiningHyphen`): the upper visual line ends with an ASCII « - » or « _ »; the hyphen stays.
 *  Measured: 25 of 25, no false positive.
 *  WRITTEN LIMITS: « …LIS » + « T » and « …CARDINA » + « L » (an uppercase lower line) stay spaced HERE, `isCutWord` joins
 *  them when the document writes the whole word; an em dash is out of
 *  the rule; a wrapped token whose upper line holds several tokens (a bold « GET » before a URL) or sits UNDER the 85 %
 *  fill never reaches this junction: the cut stays, ugly, visible and placed where the paper wraps.
 *  A line that ends with a blank glyph keeps its space (the document wrote it).
 *  « The glued form exists elsewhere in the document as one token »: 0 false positives on the same 2 464 junctions, set
 *  aside here on 27/10 as adding nothing over the one-token rule; taken up on 10/12 as the second reading of `isCutWord`,
 *  for the cuts this rule cannot see (an uppercase end, a line under the fill).
 *  J2's measured limits (96 real J2 junctions over 45 documents: 81 compounds right, 4 wrong): a Word SOFT HYPHEN
 *  (w:softHyphen) paints a hyphen the source text does not hold, so the join keeps a stray hyphen (4 words, ONE Dutch
 *  document); and a source hyphen FOLLOWED by a space the PDF never paints at the line end glues two tokens
 *  (« D-JRP15- » + « FED-AMR », one case). Candidate guard noted, not entered (catches 2 of the 4 hyphenations, 0 false
 *  positives, n = 2): unhyphenated form elsewhere in the document AND hyphenated form nowhere else.
 *  Bias: a space too many shows, a false glue does not. */
const wrapSeparator = (upperLine: string, lowerLine: string): string => {
  // A blank glyph at the end of the upper line is a real separator the document wrote: nothing was cut, J1 and J2 alike.
  if (upperLine !== upperLine.trimEnd()) return " ";
  const upper = upperLine.trim();
  const lower = lowerLine.trimStart();
  if (endsOnJoiningHyphen(upperLine)) return "";
  const isOneToken = upper.length > 0 && !/\s/.test(upper);
  // The lower line must start with a LOWERCASE letter only: no measured case wants a digit, and « 13,834 » + « 56 » would invent a number.
  return isOneToken && /[\p{L}\p{N}]$/u.test(upper) && /^\p{Ll}/u.test(lower) ? "" : " ";
};

/**
 * THE SECOND READING OF A WRAP: THE NEXT WORD DID NOT FIT. The body text's own question (`./cell-line-breaks.ts`), asked
 * between two visual lines against the cell's USEFUL right edge (`usefulRight`): when the lower line's first word would
 * not have fitted after the upper line, the layout engine wrapped it, whatever share of the cell the upper line fills.
 *
 * WHY, ON THE PAGE. The fill threshold (`WRAP_FILL_RATIO`) misses a wrap that a long next word forces early: in a cell
 * 251.7 pt wide, « Processing costs increase dramatically if the IT » stops at 83 % because « systems » (36.0 pt) did not
 * fit in the 32.1 pt left (03-guide p4). Measured on the four specimen pages (03 p4, 10 p7, 02 p13-14): every wrap leaves
 * a room of -61.6 to -0.1 pt once the next word is placed; every real break that has a next line leaves 23 pt or more
 * (a bullet, a blank line, a new entry). The spare is the body text's, `DELIBERATE_BREAK_SPARE_EM`.
 *
 * WHAT IT ABSTAINS ON, each a refusal rather than a join:
 *  - a lower line further below than a paragraph blank (`PARAGRAPH_BREAK_GAP_RATIO`, the body text's signal 2): a wrap
 *    sits one line pitch below, 1.15 to 1.40 em on the specimen pages; two entries the sweep glued without this reading
 *    sat 2.26 em (10-lpc p22, « Mark awarded » over « Maximum mark available ») and 2.6 em apart (55-PA p14);
 *  - a lower line further below than the cell's own line pitch by more than `WRAP_PITCH_SPREAD_EM`: Word's space after
 *    a paragraph, smaller than a blank line. 06-sshrcs p66, a centred list of partners in a 79 pt column: the lines of
 *    one name sit 13.4 pt apart, two names 19.5 pt (0.55 em more), and « Arts (CCA) » glued « Mitacs » without it;
 *  - a lower line opening on a list marker (`lists#readMarker`): an item, not a continuation;
 *  - a piece that is only a number, above or below (`isNumberAlone`): two grades of a narrow column never fit side by
 *    side, and are never one value;
 *  - a lower line opening on a figure: after a figure, a hyphen or an underscore the junction would write a number the
 *    document does not hold (« 7, » + « 6 », « Total - » + « 12,00 »), and after anything else it glues two values of a
 *    list (06-sshrcs, « 630 (SSHRC) » over « 423 (CGS) »). A wrap that happens to open on a figure stays broken;
 *  - an unreadable first word (advance 0) or line size (0): no question, no answer;
 *  - two sizes: a line set more than `WRAP_SIZE_SPREAD_PT` larger or smaller than the one above is no wrap of it (a rate
 *    over its list, 06-sshrcs p45); a link set a point smaller still continues its sentence (10-lpc p24);
 *  - an upper line of ONE token: a word the cell cut (« Mandator / y », orn p31, decided by `isCutWord` with the
 *    document's own words), a short entry of a narrow column (« FRANCAIS » over « Mme FINELLE »), or a column of one
 *    value per line, where every line fills (the degenerate case of `hasNoAsymmetry`): the room cannot tell them apart.
 *    With two words or more, a line of prose; and `wrapSeparator`'s one-token glue (J1) can never fire on it;
 *  - a cell of no width.
 *
 * IT DECIDES WHERE THE FILL CANNOT: in a cell whose every line fills (`hasNoAsymmetry`) the fill says nothing, the room
 * still does. 10-pco p7, « Provides advice to CISD/IMST… »: five lines of prose filling 88 % to 92 % of a 275 pt cell,
 * which the degeneracy guard left as five broken lines.
 */
const nextWordDidNotFit = (
  previous: BuildingLine,
  line: VisualLine,
  cell: { usefulRight: number; width: number; pitch: number },
): boolean => {
  const upper = previous.lastVisualText.trim();
  const lower = line.text.trim();
  const gap = previous.endMiddle - line.middle;
  return (
    cell.width > 0 &&
    /\s/u.test(upper) &&
    line.firstWordWidth > 0 &&
    previous.fontSize > 0 &&
    line.size > 0 &&
    Math.abs(previous.fontSize - line.size) <= WRAP_SIZE_SPREAD_PT &&
    gap / line.size <= PARAGRAPH_BREAK_GAP_RATIO &&
    sitsAtThePitch(previous, line, cell.pitch) &&
    readMarker(lower) === undefined &&
    !isNumberAlone(upper) &&
    !isNumberAlone(lower) &&
    !/^\d/u.test(lower) &&
    !wordWouldHaveFitted(previous.right, line.firstWordWidth, cell.usefulRight, previous.fontSize)
  );
};

/** The lower line sits at most `WRAP_PITCH_SPREAD_EM` further below the upper one than the cell's own line pitch: a wrap
 *  does, a paragraph Word sets a space after does not. The room's reading asks it always (`nextWordDidNotFit`).
 *  The FILL's reading asks it only when the upper line ends a sentence (`endsSentence`): a filled line ending its
 *  paragraph (10-lpc p37, « …2029 and beyond. » at 85.5 % of a framed box, then « We will commission… » 0.68 em further
 *  below than the box's pitch, 17/12/2026) was joined by the fill alone. Two readings, because the pitch alone is no
 *  measure in every cell: it is the SMALLEST step between visual lines, and a subscript or a raised call makes it a few
 *  points (48-Programme p5, « N2 »): asked alone, it broke wraps in mid-sentence (« l'atmosphère » / « primitive »).
 *  A line of no measurable size says nothing against a wrap. Accepted cost: in a cell whose pitch a subscript shrank, a
 *  filled line ending a sentence in mid-paragraph is followed by a line break (visible, no word moves). */
const sitsAtThePitch = (previous: BuildingLine, line: VisualLine, pitch: number): boolean =>
  line.size <= 0 ||
  ((previous.endMiddle - line.middle - pitch) / line.size <= WRAP_PITCH_SPREAD_EM &&
    !endsWithSpaceAfter(previous, line, pitch));
/** A SENTENCE END FOLLOWED BY A SPACE AFTER IT (48-Programme p17 and p19, review of 17/12/2026): « …u(0) et n. » then
 *  « Produire… » 2.16 pt further below than the cell's pitch (0.20 em), « …artificielle. » then « Utiliser… » 3.0 pt
 *  (0.27 em), both under `WRAP_PITCH_SPREAD_EM`: Word's small space after a paragraph, and the next words did not fit, so
 *  the room joined two paragraphs. Two readings: the upper line ends a sentence, and the lower one sits further than the
 *  coordinate noise (`SAME_LINE_PT`) below the pitch — a wrap sits AT the pitch (within 0.1 em on the specimen pages of
 *  15/12/2026). */
const endsWithSpaceAfter = (previous: BuildingLine, line: VisualLine, pitch: number): boolean =>
  endsSentence(previous.lastVisualText) && previous.endMiddle - line.middle - pitch > SAME_LINE_PT;
const fillWrapHolds = (previous: BuildingLine, line: VisualLine, pitch: number): boolean =>
  !endsSentence(previous.lastVisualText) || sitsAtThePitch(previous, line, pitch);

/** The smallest step between two consecutive visual lines that both carry a measurable size; `Infinity` when none. */
const linePitchOf = (lines: readonly VisualLine[]): number => {
  let pitch = Infinity;
  for (let index = 1; index < lines.length; index++) {
    const upper = lines[index - 1]!;
    const lower = lines[index]!;
    if (upper.size > 0 && lower.size > 0) pitch = Math.min(pitch, upper.middle - lower.middle);
  }
  return pitch;
};

/** The lines opening on a dash that ANOTHER line of the cell opens on, at the same x: the items of a dashed list,
 *  never the wrap of the line above (family `lists/dashed-items.ts`, 17/12/2026). 48-Programme p10: a dashed item
 *  filling its cell, and the next dashed item under it at the dashes' x (73.7 pt), was joined to it as its wrap; p14
 *  the same. The FIRST item too (18/12/2026, p12: « … sous les contraintes suivantes : » then « - l’intensité totale
 *  sortant… », joined to the sentence while the two items under it made the list). A dash once in the cell is no list: a
 *  wrap may open on one. */
const dashItemsOf = (lines: readonly VisualLine[]): ReadonlySet<VisualLine> => {
  const dashed = lines
    .flatMap((line) => {
      const dash = readDashItem(line.text)?.dash;
      return dash === undefined ? [] : [{ line, dash }];
    })
    .sort((a, b) => (a.dash === b.dash ? a.line.start - b.line.start : a.dash < b.dash ? -1 : 1));
  const items = new Set<VisualLine>();
  for (let index = 1; index < dashed.length; index++) {
    const [one, other] = [dashed[index - 1]!, dashed[index]!];
    if (one.dash !== other.dash || other.line.start - one.line.start > SAME_LINE_PT) continue;
    items.add(one.line).add(other.line);
  }
  return items;
};

/** One visual line of a cell (its glyphs, left to right) with its measures; `width` is the cell's. */
const visualLineOf = (line: Fragment[], width: number): VisualLine => {
  const firstGlyph = line[0]!;
  const lastGlyph = line[line.length - 1]!;
  const span = lastGlyph.x + lastGlyph.width - firstGlyph.x;
  return {
    text: joinGlyphs(line),
    start: firstGlyph.x,
    end: lastGlyph.x + lastGlyph.width,
    middle: firstGlyph.y + firstGlyph.height / 2,
    size: findDominantTextSize(line, SIZE_STEP_PT) ?? 0,
    firstWordWidth: measureFirstWordWidth(line),
    fragments: line,
    raised: raisedCallsOf(line),
    // A cell of zero or negative width cannot say whether a line "fills": `fill: 0` makes it read as a true break, so
    // the lines stay apart. Never join by default: joining wrongly glues two data, separating wrongly adds a visible
    // break.
    fill: width > 0 ? span / width : 0,
  };
};

/**
 * The glyphs of a cell → its logical lines, in reading order.
 *
 * Pure: no I/O, no clock, no randomness. Never mutates its input.
 */
export function recomposeCellText(
  fragments: readonly Fragment[],
  bounds: CellBounds,
  /** The document's dominant body size, in points. Absent ⇒ absolute fallback. */
  bodyTextSize?: number,
  /** The table's padding and the document's words, for a word cut without a hyphen (`isCutWord`). Absent, never joined. */
  cutWords?: CutWordReading,
): CellLine[] {
  const indentTolerance =
    bodyTextSize !== undefined && bodyTextSize > 0 ? INDENT_TOLERANCE_RATIO * bodyTextSize : INDENT_TOLERANCE_FALLBACK;
  const width = bounds.right - bounds.left;
  // A WORD GAP WITH NO SPACE GLYPH IS WRITTEN AS A SPACE (`joinGlyphs`). A form that paints « Mesto: » and its value
  // with no space glyph would publish « Mesto:BEOGRAD », and a Google Docs export, which draws no space glyph in
  // justified text, glued about 30 word pairs in its form cells (« thesame », « maybe », « anew »). The page flow
  // writes the space (`extractor/glyph-runs.ts`, `WORD_GAP_EM`), and so do the cells.
  // The discriminant: over 481 372 glyph pairs of French and English documents, a gap over 0.1 em with no blank glyph
  // splits 48 pairs another reader keeps together and glues none; those 48 are letter-spaced titles and figures spread
  // one by one, where EVERY glyph is followed by a gap (plus 7 not examined one by one), and a run of three one-glyph
  // tokens in a row is what `joinGlyphs` refuses to cut.
  // A footnote call is raised over the line it belongs to, so it falls in a visual line of its own; in a cell merged
  // across columns the calls of several columns, at the end of their own words, would be read as ONE line and joined
  // at the end of the line above (« data held by 345 HMCTS »). The page flow's rule (`superscript/reseat.ts`, same two
  // readings, same constants) hangs each back on the line below it.
  const height = (glyph: Fragment): number => glyph.height;
  const grouped = groupByBaseline(
    fragments.filter((glyph) => glyph.text.length > 0),
    SAME_LINE_PT,
  );
  const visualLines: VisualLine[] = reseatListMarkers(
    reseatSuperscripts(grouped, height, CELL_RESEAT),
    height,
    CELL_MARKER_RESEAT,
  )
    .map((group) => [...group].sort((a, b) => a.x - b.x))
    .map((line) => visualLineOf(line, width))
    .filter((line) => line.text.length > 0);
  if (visualLines.length === 0) return [];

  // THE DEPTH IS BINARY, AND THAT IS DELIBERATE.
  //
  // One abscissa per level would fabricate a hierarchy that the document does not declare. Measured on the real case:
  // the lines of a cell start at `29.5`, `79.6` and `89.4`, three distinct abscissae but only TWO groups, `{29.5}` and
  // `{79–89}`. The teacher's name is indented LESS than the subject it accompanies: within a group, the abscissae are
  // not ordered by depth. Counting the abscissae would have given three levels, one of which does not exist.
  //
  // So the only fact the geometry establishes without ambiguity is recorded: does this line start at the cell's
  // margin, or indented? The rest (how many levels, which contains which) is an interpretation, not made here.
  const shallowest = computeMinimum(clusterPositions(visualLines.map((line) => line.start)), (position) => position);
  const measureDepth = (start: number): number => (Math.abs(start - shallowest) <= indentTolerance ? 0 : 1);

  // THE DEGENERACY GUARD: when the threshold no longer discriminates, it no longer decides.
  //
  // Measured on a real bulletin: two columns are 18.6 pt wide. `"13,83"` fills more than 85 % there, `"6,59"` does
  // not: three distinct values JOINED into a single paragraph in one column, and correctly separated in its neighbour,
  // for the sole reason that one digit less fitted there. The cell width is the variable that tips the threshold, and
  // it is what makes it fragile.
  //
  // WHAT THIS GUARD REALLY IS, and it is not one more heuristic: in a column barely wider than its content, a line
  // wrap and two distinct values are GEOMETRICALLY INDISTINGUISHABLE. No refinement of the threshold separates them.
  // The guard does not improve the discriminant: it notes that it is not defined here, and refuses to decide on a
  // signal that says nothing.
  //
  // ITS RESERVE IS A CHOICE, NOT AN UNSEEN CASE: a text each of whose lines would end exactly at the end of the cell
  // offers no asymmetry, and is therefore cut into separate lines. Rare, but possible: ugly and visible rather than
  // wrong and invisible.
  //
  // FROM TWO LINES ONLY: with a single one, there is no junction to decide, and "all of them fill" would say nothing.
  const hasNoAsymmetry = visualLines.length >= 2 && visualLines.every((line) => line.fill >= WRAP_FILL_RATIO);
  const opensWrap = (line: VisualLine): boolean => !hasNoAsymmetry && line.fill >= WRAP_FILL_RATIO;
  // The edge the text could have reached: the drawn edge less the table's measured padding. Unmeasured, the drawn edge
  // alone: more room, so fewer joins — the biased error is the visible break.
  // The cell's own line pitch: the smallest step between two consecutive measurable visual lines (a wrap sits one pitch
  // below the line it continues). Infinite with fewer than two such lines: no pitch, no spread to compare.
  const room = { usefulRight: bounds.right - (cutWords?.padding ?? 0), width, pitch: linePitchOf(visualLines) };

  const dashItems = dashItemsOf(visualLines);
  const logicalLines: BuildingLine[] = [];
  for (const line of visualLines) {
    const previous = logicalLines[logicalLines.length - 1];
    // A junction is decided on the PRECEDING line: it is the one that fills the cell, so it is the one that announces
    // that the text continues.
    const isCut = previous !== undefined && isCutWord(previous, line, width, cutWords);
    // A bullet opening the line never continues a sentence: a filled line above it is not its wrap (10-lpc p36,
    // « our work involves: • carrying out… »). The bullet glyphs only (`./rules.ts#BULLET`), never a dash.
    // A line with no ink is the document's own empty paragraph: it never continues the line above, filled or not (10-pco
    // p7, the blank lines between the responsibilities of one stakeholder).
    const isWrap =
      previous !== undefined &&
      line.text.trim().length > 0 &&
      !BULLET.test(line.text) &&
      !dashItems.has(line) &&
      ((previous.pendingWrap && fillWrapHolds(previous, line, room.pitch)) || nextWordDidNotFit(previous, line, room));
    if (previous !== undefined && (isWrap || isCut)) {
      joinWrappedLine(previous, line, opensWrap(line), isCut ? "" : wrapSeparator(previous.lastVisualText, line.text));
      continue;
    }
    logicalLines.push({
      text: line.text,
      depth: measureDepth(line.start),
      middle: line.middle,
      endMiddle: line.middle,
      left: line.start,
      right: line.end,
      widest: line.end,
      fontSize: line.size,
      startFontSize: line.size,
      firstWordWidth: line.firstWordWidth,
      fragments: line.fragments,
      ...(line.raised.size > 0 ? { raised: line.raised } : {}),
      pendingWrap: opensWrap(line),
      lastVisualText: line.text,
      lastVisualStart: line.start,
    });
  }

  return logicalLines.map(toCellLine);
}

/** The output line of a logical line under construction: its building state (`pendingWrap`, `lastVisualText`) is not
 *  an output field. */
const toCellLine = ({
  text,
  depth,
  middle,
  endMiddle,
  left,
  right,
  widest,
  fontSize,
  startFontSize,
  firstWordWidth,
  fragments,
  raised,
}: BuildingLine): CellLine => ({
  text,
  depth,
  middle,
  endMiddle,
  left,
  right,
  widest,
  fontSize,
  startFontSize,
  firstWordWidth,
  ...(fragments !== undefined ? { fragments } : {}),
  ...(raised !== undefined ? { raised } : {}),
});
