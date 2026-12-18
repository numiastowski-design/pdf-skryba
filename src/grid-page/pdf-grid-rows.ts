/** Where the lines of a page fall on a grid of 5 mm squares: the rows whose pieces stand an empty square apart become
 *  sections of side-by-side cells, every other line a section of one column. A TRIAL of 09/12/2026 (branch
 *  `essai-quadrillage-app`), carried over from the development tool `scripts/grid-to-storage.ts`.
 *  In the grid-page module since 11/12/2026 (moved from `extractor/`): `GRID_SQUARE_PT`, `MAX_CELLS` and `ROW_PT` are its
 *  own, read by no other family.
 *  NOT here: which page is read this way (`./pdf-grid-page.ts`), nor the paragraphs of a cell (`paragraphs/pdf-paragraphs.ts`). */

import { computeMaximum, computeMinimum } from "../util";
import { readMarker } from "../lists";
import type { PositionedItem } from "../model";
import { tableBlocksOf, wholeRowsOf, type GridRowFacts, type GridRule, type GridTableBlock } from "./families";

/** A square of a Rhodia pad, 5 mm. Starting value of the trial; the page's left edge is taken at x = 0. */
export const GRID_SQUARE_PT = (5 * 72) / 25.4;
/** Confluence offers layout sections of up to five columns; a row of more pieces stays one line. */
const MAX_CELLS = 5;

/** A section: its cells, left to right; per cell, its lines, top first; per line, its items. One cell: one column. */
export type GridSection<T extends PositionedItem = PositionedItem> = T[][][];

/** Rows a table family reads as one table (`./families/index.ts#tableBlocksOf`): its rows, each one section of as many
 *  cells as the table has columns, a cell without text empty. */
export interface GridTable<T extends PositionedItem = PositionedItem> {
  readonly table: GridSection<T>[];
}

const isBlank = (item: PositionedItem): boolean => item.text.trim() === "";

/** The pieces of one line: one empty square or more between two items that are not blank starts another piece. The
 *  blank items in that white are dropped (they carry no word); blank items inside a piece stay.
 *
 *  WRITTEN LIMIT (12/12/2026): a code block whose comments are aligned with space glyphs (dgf-0ae56b31d68a p7,
 *  « indice.py           # ventes ») comes out as two cells, code and comment side by side. No word is lost.
 *  Tried then dropped the same day: keeping a line whole when its blanks run from one piece's end to the next one's
 *  start (« a white the document wrote »). Word writes a TAB the same way, one blank item touching both sides, so over
 *  133 PDFs 37 pages changed, CVs and report headers among them: « Talend | 05/01/2022 » joined its dates and ran into
 *  the line under it. Telling eleven space glyphs from one stretched tab needs the glyph count, which an item does not
 *  carry. */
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
  // takes for a marker (`lists/list.ts`, symbol-font bullets measured and left alone).
  const isSymbolBullet = text.length === 1 && !/\d/u.test(text);
  return isSymbolBullet || (marker !== undefined && marker.length >= text.length)
    ? [[...first, ...second], ...rest]
    : pieces;
}

/** A piece starting this little left of a table column's edge is in that column (`tableOf`). */
const EDGE_PT = 2;

const startSquare = (piece: readonly PositionedItem[], square: number): number => Math.floor(piece[0]!.x / square);

/** Two lines whose baselines are this close, and whose items do not overlap, are one row of the grid. The value of the
 *  development tool (`scripts/grid-to-storage.ts#SAME_LINE_PT`). THE TWO POPULATIONS: the labels of a CV's left column
 *  stand 1.2 to 1.9 pt off the first line of their text (« Mission » 707.5 under 709.4, « remarquables/succès » 603.6
 *  over 602.4); the line tolerance the families use (`lines/`, `reading/rules.ts#SAME_LINE_PT`, 1 pt) leaves them two lines.
 *  Starting value to calibrate: the nearest pair of side-by-side lines that are NOT one row is not measured yet. */
const ROW_PT = 2;

const extentOf = (line: readonly PositionedItem[]): { left: number; right: number } => ({
  left: computeMinimum(line, (item) => item.x),
  right: computeMaximum(line, (item) => item.x + item.width),
});

/** The lines, top first, with a line merged into the row before it when its baseline is within `ROW_PT` of that row's
 *  FIRST line and no item of the two overlaps; a row's items stay left to right. Empty lines are passed over. */
function rowsOf<T extends PositionedItem>(lines: readonly (readonly T[])[]): T[][] {
  const rows: { y: number; items: T[] }[] = [];
  for (const line of lines) {
    if (line.length === 0) continue;
    const last = rows[rows.length - 1];
    if (last !== undefined && Math.abs(last.y - line[0]!.y) <= ROW_PT) {
      const [a, b] = [extentOf(last.items), extentOf(line)];
      if (a.right <= b.left || b.right <= a.left) {
        last.items = [...last.items, ...line].sort((p, q) => p.x - q.x);
        continue;
      }
    }
    rows.push({ y: line[0]!.y, items: [...line] });
  }
  return rows.map((row) => row.items);
}

/** The table of a table family's rows: a row opens at the block's first row and at each of its row starts; a piece goes
 *  to the last column whose left edge it starts on or right of (`EDGE_PT` of slack, the family's own tolerance being
 *  tighter), one line of its cell. */
function tableOf<T extends PositionedItem>(
  rows: readonly { pieces: readonly T[][] }[],
  block: GridTableBlock,
): GridTable<T> {
  const starts = [block.first, ...block.rowStarts];
  return {
    table: starts.map((start, index) => {
      const cells: T[][][] = [[], ...block.columnStarts.map((): T[][] => [])];
      const end = starts[index + 1] ?? block.last + 1;
      for (const [offset, { pieces }] of rows.slice(start, end).entries()) {
        if (block.ruleRows.includes(start + offset)) continue;
        for (const piece of pieces) {
          const column = block.columnStarts.filter((left) => piece[0]!.x >= left - EDGE_PT).length;
          cells[column]!.push(piece);
        }
      }
      return cells;
    }),
  };
}

/** How many underscores a piece written in underscores alone holds; 0 for any other piece. */
function underscoresOf(piece: readonly PositionedItem[]): number {
  const text = piece.map((item) => item.text.trim()).join("");
  return /^_+$/u.test(text) ? text.length : 0;
}

/** Where the value of a row « label: value » starts: the written item after the first one that ends on a colon. */
function labelledOf(line: readonly PositionedItem[]): { valueLeft: number } | undefined {
  const written = line.filter((item) => !isBlank(item));
  const label = written.findIndex((item) => item.text.trimEnd().endsWith(":"));
  const value = label < 0 ? undefined : written[label + 1];
  return value === undefined ? undefined : { valueLeft: value.x };
}

/** What the grid families measure on a row (`./families/index.ts#GridRowFacts`). The width of the first word is the
 *  first written item's width, prorated by characters: an item carries no glyph widths. */
function rowFacts(row: {
  line: readonly PositionedItem[];
  pieces: readonly (readonly PositionedItem[])[];
}): GridRowFacts {
  const first = row.line.find((item) => !isBlank(item));
  const word = first?.text.trim().split(/\s/u)[0] ?? "";
  const labelled = labelledOf(row.line);
  return {
    pieces: row.pieces.map((piece) => ({ ...extentOf(piece), underscores: underscoresOf(piece) })),
    y: row.line[0]!.y,
    size: computeMaximum(row.line, (item) => item.fontSize),
    firstWordWidth: first === undefined ? 0 : (first.width * word.length) / Math.max(1, first.text.length),
    ...(labelled === undefined ? {} : { labelled }),
  };
}

/**
 * The sections of some lines, top first, each line's items left to right, two lines of one row taken as one (`rowsOf`):
 * 1. a line of two to five pieces opens a section of as many cells;
 * 2. a line of one piece that starts on the square of a cell right of the first, in the section just above, goes on in
 *    that cell (« Formation Graphisme Web » under « 2001 | Formation développement web »);
 * 3. every other line goes to the section of one column above, or opens one.
 * A row a family reads whole (`./families`, a term and its wrapping definition) is one line opening a section of one
 * column; rows a table family reads (`./families`, a signature block) are one table. `textRight`, the right edge of the page's text, is what the families measure a full line against; without it
 * they abstain.
 */
export function gridSections<T extends PositionedItem>(
  lines: readonly (readonly T[])[],
  options: { square?: number; textRight?: number; rules?: readonly GridRule[] } = {},
): (GridSection<T> | GridTable<T>)[] {
  return gridReading(lines, options).sections;
}

/** The rows of some lines on the grid: each with its pieces, rows without any passed over. */
function gridRows<T extends PositionedItem>(
  lines: readonly (readonly T[])[],
  square: number,
): { line: T[]; pieces: T[][] }[] {
  return rowsOf(lines)
    .map((line) => ({ line, pieces: withMarkerJoined(piecesOf(line, square)) }))
    .filter((row) => row.pieces.length > 0);
}

/** Whether table families read every row of these lines that stands on both sides of a cut (a piece ending left of it,
 *  another starting right of it): then the cuts are theirs, drawn by their columns (the signature blocks of 10-pcoopen
 *  p4, 16/12/2026), and leave the page to the grid. False when no family reads a row. Its rows are read again by
 *  `gridReading` when the page goes to the grid: linear, and only on a page with column cuts; sharing them would tie the
 *  stage's two calls together for that (review of 16/12/2026, weighed and kept). */
export function cutsReadByTables(
  lines: readonly (readonly PositionedItem[])[],
  cuts: readonly number[],
  {
    square = GRID_SQUARE_PT,
    textRight,
    rules = [],
  }: { square?: number; textRight?: number; rules?: readonly GridRule[] },
): boolean {
  const rows = gridRows(lines, square);
  const blocks = tableBlocksOf({ rows: rows.map(rowFacts), square, textRight, rules });
  const isRead = (index: number): boolean => blocks.some((block) => index >= block.first && index <= block.last);
  const isSplit = ({ pieces }: { pieces: PositionedItem[][] }): boolean =>
    cuts.some(
      (cut) =>
        pieces.some((piece) => extentOf(piece).right <= cut) && pieces.some((piece) => extentOf(piece).left >= cut),
    );
  return blocks.length > 0 && rows.every((row, index) => isRead(index) || !isSplit(row));
}

/** The sections of `gridSections`, and whether a row of these lines holds two to five pieces (`MAX_CELLS`) — which is
 *  whether the sections, read without the families, would hold a section of several cells: rule 1 alone opens one. A
 *  caller deciding on that and then publishing the sections reads the lines once. */
export function gridReading<T extends PositionedItem>(
  lines: readonly (readonly T[])[],
  {
    square = GRID_SQUARE_PT,
    textRight,
    rules = [],
  }: { square?: number; textRight?: number; rules?: readonly GridRule[] } = {},
): { sections: (GridSection<T> | GridTable<T>)[]; hasSideBySideRow: boolean } {
  const rows = gridRows(lines, square);
  const hasSideBySideRow = rows.some((row) => row.pieces.length >= 2 && row.pieces.length <= MAX_CELLS);
  const facts = { rows: rows.map(rowFacts), square, textRight, rules };
  const wholeRows = wholeRowsOf(facts);
  const tables = new Map(tableBlocksOf(facts).map((block) => [block.first, block]));
  const sections: (GridSection<T> | GridTable<T>)[] = [];
  /** The last row of the table being read, while its rows are passed over. */
  let tableEnd = -1;
  for (const [rowIndex, row] of rows.entries()) {
    const { line, pieces } = row;
    const block = tables.get(rowIndex);
    if (block !== undefined) {
      sections.push(tableOf(rows, block));
      tableEnd = block.last;
    }
    if (rowIndex <= tableEnd) continue;
    // A row a family reads whole is one line, its items and the white between them (`./families`). It OPENS a section
    // of one column, as its cells did: the lines above it stay a reading of their own (08-tbs p9, the list above
    // « 6.1 | Roles and Responsibilities … » kept its shape).
    if (wholeRows.has(rowIndex)) {
      sections.push([[[...line]]]);
      continue;
    }
    const open = sections[sections.length - 1];
    const last = Array.isArray(open) ? open : undefined;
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
  return { sections, hasSideBySideRow };
}
