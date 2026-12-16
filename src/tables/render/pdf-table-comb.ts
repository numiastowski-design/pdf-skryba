/** A ONE-ROW STRIP OF SINGLE CHARACTERS (a form's comb) published as one cell, and the width of a grid's columns.
 *  Moved out of `./pdf-table-render.ts` on 16/12/2026, unchanged, to keep that file under its size limit.
 *  NOT here: the rest of a table's rendering (`./pdf-table-render.ts`).
 *  Called by: `./pdf-table-render.ts#renderTableRegion`. */
import type { IRBlock } from "doc-ir";
import type { MergeMap, TableGrid } from "doc-ir/internal";

import type { GlyphFragment } from "../../extractor/glyph-positions";

type TableBlock = Extract<IRBlock, { kind: "table" }>;

/**
 * A TIGHT COMB IS JOINED INTO WORDS, AND A ONE-ROW STRIP OF SINGLE CHARACTERS IS NEVER WITHHELD. Form cover sheets draw
 * one letter per box. Read cell by cell that is a row of one-letter cells no search finds, and past a caller's column cap
 * the table would be withheld whole. The row is published as ONE cell:
 *  - TIGHT COMB, whatever its column count: letters JOINED into words. The boxes are as narrow as the letters (box width
 *    over the glyph height from 1, lower bound, to `COMB_MAX_BOX_EM`), of near-equal width (`COMB_MAX_WIDTH_SPREAD`,
 *    widest over narrowest), at least `COMB_BOX_THRESHOLD` boxes filled, not all digits, no right-to-left character. An
 *    EMPTY box between two letters is a space (several, leading or trailing ones count for one, trimmed); adjacent boxes
 *    are one word — a page that draws no space after a full stop gets none.
 *  - ANY OTHER strip with more than `COMB_MIN_COLUMNS` filled boxes: characters SPACE-SEPARATED, nothing glued, nothing
 *    lost. Any other strip at or under that count stays an ordinary table (a calendar « 1 2 3 4 5 6 7 », a Y/N row or
 *    « A B C D E F » headers in wide boxes are cells).
 * Abstentions (the table stays cells): more than one row, a merged cell, an image, a link or a repainted glyph (those
 * live in cells), a box holding more than one grapheme (NFC, zero-width characters removed, `Intl.Segmenter`).
 * ⚠️ WRITTEN BIAS, ACCEPTED: a tight one-row strip of DISTINCT single letters (a weekday legend « S M T W T F S » in
 * narrow boxes) is joined into one token. Single letters carry no search value; the joined form fields do. Pinned by a
 * test. ⚠️ WRITTEN LIMITS: a right-to-left strip is never joined, and is space-separated in column (visual) order, not
 * reading order; a leading label box (« No. ») is read as one more letter of the first word.
 * Starting values to calibrate, from one population.
 */
const COMB_BOX_THRESHOLD = 6;
const COMB_MAX_WIDTH_SPREAD = 1.25;
const COMB_MAX_BOX_EM = 2.5;

const ZERO_WIDTH = /[\u200B-\u200F\u2060\uFEFF]/gu;
const RIGHT_TO_LEFT = /[\u0590-\u08FF\u202A-\u202E\u2066-\u2069\uFB1D-\uFDFF\uFE70-\uFEFE]/u;
const DIGITS = /^\p{Nd}$/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The box's one character; undefined when the box is empty; null when it holds more than one grapheme. */
const boxCharacter = (fragments: readonly GlyphFragment[]): string | undefined | null => {
  const text = fragments
    .map((glyph) => glyph.text)
    .join("")
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(/\s+/gu, "");
  if (text.length === 0) return undefined;
  const parts = [...graphemes.segment(text)];
  return parts.length === 1 ? text : null;
};

/** The filled boxes of a one-row strip and the median glyph height. */
interface Strip {
  filled: { col: number; char: string }[];
  height: number;
}

/** The filled boxes of the row and the median glyph height; undefined when a box holds a link, a repainted glyph or
 *  more than one grapheme. */
function readStrip(cells: readonly (readonly GlyphFragment[])[]): Strip | undefined {
  const filled: Strip["filled"] = [];
  const heights: number[] = [];
  for (const [col, fragments] of cells.entries()) {
    if (fragments.some((glyph) => glyph.href !== undefined || glyph.paintCount > 1)) return undefined;
    const char = boxCharacter(fragments);
    if (char === null) return undefined;
    if (char === undefined) continue;
    filled.push({ col, char });
    heights.push(...fragments.filter((glyph) => glyph.text.trim().length > 0).map((glyph) => glyph.height));
  }
  return { filled, height: [...heights].sort((a, b) => a - b)[heights.length >> 1] ?? 0 };
}

/** Whether the strip is a TIGHT comb — see the comment above for each condition. */
function isTightComb({ filled, height }: Strip, widths: readonly number[]): boolean {
  if (height <= 0 || filled.length < COMB_BOX_THRESHOLD) return false;
  const { low, high } = widths.reduce(
    (extent, width) => ({ low: Math.min(extent.low, width), high: Math.max(extent.high, width) }),
    { low: Infinity, high: 0 },
  );
  const median = [...widths].sort((a, b) => a - b)[widths.length >> 1]!;
  return (
    low > 0 &&
    high <= low * COMB_MAX_WIDTH_SPREAD &&
    median >= height &&
    median <= height * COMB_MAX_BOX_EM &&
    !filled.every(({ char }) => DIGITS.test(char)) &&
    !filled.some(({ char }) => RIGHT_TO_LEFT.test(char))
  );
}

/** A strip of more filled boxes than this is a COMB — a word written one letter per cell — and its row is published as
 *  one cell of space-separated characters rather than as a table. A GEOMETRY threshold, not a cap: nothing is withheld by
 *  it, so it is not a `ReaderLimits` field and no caller moves it; moving a caller's column cap does not change what a
 *  comb is. */
const COMB_MIN_COLUMNS = 21;

/** The width of each grid column: the gaps between its column boundaries. */
export const columnWidthsOf = (grid: TableGrid): number[] =>
  grid.colBoundaries.slice(1).map((boundary, index) => boundary - grid.colBoundaries[index]!);

/** The text of a one-row strip published as one cell (see `COMB_BOX_THRESHOLD`), or `undefined` when the row stays a
 *  table. */
export function combText(
  cells: readonly (readonly GlyphFragment[])[],
  grid: TableGrid,
  merge: MergeMap | undefined,
  hasImages: boolean,
): string | undefined {
  if (hasImages || grid.rowBoundaries.length !== 2) return undefined;
  if (merge?.cells.some((cell) => cell.colspan > 1 || cell.rowspan > 1)) return undefined;
  const strip = readStrip(cells);
  if (strip === undefined) return undefined;
  const { filled } = strip;
  const widths = columnWidthsOf(grid);
  if (isTightComb(strip, widths))
    return filled.reduce(
      (text, { col, char }, index) => text + (index > 0 && col - filled[index - 1]!.col > 1 ? " " : "") + char,
      "",
    );
  return filled.length > COMB_MIN_COLUMNS ? filled.map(({ char }) => char).join(" ") : undefined;
}

/** The comb's one-cell table, as wide as the grid. */
export function combTable(comb: string, grid: TableGrid): TableBlock {
  const width = grid.colBoundaries[grid.colBoundaries.length - 1]! - grid.colBoundaries[0]!;
  return {
    kind: "table",
    columnWidths: [width],
    rows: [{ cells: [{ blocks: [{ kind: "paragraph", inlines: [{ text: comb }] }] }] }],
  };
}
