/** Where the lines of a page fall on a grid of 5 mm squares: the rows whose pieces stand an empty square apart become
 *  sections of side-by-side cells, every other line a section of one column. A TRIAL of 09/12/2026 (branch
 *  `essai-quadrillage-app`), carried over from the development tool `scripts/grid-to-storage.ts`.
 *  NOT here: which page is read this way (`./pdf-grid-page.ts`), nor the paragraphs of a cell (`./pdf-paragraphs.ts`). */

import { readMarker } from "../layout/list";
import type { PositionedItem } from "./pdf-model";

/** A square of a Rhodia pad, 5 mm. Starting value of the trial; the page's left edge is taken at x = 0. */
export const GRID_SQUARE_PT = (5 * 72) / 25.4;
/** Confluence offers layout sections of up to five columns; a row of more pieces stays one line. */
const MAX_CELLS = 5;

/** A section: its cells, left to right; per cell, its lines, top first; per line, its items. One cell: one column. */
export type GridSection<T extends PositionedItem = PositionedItem> = T[][][];

const isBlank = (item: PositionedItem): boolean => item.text.trim() === "";

/** The pieces of one line: one empty square or more between two items that are not blank starts another piece. The
 *  blank items in that white are dropped (they carry no word); blank items inside a piece stay. */
function piecesOf<T extends PositionedItem>(line: readonly T[], square: number): T[][] {
  const pieces: T[][] = [];
  let pending: T[] = [];
  let lastEnd: number | undefined;
  for (const item of line) {
    if (isBlank(item)) {
      pending.push(item);
      continue;
    }
    const isApart = lastEnd !== undefined && Math.floor(item.x / square) - Math.floor(lastEnd / square) > 1;
    if (lastEnd === undefined || isApart) pieces.push([item]);
    else pieces[pieces.length - 1]!.push(...pending, item);
    pending = [];
    lastEnd = lastEnd === undefined || isApart ? item.x + item.width : Math.max(lastEnd, item.x + item.width);
  }
  return pieces;
}

/** A first piece that is nothing but a list marker (« • », « 1. ») opens the item of the piece after it, however far
 *  apart: a Word list sets its text at a tab, often more than a square away. Read as two cells, the corpus's lists came out
 *  as « • | text » (09/12/2026, 10 pages of 120 PDFs). */
function withMarkerJoined<T extends PositionedItem>(pieces: T[][]): T[][] {
  const [first, second, ...rest] = pieces;
  if (first === undefined || second === undefined) return pieces;
  const text = first
    .map((item) => item.text)
    .join("")
    .trim();
  const marker = readMarker(`${text} x`);
  // One character that is no digit: the bullet of a symbol font, read as a letter (« o », « § »), which no list rule
  // takes for a marker (`layout/list.ts`, symbol-font bullets measured and left alone).
  const isSymbolBullet = text.length === 1 && !/\d/u.test(text);
  return isSymbolBullet || (marker !== undefined && marker.length >= text.length)
    ? [[...first, ...second], ...rest]
    : pieces;
}

const startSquare = (piece: readonly PositionedItem[], square: number): number => Math.floor(piece[0]!.x / square);

/**
 * The sections of some lines, top first, each line's items left to right:
 * 1. a line of two to five pieces opens a section of as many cells;
 * 2. a line of one piece that starts on the square of a cell right of the first, in the section just above, goes on in
 *    that cell (« Formation Graphisme Web » under « 2001 | Formation développement web »);
 * 3. every other line goes to the section of one column above, or opens one.
 */
export function gridSections<T extends PositionedItem>(
  lines: readonly (readonly T[])[],
  square = GRID_SQUARE_PT,
): GridSection<T>[] {
  const sections: GridSection<T>[] = [];
  for (const line of lines) {
    const pieces = withMarkerJoined(piecesOf(line, square));
    if (pieces.length === 0) continue;
    const last = sections[sections.length - 1];
    if (pieces.length >= 2 && pieces.length <= MAX_CELLS) {
      sections.push(pieces.map((piece) => [piece]));
      continue;
    }
    const whole = pieces.length === 1 ? pieces[0]! : [...line];
    const cell =
      pieces.length === 1 && last !== undefined && last.length > 1
        ? last.findIndex((lines, index) => index > 0 && startSquare(lines[0]!, square) === startSquare(whole, square))
        : -1;
    if (cell > 0) last![cell]!.push(whole);
    else if (last?.length === 1) last[0]!.push(whole);
    else sections.push([[whole]]);
  }
  return sections;
}
