/** A TABLE READ BY THE COORDINATES OF ITS TEXT (owner's rule, 08/12/2026: ignore the drawn rules, draw our own lines).
 *  No rule is read and no figure is recognised: only where the text stands.
 *  1. A COLUMN SEPARATOR is a stretch of x that no text covers on almost every line (`CROSSING_SHARE`), at least as wide
 *     as a gutter (`./rules.ts#MIN_WIDTH_EM`). A text goes to the column it overlaps most.
 *  2. A ROW opens on a line with text in two columns or more. A line with text in one column stays in the row above; the
 *     lines above the first row are no part of the table (a title).
 *  3. Where a cell is SEEN to go on alone over several lines, the whites are of two kinds, between lines and between
 *     rows (`TWO_KINDS_RATIO`), and only the tall ones open a row.
 *  3 bis. A row that opens after a line white RISES TO THE PARAGRAPH WHITE above it, never above the row before: a
 *     label set by the last lines of its cell (a CV's « Résultats » beside the last line of its paragraph took that line
 *     alone, « …le déploiement de | l'agilité… »). A paragraph white is `TWO_KINDS_RATIO` times the median white, and at
 *     least `PARAGRAPH_WHITE_EM`.
 *  3 ter. A line ALONE IN THE FIRST COLUMN after a paragraph white opens a row; a row whose lines are all alone in the
 *     first column is LONE, no part of the table (`CoordinateTable.lone`): a section title or a caption between two
 *     tables (report 55 p26: « Section 2: Informal requests » sat in the cell of the « Total » above it). A line alone
 *     in another column opens nothing: the second paragraph of a cell.
 *  4. A row opens with one line in each column. Two lines of one column there: no table (a text on its own line spacing
 *     beside another has rows by chance).
 *  5. A column with no text is none; two neighbouring columns never filled in one row, one standing over the other,
 *     are one (a header a little to the side of its figures).
 *  1 bis. A separator is NO SPACE BETWEEN WORDS: on at least one line with text right next to it on both sides, its
 *     white reaches `WORD_SPACE_EM`. Otherwise the lines crossing it (rule 1) left a stretch that the others show as
 *     word spaces lined up by chance (a CV's « Modernisation des | technologies web », a booklet's justified lines).
 *  6. The two sides of every separator SHARE THEIR LINES: of the lines of the side that has fewer, `SHARED_LINES` stand
 *     on a line of the other side. Otherwise the texts are side by side, each on its own lines, and no table: a
 *     catalogue's two columns of lots, the axis labels of a chart beside its bars.
 *  7. IN A TABLE WITH RULES, THE ROWS GO BY THE RULES AND THE NEIGHBOURS (owner's reading, 09/12/2026), in place of rules
 *     3 to 3 ter. A RULE is a line the PDF draws across the whole text (given by the caller); no row passes over one. A
 *     LINE OF FIGURES (every text outside the first column a figure, `FIGURE_PIECE`) opens a row. A line without figures
 *     goes with the line right under it, in the same stretch between rules, when a text of one LINES UP with a text of
 *     the other in the same column (`SAME_EDGE_PT`): same left edge in the first column, a column of labels set from the
 *     left; same left or right edge in another. A wrapped label, a header on two lines, a « 31 March » over its year go
 *     together; a group label over its indented lines opens a row of its own. A row
 *     alone in the first column, in a stretch between rules that holds no line of figures, is LONE (report 55 p26: a
 *     title and its caption between two tables). It applies from two lines of figures and one rule across the table
 *     (report 17 p8: the lines of figures of a group were one cell, « 8 508 11 425 8 944 »).
 *  7 bis. A line alone in the first column also goes with the line under it when it was WRAPPED there: set after it,
 *     the first word of the line under would have run into the next column's text (report 17 p15: a label's second line
 *     starts 4.9 pt right of its first, and was a row of its own). No threshold, a word fits or does not. Measured on
 *     the 117 documents (09/12/2026), among the lines that do not line up: that word would end 5.0 pt past the next
 *     column's text for the one wrapped label, 44.5 to 323.8 pt short of it for the eight group labels over their
 *     lines. The bias, chosen: a group label that fills its column takes the first line of its group; a label wrapped
 *     well short of the next column's text stays apart, as before.
 *  Measured then not taken (09/12/2026), rule 7 bis: the indent of the line under, 4.9 pt for the wrapped label, 14.3
 *  and 19.3 for the lines of a group. It asks for a threshold, and the table next to that label indents its lines by
 *  6.8 pt.
 *  Tried then dropped (08/12/2026): a row for every line with text in two columns, whatever the whites (a borderless
 *  register whose cells run over three lines: nine rows for seven); the two kinds of whites everywhere (an invoice whose
 *  blocks stand further apart than its lines: three rows for twelve).
 *  Written limits: a header cell across two columns closes the white between them (a caption beside the years of a
 *  figures table); a header on three lines is three rows.
 *  Decides: the cuts, the rows, where the table starts. NOT here: the zones (`columns/pdf-zone-tree.ts`), the reading.
 *  PURE: no I/O, no clock, no randomness.
 *  Called by: the row zones (`rows/pdf-row-zones.ts`), through `../index.ts`. */

import { computeMaximum, computeMinimum } from "../../util";
import { firstIndexAtLeast } from "../../util";
import { MIN_WIDTH_EM } from "./rules";
import type { PlacedText as ColumnText } from "./coordinate-text";

/** A text of a table; `text`, what it says, is only read to tell a figure (rule 7). */
export interface TableText extends ColumnText {
  text?: string;
}

/** A table found in some text. */
export interface CoordinateTable {
  /** Where the table starts, under the lines that stand above its first row; absent: with its first text. */
  top?: number;
  /** The x of each column separator, left to right. */
  cuts: number[];
  /** The heights where a row opens under the first one, top first. */
  splits: number[];
  /** The rows (0 = the first) that are no part of the table (rule 3 ter), in order; absent when none. */
  lone?: number[];
  /** The rows were read by the rules the PDF draws (rule 7): a table the PDF draws, published as a table
   *  (`rows/pdf-row-forms.ts`); absent: rows read by the coordinates of the text alone. */
  ruled?: true;
}

/** Starting values to calibrate, those of the drawings of 08/12/2026 (an invoice, a register, two pages of figures):
 *   `COORDINATE_SAME_LINE_PT` 2  two baselines this close are one line; the coordinate table's own, wider than the
 *                              tables' `SAME_LINE_PT` (1 pt, `../rules.ts`)
 *   `CROSSING_SHARE`      0.2  the share of the lines that may run over a separator (a caption, a total's label)
 *   `MIN_CROSSED_LINES`   5    under this many lines, none may
 *   `SHARED_LINES`        0.5  measured on 173 zones of 117 documents: the figures tables, an invoice, a register,
 *                              a CV's years 57 to 100 %; a catalogue's two columns 33 and 40 %, a chart 0 %
 *   `TWO_KINDS_RATIO`     2    the tallest row white is this many times the thinnest: two kinds (the register: 2 pt
 *                              between lines, 14 to 18 pt between rows)
 *   `WORD_SPACE_EM`       0.9  measured on the 99 separators of the tables of 117 documents (08/12/2026), the widest
 *                              white of each: word spaces 0.30 to 0.84 (two CVs, a booklet), list markers before their
 *                              text 1.00 to 1.17, tables 1.60 and more. A thin gap, the middle of it
 *   `PARAGRAPH_WHITE_EM`  0.5  half a line empty: line whites 0.11 (two addresses) and 0.19 (a CV) font size, the CV's
 *                              paragraph whites 1.7
 *   `SAME_EDGE_PT`        1    two edges this close line up: the cells of report 17 p8 and 55 p26 agree to 0.1 pt, their
 *                              indented lines stand 14.3 pt and more aside (09/12/2026) */
const COORDINATE_SAME_LINE_PT = 2;
const CROSSING_SHARE = 0.2;
const MIN_CROSSED_LINES = 5;
const SHARED_LINES = 0.5;
const TWO_KINDS_RATIO = 2;
const WORD_SPACE_EM = 0.9;
const PARAGRAPH_WHITE_EM = 0.5;
const SAME_EDGE_PT = 1;
/** A piece of a figure: digits, their separators, a sign, a currency or a percent; a dash alone is a nil. Closed, on the
 *  model of `tables/render/pdf-cell-paragraphs.ts#NUMBER_ALONE`, but by piece: a PDF draws « 9 885 $ » as three. */
// eslint-disable-next-line sonarjs/super-linear-regex -- judged safe: one character class, anchored
const FIGURE_PIECE = /^[\s\d.,%$€£¥()+\-−–—]+$/u;
const FIGURE_MARK = /[\d\-−–—]/u;
/** Under this many lines of figures, rule 7 does not apply. */
const MIN_FIGURE_LINES = 2;

interface Line {
  baseline: number;
  top: number;
  bottom: number;
  texts: TableText[];
}

/** The texts as lines, top first. */
function linesOf(texts: readonly TableText[]): Line[] {
  const lines: Line[] = [];
  for (const text of [...texts].sort((a, b) => b.baseline - a.baseline)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.baseline - text.baseline <= COORDINATE_SAME_LINE_PT) {
      last.texts.push(text);
      last.top = Math.max(last.top, text.yMax);
      last.bottom = Math.min(last.bottom, text.yMin);
    } else lines.push({ baseline: text.baseline, top: text.yMax, bottom: text.yMin, texts: [text] });
  }
  return lines;
}

/** Where each line's text starts (+1) and stops (-1), texts that touch taken as one, sorted by x. */
function coverEvents(lines: readonly Line[]): [x: number, delta: number][] {
  const events: [number, number][] = [];
  for (const line of lines) {
    let end = Number.NEGATIVE_INFINITY;
    for (const text of [...line.texts].sort((a, b) => a.xMin - b.xMin)) {
      if (text.xMin > end) {
        if (end !== Number.NEGATIVE_INFINITY) events.push([end, -1]);
        events.push([text.xMin, 1]);
      }
      end = Math.max(end, text.xMax);
    }
    if (end !== Number.NEGATIVE_INFINITY) events.push([end, -1]);
  }
  return events.sort((a, b) => a[0] - b[0]);
}

/** The column separators (rule 1): one walk over the starts and stops, a separator in the middle of each stretch that
 *  at most `allowed` lines cover.
 *  Written limit (16/12/2026): a white narrower than `MIN_WIDTH_EM` is no separator, so a notes column set close to its
 *  figures merges into them: 17-fr p10, « État des engagements de financement », the note « 7 » and « Note(s) » end at
 *  341.4 pt, the total « 21 714 $ » starts at 344.6 pt, 3.2 pt of white at 10 pt (« Note(s) 2024 », « 7 18 500 » in one
 *  cell; every word kept). Its English twin (05 p10) has 5.7 pt and keeps its column. One page is no population to
 *  move the value. */
function separatorsOf(lines: readonly Line[], emPt: number): number[] {
  const allowed = lines.length >= MIN_CROSSED_LINES ? Math.max(1, Math.floor(CROSSING_SHARE * lines.length)) : 0;
  const events = coverEvents(lines);
  const separators: number[] = [];
  let covering = 0;
  let open: number | undefined;
  const close = (x: number): void => {
    if (open !== undefined && x - open >= MIN_WIDTH_EM * emPt) separators.push((open + x) / 2);
    open = undefined;
  };
  for (let index = 0; index < events.length; index += 1) {
    covering += events[index]![1];
    const x = events[index]![0];
    if (index + 1 < events.length && events[index + 1]![0] === x) continue;
    if (covering > allowed) close(x);
    else open ??= x;
  }
  if (events.length > 0) close(events[events.length - 1]![0]);
  return separators;
}

/** Whether a separator is more than spaces between words (rule 1 bis): the widest white it shows on a line with text
 *  right next to it on both sides, in the font size of the text on its left. No such line: it is kept. */
function isBeyondWordSpaces(lines: readonly Line[], separator: number): boolean {
  let widest: number | undefined;
  for (const line of lines) {
    const centre = (text: ColumnText): number => (text.xMin + text.xMax) / 2;
    let left: ColumnText | undefined;
    let right: ColumnText | undefined;
    for (const text of line.texts) {
      if (centre(text) < separator) {
        if (left === undefined || text.xMax > left.xMax) left = text;
      } else if (right === undefined || text.xMin < right.xMin) right = text;
    }
    if (left === undefined || right === undefined) continue;
    const white = (right.xMin - left.xMax) / left.fontSize;
    widest = Math.max(widest ?? white, white);
  }
  return widest === undefined || widest >= WORD_SPACE_EM;
}

/** Whether a cut drawn elsewhere (a zone's, `rows/pdf-row-zones.ts`) only passes between words of some texts
 *  (rule 1 bis). */
export function isWordSpaceCut(texts: readonly ColumnText[], cut: number): boolean {
  return !isBeyondWordSpaces(linesOf(texts), cut);
}

/** The column a text stands in: the one it overlaps most. */
function columnOf(separators: readonly number[], text: ColumnText): number {
  let best = 0;
  let most = Number.NEGATIVE_INFINITY;
  for (let column = 0; column <= separators.length; column += 1) {
    const left = separators[column - 1] ?? Number.NEGATIVE_INFINITY;
    const right = separators[column] ?? Number.POSITIVE_INFINITY;
    const overlap = Math.min(text.xMax, right) - Math.max(text.xMin, left);
    if (overlap > most) {
      most = overlap;
      best = column;
    }
  }
  return best;
}

/** Whether the two sides of every separator share their lines (rule 6). */
function sidesShareLines(lines: readonly Line[], separators: readonly number[]): boolean {
  const columns = lines.map((line) => line.texts.map((text) => columnOf(separators, text)));
  return separators.every((_, separator) => {
    let left = 0;
    let right = 0;
    let both = 0;
    for (const line of columns) {
      const isLeft = line.some((column) => column <= separator);
      const isRight = line.some((column) => column > separator);
      if (isLeft) left += 1;
      if (isRight) right += 1;
      if (isLeft && isRight) both += 1;
    }
    return both >= SHARED_LINES * Math.min(left, right);
  });
}

/** The lines between two whites that cross the whole text, top first: lines whose heights overlap are one band. Boxes
 *  that only TOUCH do not overlap (16/12/2026): a leading equal to the font size sets a line's top exactly on the
 *  floor of the line above (`05-canada` p10: « Revenue » and the line under it, both at 313.9388 in 9.96 pt type), and
 *  the band of two lines in one column refused the statement (rules 4 and 7).
 *  Tried then dropped the same day: reading rule 7 again line by line when the bands refuse a ruled table. It also
 *  read a chart (`06-sshrcs` p79: labels overlapping by 0.89 to 13.5 pt, gridlines as rules, percentages as figures)
 *  as three tables of axis labels, and split its heading. */
function bandsOf(lines: readonly Line[]): Line[][] {
  const bands: Line[][] = [];
  let floor = Number.POSITIVE_INFINITY;
  for (const line of [...lines].sort((a, b) => b.top - a.top)) {
    if (bands.length === 0 || line.top <= floor) {
      bands.push([line]);
      floor = line.bottom;
    } else {
      bands[bands.length - 1]!.push(line);
      floor = Math.min(floor, line.bottom);
    }
  }
  return bands;
}

/** A band as the rows read it. */
interface Band {
  top: number;
  bottom: number;
  /** The columns that hold text, and whether one holds two lines. */
  columns: Set<number>;
  hasTwoLines: boolean;
}

function bandOf(lines: readonly Line[], separators: readonly number[]): Band {
  const columns = new Set<number>();
  let hasTwoLines = false;
  for (const line of lines) {
    const mine = new Set(line.texts.map((text) => columnOf(separators, text)));
    for (const column of mine) {
      if (columns.has(column)) hasTwoLines = true;
      columns.add(column);
    }
  }
  return {
    top: computeMaximum(lines, (line) => line.top),
    bottom: computeMinimum(lines, (line) => line.bottom),
    columns,
    hasTwoLines,
  };
}

/** The least white that opens a row (rule 3): none unless a cell goes on alone under the first row and the whites are
 *  of two kinds. */
function leastRowWhite(bands: readonly Band[], whites: readonly number[], first: number): number {
  if (!bands.some((band, index) => index > first && band.columns.size === 1)) return 0;
  const faced = whites.filter((_, index) => index > first && bands[index]!.columns.size >= 2).sort((a, b) => a - b);
  if (faced.length === 0) return 0;
  const thinnest = faced[0]!;
  const tallest = faced[faced.length - 1]!;
  return tallest >= TWO_KINDS_RATIO * thinnest ? (thinnest + tallest) / 2 : 0;
}

/** The least paragraph white under the first row (rules 3 bis and 3 ter); undefined when no white is positive. */
function paragraphWhite(whites: readonly number[], first: number, emPt: number): number | undefined {
  const positive = whites
    .slice(first + 1)
    .filter((white) => white > 0)
    .sort((a, b) => a - b);
  if (positive.length === 0) return undefined;
  // At least half a line empty: two addresses side by side, their baselines half a point apart, have line whites of
  // 0.5 and 1.1 pt, and twice the median alone made the second a paragraph white.
  return Math.max(TWO_KINDS_RATIO * positive[positive.length >> 1]!, PARAGRAPH_WHITE_EM * emPt);
}

/** The rows raised to the paragraph white above them (rule 3 bis): from each row's band up to the row before, the
 *  nearest band under a paragraph white, when the row's own white is a line white. */
function raisedToParagraphs(starts: readonly number[], whites: readonly number[], paragraph: number): number[] {
  return starts.map((start, row) => {
    if (row === 0 || whites[start]! >= paragraph) return start;
    for (let index = start - 1; index > starts[row - 1]!; index -= 1) if (whites[index]! >= paragraph) return index;
    return start;
  });
}

/** The rows opened by a line alone in the first column after a paragraph white, and which rows are lone (rule 3 ter). */
function withLoneRows(
  starts: readonly number[],
  bands: readonly Band[],
  whites: readonly number[],
  paragraph: number,
): { starts: number[]; lone: number[] } {
  // The first column holding text: a stretch left of every line (a title set a little to the left) may make an empty
  // column 0 (report 55 p26).
  const firstColumn = computeMinimum(
    bands.flatMap((band) => [...band.columns]),
    (value) => value,
  );
  const isFirstColumnOnly = (band: Band): boolean => band.columns.size === 1 && band.columns.has(firstColumn);
  const opened = new Set(starts);
  for (let index = starts[0]! + 1; index < bands.length; index += 1)
    if (isFirstColumnOnly(bands[index]!) && whites[index]! >= paragraph) opened.add(index);
  const all = [...opened].sort((a, b) => a - b);
  const lone = all.flatMap((start, row) =>
    bands.slice(start, all[row + 1] ?? bands.length).every(isFirstColumnOnly) ? [row] : [],
  );
  return { starts: all, lone };
}

/** What rule 7 reads of a table: its lines by band, its separators and the heights of its rules. */
interface Ruled {
  grouped: readonly Line[][];
  separators: readonly number[];
  rules: readonly number[];
}

/** Whether a band is a line of figures (rule 7): every text outside the first column a figure, one at least. */
function isFigureBand(lines: readonly Line[], ruled: Ruled, firstColumn: number): boolean {
  const values = lines.flatMap((line) => line.texts).filter((text) => columnOf(ruled.separators, text) !== firstColumn);
  return (
    values.length > 0 &&
    values.every((text) => text.text !== undefined && FIGURE_PIECE.test(text.text)) &&
    values.some((text) => FIGURE_MARK.test(text.text!))
  );
}

/** Whether a text of one band lines up with a text of the other in the same column (rule 7): by the left edge in the
 *  first column (an indented label whose end falls under a wrapped label's end is no continuation), by either edge in
 *  another. */
function linesUp(
  above: readonly Line[],
  under: readonly Line[],
  separators: readonly number[],
  firstColumn: number,
): boolean {
  const texts = (lines: readonly Line[]): TableText[] => lines.flatMap((line) => line.texts);
  return texts(above).some((a) =>
    texts(under).some((b) => {
      const column = columnOf(separators, a);
      if (column !== columnOf(separators, b)) return false;
      const isLeft = Math.abs(a.xMin - b.xMin) <= SAME_EDGE_PT;
      return isLeft || (column !== firstColumn && Math.abs(a.xMax - b.xMax) <= SAME_EDGE_PT);
    }),
  );
}

/** The width of the first word of a text: its share of the characters, the texts carrying no width by glyph. */
function firstWordWidth(text: TableText): number {
  const words = text.text ?? "";
  const first = words.trim().split(/\s/u)[0]!;
  return words.length === 0 ? 0 : ((text.xMax - text.xMin) * first.length) / words.length;
}

/** Whether a line alone in the first column was WRAPPED before the line under it (rule 7 bis): set after it, the first
 *  word of that line would have run past `nextColumn`, where the text of the next column starts. */
function isWrappedBefore(above: readonly Line[], under: readonly Line[], nextColumn: number): boolean {
  const firstColumn = (text: TableText): boolean => text.xMax <= nextColumn;
  const label = above.flatMap((line) => line.texts);
  const next = under.flatMap((line) => line.texts).reduce((a, b) => (b.xMin < a.xMin ? b : a));
  if (!label.every(firstColumn) || !firstColumn(next)) return false;
  return computeMaximum(label, (text) => text.xMax) + firstWordWidth(next) > nextColumn;
}

/** The rows of a table with rules (rule 7), from its first row; undefined when the rule does not apply. */
function ruledRowStarts(
  bands: readonly Band[],
  ruled: Ruled,
  first: number,
): { starts: number[]; lone: number[] } | undefined {
  const firstColumn = computeMinimum(
    bands.flatMap((band) => [...band.columns]),
    (value) => value,
  );
  const figures = ruled.grouped.map((lines, index) => index >= first && isFigureBand(lines, ruled, firstColumn));
  const baseline = (index: number): number => computeMinimum(ruled.grouped[index]!, (line) => line.baseline);
  // The rules above each band, counted once through the sorted rules.
  const sortedRules = [...ruled.rules].sort((a, b) => a - b);
  const stretches = ruled.grouped.map((_, index) => {
    let below = firstIndexAtLeast(sortedRules, baseline(index), (rule) => rule);
    while (sortedRules[below] === baseline(index)) below += 1;
    return sortedRules.length - below;
  });
  const stretch = (index: number): number => stretches[index]!;
  const last = bands.length - 1;
  const isRuled = ruled.rules.some((rule) => rule < baseline(first) && rule > baseline(last));
  if (!isRuled || figures.filter(Boolean).length < MIN_FIGURE_LINES) return undefined;
  const starts: number[] = [];
  // Where the text right of the first column starts.
  const nextColumn = computeMinimum(
    ruled.grouped
      .slice(first)
      .flatMap((lines) => lines.flatMap((line) => line.texts))
      .filter((text) => columnOf(ruled.separators, text) !== firstColumn),
    (text) => text.xMin,
  );
  for (let index = first; index <= last; index += 1) {
    if (bands[index]!.hasTwoLines) return undefined;
    const [above, under] = [ruled.grouped[index - 1]!, ruled.grouped[index]!];
    const joins =
      index > first &&
      stretch(index) === stretch(index - 1) &&
      !figures[index - 1]! &&
      (linesUp(above, under, ruled.separators, firstColumn) || isWrappedBefore(above, under, nextColumn));
    if (!joins) starts.push(index);
  }
  const withFigures = new Set(figures.flatMap((isFigure, index) => (isFigure ? [stretch(index)] : [])));
  const isFirstColumnOnly = (band: Band): boolean => band.columns.size === 1 && band.columns.has(firstColumn);
  const lone = starts.flatMap((start, row) => {
    const span = bands.slice(start, starts[row + 1] ?? bands.length);
    return span.every(isFirstColumnOnly) && !withFigures.has(stretch(start)) ? [row] : [];
  });
  return { starts, lone };
}

/** The rows (rules 2 to 4): the index of the band each one opens on, and the lone rows; undefined for no table. */
function rowStarts(
  bands: readonly Band[],
  whites: readonly number[],
  emPt: number,
  ruled: Ruled,
): { starts: number[]; lone: number[]; ruled?: true } | undefined {
  const first = bands.findIndex((band) => band.columns.size >= 2);
  if (first === -1) return undefined;
  const byRules = ruledRowStarts(bands, ruled, first);
  if (byRules !== undefined) return { ...byRules, ruled: true };
  const least = leastRowWhite(bands, whites, first);
  const starts: number[] = [];
  for (let index = first; index < bands.length; index += 1) {
    const band = bands[index]!;
    if (band.columns.size < 2 || (index > first && whites[index]! < least)) continue;
    if (band.hasTwoLines) return undefined;
    starts.push(index);
  }
  if (starts.length === 0) return { starts, lone: [] };
  const paragraph = paragraphWhite(whites, starts[0]!, emPt);
  if (paragraph === undefined) return { starts, lone: [] };
  return withLoneRows(raisedToParagraphs(starts, whites, paragraph), bands, whites, paragraph);
}

/** The separators that stand between two real columns (rule 5). `filled[row]` holds the columns with text in a row;
 *  `extents[column]` the x a column's text spans, undefined for an empty one. */
function keptSeparators(
  separators: readonly number[],
  filled: readonly Set<number>[],
  extents: readonly ([number, number] | undefined)[],
): number[] {
  /** The real columns, left to right: the original columns each holds, and the x its text spans. */
  const columns: { members: number[]; from: number; to: number }[] = [];
  extents.forEach((extent, column) => {
    if (extent !== undefined) columns.push({ members: [column], from: extent[0], to: extent[1] });
  });
  const together = (a: readonly number[], b: readonly number[]): boolean =>
    filled.some((row) => a.some((column) => row.has(column)) && b.some((column) => row.has(column)));
  for (let index = 0; index + 1 < columns.length;) {
    const left = columns[index]!;
    const right = columns[index + 1]!;
    if (together(left.members, right.members) || left.to <= right.from || right.to <= left.from) {
      index += 1;
      continue;
    }
    columns.splice(index, 2, {
      members: [...left.members, ...right.members],
      from: Math.min(left.from, right.from),
      to: Math.max(left.to, right.to),
    });
    index = Math.max(0, index - 1);
  }
  return columns.slice(1).map((column) => separators[column.members[0]! - 1]!);
}

/** Bound against a hostile page: past this many column gaps, no table (each gap is tested against every text, and
 *  0.25-pt text makes a gap of every space: review of 10/12/2026). Starting value: the widest real table seen holds
 *  about twenty columns. */
export const MAX_SEPARATORS = 64;

/** The table some texts stand in, read by their coordinates; undefined when they are no table. `rules`: the heights of
 *  the lines the PDF draws across the whole text (rule 7). */
export function coordinateTable(
  texts: readonly TableText[],
  rules: readonly number[] = [],
): CoordinateTable | undefined {
  if (texts.length === 0) return undefined;
  const lines = linesOf(texts);
  const sizes = texts.map((text) => text.fontSize).sort((a, b) => a - b);
  const emPt = sizes[sizes.length >> 1]!;
  const gaps = separatorsOf(lines, emPt);
  if (gaps.length > MAX_SEPARATORS) return undefined;
  const separators = gaps.filter((separator) => isBeyondWordSpaces(lines, separator));
  if (separators.length === 0) return undefined;
  const grouped = bandsOf(lines);
  const bands = grouped.map((band) => bandOf(band, separators));
  const whites = bands.map((band, index) => (index === 0 ? 0 : bands[index - 1]!.bottom - band.top));
  const rows = rowStarts(bands, whites, emPt, { grouped, separators, rules });
  const starts = rows?.starts;
  const first = starts?.[0];
  if (rows === undefined || starts === undefined || first === undefined) return undefined;
  const filled = starts.map((start, row) => {
    const columns = new Set<number>();
    for (let index = start; index < (starts[row + 1] ?? bands.length); index += 1)
      for (const column of bands[index]!.columns) columns.add(column);
    return columns;
  });
  const extents: ([number, number] | undefined)[] = Array.from({ length: separators.length + 1 }, () => undefined);
  const tableLines = grouped.slice(first).flat();
  for (const line of tableLines)
    for (const text of line.texts) {
      const column = columnOf(separators, text);
      const extent = extents[column];
      extents[column] =
        extent === undefined
          ? [text.xMin, text.xMax]
          : [Math.min(extent[0], text.xMin), Math.max(extent[1], text.xMax)];
    }
  const cuts = keptSeparators(separators, filled, extents);
  if (cuts.length === 0 || !sidesShareLines(tableLines, cuts)) return undefined;
  const middle = (index: number): number => bands[index]!.top + (whites[index] ?? 0) / 2;
  return {
    ...(first > 0 ? { top: middle(first) } : {}),
    cuts,
    splits: starts.slice(1).map(middle),
    ...(rows.lone.length > 0 ? { lone: rows.lone } : {}),
    ...(rows.ruled === true ? { ruled: true as const } : {}),
  };
}
