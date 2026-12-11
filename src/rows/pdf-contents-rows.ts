/**
 * A TABLE OF CONTENTS, ONE TABLE ROW PER ENTRY (decision of 06/12/2026, option B, chosen on drawings of `02-jvmalin` p2
 * and `47-GrandSoissons` p3). The page columns read a contents list as two columns, titles | page numbers; published as
 * one row of two cells, every number piled in the right cell, away from its title. Here each entry gets its row:
 * its title in the left cell(s), its number in the last one.
 *
 * TWO READINGS MUST AGREE, or the row of columns is left as it was:
 * 1. between its first and its last entry, the last column holds page numbers only (« 5 », « P.4 », « page 12 »), each
 *    on the baseline of a line of the columns to its left;
 * 2. those numbers never go down, top to bottom (a contents list follows the document; a column of prices rarely does).
 * Tried then dropped: an internal link on each entry as the second reading. Word exports one per entry (`02-jvmalin`:
 * 26 links, 26 entries), but a PDF printed to PDF loses them (`47`: none).
 *
 * An entry is the line facing its number, with the lines just above it that follow the previous entry (a title on two
 * lines). The first entry is its own line only: what stands above it (the running header, « SOMMAIRE ») is published
 * before the table, what stands below the last one (the page number, an entry without a number) after it.
 * Limit, written: the indentation of sub-entries is not published (no indentation in the IR yet, lot 2 of 06/12/2026).
 * NOT here: the column reading (`reading/pdf-bands.ts#readingZones`), the other row renderings (`./pdf-image-anchors.ts#renderRow`).
 */

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A page number as a contents list prints it. */
const PAGE_NUMBER = /^(?:p\.?|page)?\s*(\d{1,4})$/iu;
/** Fewer entries than this is no contents list. Starting value to calibrate. */
const MIN_ENTRIES = 3;
/** More lines than this in the number column is no contents list of one page (`02-jvmalin` p2: 26 entries). A bound
 *  against a crafted page (code review of 06/12/2026): every number line is matched to a title, every entry is one row. */
export const MAX_ENTRIES = 200;

/** Whether the lines of a column, top first, may be the page numbers of a contents list: `MIN_ENTRIES` page numbers
 *  that each face a line on their left and never go down, nothing else between the first and the last. The two
 *  readings of the header above, on texts alone: for a caller that only needs to leave such a column to this reader
 *  (`./pdf-row-zones.ts`). */
export function isContentsColumn(lines: readonly { text: string; isFacing: boolean }[]): boolean {
  if (lines.length > MAX_ENTRIES) return false;
  const values = lines.map((line) => (line.isFacing ? PAGE_NUMBER.exec(line.text.trim())?.[1] : undefined));
  const entries = values.flatMap((value, index) => (value === undefined ? [] : [{ index, value: Number(value) }]));
  if (entries.length < MIN_ENTRIES) return false;
  const isUnbroken = entries[entries.length - 1]!.index - entries[0]!.index + 1 === entries.length;
  return isUnbroken && entries.every((entry, index) => index === 0 || entry.value >= entries[index - 1]!.value);
}

type Line = PdfTextRun[];

const isInked = (run: PdfTextRun): boolean => run.text.trim().length > 0;
const textOfLine = (line: Line): string =>
  line
    .filter(isInked)
    .map((run) => run.text.trim())
    .join(" ");
const baselineOf = (line: Line): number => line.find(isInked)!.y;
const sizeOf = (line: Line): number => line.find(isInked)!.fontSize;

interface Entry {
  readonly y: number;
  readonly line: Line;
  readonly value: number;
}

/** The index of the first value at least `y`, in values sorted up. */
const firstAtLeast = (values: readonly number[], y: number): number => {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (values[middle]! < y) low = middle + 1;
    else high = middle;
  }
  return low;
};

/**
 * The entry whose span holds the baseline `y`, entries sorted top down: the first one spans its own line only
 * (`[y₀ − t, y₀ + t)`), each next one from just under the previous entry down to its own line (`[yᵢ − t, yᵢ₋₁ − t)`).
 * Undefined above the first entry or below the last.
 */
const entryOf = (entries: readonly Entry[], y: number, tolerance: number): number | undefined => {
  // The first entry whose lower bound is at or below `y` (lower bounds go down with the index).
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (entries[middle]!.y - tolerance > y) low = middle + 1;
    else high = middle;
  }
  if (low === entries.length) return undefined;
  const upper = low === 0 ? entries[0]!.y + tolerance : entries[low - 1]!.y - tolerance;
  return y < upper ? low : undefined;
};

/** The ink width of a column, for the table's column proportions. */
const widthOf = (lines: readonly Line[]): number => {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const run of lines.flat()) {
    if (!isInked(run)) continue;
    left = Math.min(left, run.x);
    right = Math.max(right, run.x + run.width);
  }
  return Math.max(1, right - left);
};

/**
 * The blocks of a row of columns read as a contents list: what stands above the first entry, the table, what stands
 * below the last entry. Undefined when the two readings do not agree.
 */
export const buildContentsRows = (
  bands: readonly Line[][],
  toBlocks: (segment: Line[]) => IRBlock[],
): IRBlock[] | undefined => {
  if (bands.length < 2) return undefined;
  const numberLines = bands[bands.length - 1]!.filter((line) => line.some(isInked));
  if (numberLines.length > MAX_ENTRIES) return undefined;
  const leftBands = bands.slice(0, -1).map((band) => band.filter((line) => line.some(isInked)));
  const leftLines = leftBands.flat();
  // The title baselines sorted once: a number asks only for the nearest of them.
  const baselines = leftLines.map(baselineOf).sort((a, b) => a - b);
  const faces = (y: number, size: number): boolean => {
    const i = firstAtLeast(baselines, y - size / 2);
    return i < baselines.length && baselines[i]! <= y + size / 2;
  };

  const entries: Entry[] = [];
  const loose: Line[] = [];
  for (const line of numberLines) {
    const match = PAGE_NUMBER.exec(textOfLine(line));
    const y = baselineOf(line);
    if (match !== null && faces(y, sizeOf(line))) entries.push({ y, line, value: Number(match[1]) });
    else loose.push(line);
  }
  if (entries.length < MIN_ENTRIES) return undefined;
  entries.sort((a, b) => b.y - a.y);
  if (entries.some((entry, i) => i > 0 && entry.value < entries[i - 1]!.value)) return undefined;
  const top = entries[0]!;
  const bottom = entries[entries.length - 1]!;
  const tolerance = sizeOf(top.line) / 2;
  // Anything else in the last column (a number away from every title, the page's « 3/21 ») stands above the first entry
  // or below the last one, never between two.
  if (loose.some((line) => baselineOf(line) < top.y && baselineOf(line) > bottom.y)) return undefined;

  const byHeight = (lines: Line[]): Line[] => {
    const sorted = [...lines];
    sorted.sort((a, b) => baselineOf(b) - baselineOf(a));
    return sorted;
  };
  const above = byHeight([...leftLines, ...loose].filter((line) => baselineOf(line) >= top.y + tolerance));
  const below = byHeight([...leftLines, ...loose].filter((line) => baselineOf(line) < bottom.y - tolerance));
  // 🔴 ORDER OF THE CALLS: the caller's `toBlocks` hands a cell's pictures to the FIRST call that reads a line of that
  // cell (`pdf-image-anchors.ts#toBlocksWithImages`). What stands above the table is read first, so a logo over the
  // contents list stays over it (`47` p3: it went into the cell of « ARTICLE 1 »).
  const aboveBlocks = above.length > 0 ? toBlocks(above) : [];
  // Each title line goes to the entry whose span holds its baseline, in one pass over each band.
  const cellLines = leftBands.map((band) => {
    const buckets: Line[][] = entries.map(() => []);
    for (const line of band) {
      const i = entryOf(entries, baselineOf(line), tolerance);
      if (i !== undefined) buckets[i]!.push(line);
    }
    return buckets;
  });
  const rows = entries.map((entry, i) => ({
    cells: [...cellLines.map((buckets) => ({ blocks: toBlocks(buckets[i]!) })), { blocks: toBlocks([entry.line]) }],
  }));
  const table: IRTable = {
    kind: "table",
    rows,
    columnWidths: [...leftBands.map(widthOf), widthOf(entries.map((entry) => entry.line))],
  };
  return [...aboveBlocks, table, ...(below.length > 0 ? toBlocks(below) : [])];
};
