/** Whether a page in two bands is a TABLE, real text COLUMNS, or neither: the gutter that cuts it, the vertical rhythm
 *  that betrays a table, and the positive proof of prose that has been wrapped.
 *  Not here: the reading order that follows the cut (`reading/pdf-bands.ts`, `./gutter.ts`), nor the grids themselves
 *  (`tables/detect/vector-grid.ts`, `tables/detect/aligned-grid.ts`). */

import type { Fragment } from "doc-ir/internal";
import { findMode } from "../util";
import { findDominantTextSize } from "../layout";
import { MIN_STRADDLING_LINES, PAPER_SHARE, SIZE_STEP_PT } from "./rules";
import { MIN_WIDTH_EM } from "./column-whites";

// Four stages. Stage 0 is `buildGridFromVectorLines` (`tables/detect/vector-grid.ts`), which decides alone when the document
// draws its grid; the other three live here, on geometry only.
//
//   stage 0  vector grid                 -> table, decides alone
//   stage 1  gutter?                     -> no: prose, nothing is touched
//   stage 2  repeated second rhythm?     -> yes: table (borderless candidate)
//   stage 3  density + words/fragment    -> yes: columns; no: abstention
//
// Three signals were tried, then set aside, so that they do not come back:
//   - the width of the gutter: inverted (a borderless table has a wider gutter than real columns);
//   - the balance of the bands: the gutter already rules out the false positive it was there for;
//   - the share of gaps equal to the mode: it puts a short two-column page with the tables and a label/value block
//     above real columns. What separates is how many times a second rhythm occurs, not the share of the first.

/** An abscissa bin covered by more than this share of the lines is not a gutter. The threshold lets through the few
 *  full-width lines of a real document (title, lead, box) without letting a column through.
 *  Starting value to calibrate: two dense documents only, whose real gutters measure 0.13 and 0.17. */
const GUTTER_MAX_LINE_COVERAGE = 0.2;

/** A gutter narrower than this many times the dominant body size is spacing, not a column separation. Relative to
 *  the body, never absolute: an absolute value carries a page size.
 *  Starting value to calibrate: two dense documents only. */
const GUTTER_MIN_WIDTH_RATIO = 1;

/** Fallback, in points, when the body size cannot be measured. */
const GUTTER_MIN_WIDTH_FALLBACK = 10;

/** Widest text box (in points) the gutter profile is built over. Above it the page abstains instead of allocating one
 *  bin per point. Starting value to calibrate: not measured on a corpus, only meant to stop an absurd allocation. */
export const COLUMN_GUTTER_MAX_SPAN = 20_000;

/**
 * The abscissa where a page is cut into two bands. It says whether the page has bands and where to cut, nothing of
 * what the bands are: stage 2 settles table against columns.
 *
 * The profile is the share of lines covering each bin, not the presence of a fragment: otherwise one full-width line
 * (a title, a lead) would erase the gutter of the whole page.
 */
export function detectColumnGutter(
  fragmentsByLine: readonly Fragment[][],
): { cut: number; start: number; end: number } | undefined {
  // Non-finite geometry carries no position: such a fragment is ignored.
  const lines = fragmentsByLine
    .map((line) =>
      line.filter(
        (fragment) =>
          fragment.text.trim().length > 0 &&
          Number.isFinite(fragment.x) &&
          Number.isFinite(fragment.y) &&
          Number.isFinite(fragment.width),
      ),
    )
    .filter((line) => line.length > 0);
  if (lines.length === 0) return undefined;
  const allFragments = lines.flat();
  let left = Infinity;
  let right = -Infinity;
  for (const fragment of allFragments) {
    if (fragment.x < left) left = fragment.x;
    if (fragment.x + fragment.width > right) right = fragment.x + fragment.width;
  }
  if (!(right - left <= COLUMN_GUTTER_MAX_SPAN)) return undefined;
  const width = Math.ceil(right - left);
  if (width <= 0) return undefined;
  const bodySize = findDominantTextSize(allFragments, SIZE_STEP_PT);
  const minGutterWidth =
    bodySize !== undefined && bodySize > 0 ? GUTTER_MIN_WIDTH_RATIO * bodySize : GUTTER_MIN_WIDTH_FALLBACK;

  const coverage = measureLineCoverage(lines, left, width);
  return findWidestGutterRun(coverage, lines.length, width, minGutterWidth, left);
}

/** For each one-point bin of the text box (`width + 1` bins from `left`), the number of lines that cover it. */
function measureLineCoverage(lines: readonly (readonly Fragment[])[], left: number, width: number): number[] {
  const coverage = new Array<number>(width + 1).fill(0);
  for (const line of lines) {
    const bins = new Set<number>();
    for (const fragment of line) {
      const from = Math.max(0, Math.floor(fragment.x - left));
      const to = Math.min(width, Math.ceil(fragment.x + fragment.width - left));
      for (let i = from; i <= to; i++) bins.add(i);
    }
    for (const i of bins) coverage[i] = (coverage[i] ?? 0) + 1;
  }
  return coverage;
}

/** The widest run of empty bins (covered by at most `GUTTER_MAX_LINE_COVERAGE` of the lines) that is at least
 *  `minGutterWidth` wide and touches neither edge of the text box, in page abscissas; the first one on a tie. */
function findWidestGutterRun(
  coverage: readonly number[],
  lineCount: number,
  width: number,
  minGutterWidth: number,
  left: number,
): { cut: number; start: number; end: number } | undefined {
  let best: { cut: number; start: number; end: number; width: number } | undefined;
  let runStart = -1;
  for (let i = 0; i <= width + 1; i++) {
    const isEmptyBin = i <= width && coverage[i]! / lineCount <= GUTTER_MAX_LINE_COVERAGE;
    if (isEmptyBin) {
      if (runStart < 0) runStart = i;
      continue;
    }
    if (runStart < 0) continue;
    const runWidth = i - runStart;
    // `runStart > 0 && i <= width`: a run of empty bins that touches an edge of the text box is a margin.
    if (runWidth >= minGutterWidth && runStart > 0 && i <= width && (best === undefined || runWidth > best.width)) {
      best = { cut: left + runStart + runWidth / 2, start: left + runStart, end: left + i, width: runWidth };
    }
    runStart = -1;
  }
  return best ? { cut: best.cut, start: best.start, end: best.end } : undefined;
}

/** A second rhythm seen fewer times than this is noise, not a period.
 *  Starting value to calibrate: 3 to 5 occurrences on three pages with a table, 1 on two pages in columns. */
const MIN_SECOND_RHYTHM_OCCURRENCES = 3;

export interface VerticalRhythm {
  /** Most frequent line gap, rounded to the point. */
  mode: number;
  modeCount: number;
  /** Second most frequent gap, if any. */
  second?: number;
  secondCount: number;
  sampleSize: number;
}

/** The histogram of vertical gaps between consecutive lines, rounded to the point. Expects the lines sorted by
 *  decreasing ordinate. */
export function measureVerticalRhythm(fragmentsByLine: readonly Fragment[][]): VerticalRhythm | undefined {
  const baselines = fragmentsByLine
    .map((line) => line.find((fragment) => fragment.text.trim().length > 0)?.y)
    .filter((y): y is number => y !== undefined);
  const gaps = baselines
    .slice(0, -1)
    .map((y, i) => Math.round(y - baselines[i + 1]!))
    .filter((gap) => gap > 0);
  if (gaps.length === 0) return undefined;
  const histogram = new Map<number, number>();
  for (const gap of gaps) histogram.set(gap, (histogram.get(gap) ?? 0) + 1);
  const mode = findMode(histogram, "smallest")!;
  const otherGaps = new Map(histogram);
  otherGaps.delete(mode);
  const second = findMode(otherGaps, "smallest");
  return {
    mode,
    modeCount: histogram.get(mode)!,
    ...(second !== undefined ? { second } : {}),
    secondCount: second === undefined ? 0 : histogram.get(second)!,
    sampleSize: gaps.length,
  };
}

/**
 * The signal that says "table", never "columns". Prose has one line rhythm, a table has two: the line gap inside a
 * cell and the separation between rows. It is a count, not a share, so it still reads on a short page.
 *
 * Its absence does not prove columns: an isolated label/value block has a single rhythm and is no column layout.
 * Hence stage 3, which asks for a positive proof before partitioning.
 *
 * Limit: the second rhythm is a constant padding between rows. A table with variable padding has no repeated second
 * mode and is not seen.
 */
export function hasRepeatedSecondRhythm(fragmentsByLine: readonly Fragment[][]): boolean {
  const rhythm = measureVerticalRhythm(fragmentsByLine);
  return rhythm !== undefined && rhythm.secondCount >= MIN_SECOND_RHYTHM_OCCURRENCES;
}

/** Below this many lines no signal expressed as a share means anything: a page of 8 and 6 lines in real columns was
 *  classed with the tables by three independent signals. Why the gate is a condition: see `looksLikeTextColumns`.
 *  Starting value to calibrate: two dense documents only. */
const MIN_COLUMN_LINES = 10;

/** Below this average a band carries labels or values, not prose.
 *  Starting value to calibrate: 1.69 to 3.00 for label/value blocks and an invoice, 4.80 to 8.77 for real columns. */
const MIN_WORDS_PER_FRAGMENT = 4;

const countWords = (text: string): number =>
  text
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0).length;

/** What is needed of a fragment to say whether it carries prose: its text and its horizontal extent, no ordinate nor
 *  height, so that `./gutter.ts` can ask the same question. */
export interface BandFragment {
  text: string;
  x: number;
  width: number;
}

/**
 * Whether both bands of a cut carry prose, or one is only a column of labels.
 *
 * The words-per-fragment criterion of stage 3 alone, without the ten-line gate nor the lowercase hardening: the
 * gutter cut (`./gutter.ts`) serves short pages and needs this one only.
 *
 * On the cuts the gutter really kept, the poorer band of a label column read as text measures 1.00 to 3.57 words per
 * fragment, that of real prose columns 5.75: `MIN_WORDS_PER_FRAGMENT` falls in the gap, so no new threshold.
 */
export function hasProseInBands(fragments: readonly BandFragment[], cut: number): boolean {
  const textFragments = fragments.filter((fragment) => fragment.text.trim().length > 0);
  // Both bands must carry prose: a page with one empty band is in one column.
  for (const isOnSide of [
    (fragment: BandFragment) => fragment.x + fragment.width / 2 < cut,
    (fragment: BandFragment) => fragment.x + fragment.width / 2 >= cut,
  ]) {
    const band = textFragments.filter(isOnSide);
    if (band.length === 0) return false;
    const wordsPerFragment = band.reduce((sum, fragment) => sum + countWords(fragment.text), 0) / band.length;
    if (wordsPerFragment < MIN_WORDS_PER_FRAGMENT) return false;
  }
  return true;
}

/**
 * Hardening of the dense branch: the least share of lines that start with a lowercase letter.
 *
 * A line that starts in lowercase continues the previous one: the only clue, with no model nor dictionary, that a
 * text was wrapped. A label/value block never produces any. The signal only refuses a partition the other criteria
 * would accept, it allows none more: what it catches is a long form whose labels are wordy enough to pass
 * `MIN_WORDS_PER_FRAGMENT`. Short two-band pages whose lines are complete items stay unpartitioned.
 *
 * It is read only on cased scripts (`MIN_CASED_CHAR_FRACTION`), and that guard must stay: Han, kana and hangul have
 * no case, so the signal is 0 on any Japanese, Chinese or Korean document and would refuse properly laid columns.
 * The guard tests the share of cased characters, not the language, which is not known at this stage. Today
 * `MIN_WORDS_PER_FRAGMENT` already abstains on Japanese, but by accident (`countWords` splits on spaces): the case
 * guard is what keeps the refusal right once that count is fixed.
 *
 * Starting value to calibrate, with a thin margin: German prose, which capitalises every noun, goes down to 0.20 on
 * its poorest pages (median 0.29, French 0.67). A threshold above 0.20 would stop recognising German prose.
 */
const MIN_LOWERCASE_LINE_STARTS = 0.15;

/** Below this share of cased characters the script is not bicameral and `MIN_LOWERCASE_LINE_STARTS` means nothing.
 *  Starting value to calibrate: 0.81 to 0.83 for French and German, 0.07 to 0.20 for Japanese. */
const MIN_CASED_CHAR_FRACTION = 0.5;

const CASED_CHAR = /\p{Lu}|\p{Ll}/gu;
const STARTS_LOWERCASE = /^\s*["«(\[]?\p{Ll}/u;

/**
 * Stage 3: the positive proof of two columns of prose, not the absence of proof of the contrary.
 *
 * Why density is a condition and not a setting: the label/value block of an invoice, taken alone, passes every signal
 * of a short two-band page but one (a clear gutter, a single rhythm, text on both sides of every line). Only the
 * words per fragment differ, and the labels of a real invoice are often sentences: one signal is no discriminant.
 *
 * Accepted limit: short two-column pages are not partitioned and their text stays interleaved.
 */
export function looksLikeTextColumns(fragmentsByLine: readonly Fragment[][], cut: number): boolean {
  const lines = fragmentsByLine
    .map((line) => line.filter((fragment) => fragment.text.trim().length > 0))
    .filter((line) => line.length > 0);
  if (lines.length < MIN_COLUMN_LINES) return false;
  if (!hasProseInBands(lines.flat(), cut)) return false;
  for (const isOnSide of [
    (fragment: Fragment) => fragment.x + fragment.width / 2 < cut,
    (fragment: Fragment) => fragment.x + fragment.width / 2 >= cut,
  ]) {
    const linesOnSide = lines.map((line) => line.filter(isOnSide)).filter((line) => line.length > 0);
    const fragments = linesOnSide.flat();

    // Measured per band, not on the whole visual line: the band is what is or is not wrapped prose, and its first
    // fragment is its line start (fragments are sorted by increasing abscissa).
    const text = fragments.map((fragment) => fragment.text).join("");
    const casedFraction = (text.match(CASED_CHAR) ?? []).length / Math.max(1, text.length);
    if (casedFraction < MIN_CASED_CHAR_FRACTION) continue;
    const lowercaseStartShare =
      linesOnSide.filter((line) => STARTS_LOWERCASE.test(line[0]!.text)).length / linesOnSide.length;
    if (lowercaseStartShare < MIN_LOWERCASE_LINE_STARTS) return false;
  }
  return true;
}

/** The shape the table detector declares and documents (`tables/detect/page-signal-rules.ts#ProseColumnReading`);
 *  the page assembly checks this one against it (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`). */
export interface ProseColumnReading {
  secondRhythm(): boolean;
  proseCut(): number | undefined;
}

/** A measure taken at most once, a falsy answer included. */
export const once = <T>(measure: () => T): (() => T) => {
  let measured: { value: T } | undefined;
  return () => (measured ??= { value: measure() }).value;
};

/** A page's lines read as prose columns or not (11/12/2026: the table detector is handed this reading, never the
 *  rules): the gutter (stage 1), the table rhythm (stage 2), and the prose cut (stage 3), the rhythm measured for the
 *  cut only once a gutter exists. */
export function readProseColumns(fragmentsByLine: readonly Fragment[][]): ProseColumnReading {
  const secondRhythm = once(() => hasRepeatedSecondRhythm(fragmentsByLine));
  const proseCut = once(() => {
    const gutter = detectColumnGutter(fragmentsByLine);
    return gutter && !secondRhythm() && looksLikeTextColumns(fragmentsByLine, gutter.cut) ? gutter.cut : undefined;
  });
  return { secondRhythm, proseCut };
}

/** The paper of a page of these sides, as an area (`./rules.ts#PAPER_SHARE`): above it a fill is the page background.
 *  Handed to the table detector's page walk through the page assembly (11/12/2026: an area, not the share). */
export const paperAreaOf = (pageWidth: number, pageHeight: number): number =>
  PAPER_SHARE * Math.abs(pageWidth * pageHeight);

/** The cut of a band of lines among painted cell edges, sorted from the left: an edge no inked fragment crosses, that
 *  `MIN_STRADDLING_LINES` lines at least have inked text on both sides of; the edge the most lines straddle, the
 *  leftmost on a tie (arbitrary, but deterministic). The edges are the tables' ink (`tables/detect/pdf-table-detector.ts#
 *  boundedCutAboveGrids`); the choice is the columns' (11/12/2026). */
export function cutAlongInkedEdges(lines: readonly Fragment[][], edges: readonly number[]): number | undefined {
  const inked = (line: readonly Fragment[]): Fragment[] => line.filter((fragment) => fragment.text.trim().length > 0);
  let best: { cut: number; straddling: number } | undefined;
  for (const cut of edges) {
    if (lines.some((line) => inked(line).some((fragment) => fragment.x < cut && fragment.x + fragment.width > cut)))
      continue;
    if (lines.some((line) => splitsWords(inked(line), cut))) continue;
    const straddling = lines.filter(
      (line) =>
        inked(line).some((fragment) => fragment.x + fragment.width / 2 < cut) &&
        inked(line).some((fragment) => fragment.x + fragment.width / 2 >= cut),
    ).length;
    if (straddling < MIN_STRADDLING_LINES) continue;
    if (best === undefined || straddling > best.straddling) best = { cut, straddling };
  }
  return best?.cut;
}

/** Whether a cut passes between two words of a line: the white it stands in, between the line's text on its left and
 *  on its right, is narrower than a gutter (`./column-whites.ts#MIN_WIDTH_EM` of the line's height, the page columns'
 *  rule 3: a column never passes between two words of a line, the owner, 07/12/2026). 282-dsfa p5 (17/12/2026): a
 *  highlight painted from « [Daten in 3.1. … » to the end of a caption is a closed box, and its left edge cut the
 *  caption 2.2 pt after « für die » (0.24 em). The painted cuts of the 193 fixture PDFs on that day: that one, and
 *  whites of 27 pt (2.7 em, `49` p27) and 169 to 221 pt (a built framed header block). */
function splitsWords(line: readonly Fragment[], cut: number): boolean {
  let leftEnd = -Infinity;
  let rightStart = Infinity;
  let height = 0;
  for (const fragment of line) {
    if (fragment.x + fragment.width / 2 < cut) leftEnd = Math.max(leftEnd, fragment.x + fragment.width);
    else rightStart = Math.min(rightStart, fragment.x);
    height = Math.max(height, fragment.height);
  }
  return Number.isFinite(leftEnd) && Number.isFinite(rightStart) && rightStart - leftEnd < MIN_WIDTH_EM * height;
}
