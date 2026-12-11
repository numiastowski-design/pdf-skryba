/** THE FORM A TABLE WITHOUT RULES TAKES (owner's decision of 09/12/2026): a table the PDF draws stays a table; a zone
 *  of TWO columns WE cut into rows by the coordinates of its text (`tables/coordinates/coordinate-table.ts`, no rule) is
 *  published as
 *  - PARAGRAPHS in reading order when it holds PAIRS (a CV's years beside their titles, a label beside its value): each
 *    row's left text, then its right text, under it;
 *  - one LAYOUT per row when its pairs are ROWS OF BLOCKS (a cell of several lines on both sides of a row): the
 *    columns would be lost in paragraphs (report 014 p35, accepted on 09/12/2026);
 *  - LAYOUTS cut by blocks when the reading is NOT SURE it holds pairs (two paragraphs side by side, two addresses):
 *    a section ends at every height no block of text or picture crosses; two sections in turn join when no column holds
 *    a block of both (a picture alone on the left, the end of a paragraph on the right). What runs over the cut (a line,
 *    a picture, a lone row) is a block of both columns: it closes its section and joins none.
 *  A zone of MORE than two columns (an invoice's figures, owner's decision of 09/12/2026), or whose second column holds
 *  no line, takes no form: it stays a table. Tried then dropped on 09/12/2026: « or a column of figures » (a CV's years,
 *  « 2012 – 2016 », are one, and a CV is pairs).
 *  Measured on LINES (pieces of text one baseline apart, 2 pt) of 41 shapes of zones of 120 documents (09/12/2026): no
 *  signal alone tells pairs from texts side by side; pairs are sure when the line lengths of the two sides differ
 *  (symmetry) AND every split falls on a paragraph white or the zone has many rows. The bias, chosen: a short tight list
 *  (3 rows) comes out as layouts, not pairs.
 *  Decides: the form of a zone and, for layouts cut by blocks, the edges of its sections. NOT here: reading the table
 *  (`tables/coordinates/coordinate-table.ts`), cutting the zones (`./pdf-row-zones.ts`), forming a rendered row
 *  (`./pdf-formed-rows.ts`). */
import type { RowForm } from "../model/zones";
import { ASCENT_EM, DESCENT_EM } from "./pdf-row-rules";

/** A piece of text of a zone: its baseline, its x extent, its font size. */
export interface FormText {
  y: number;
  x0: number;
  x1: number;
  size: number;
}

/** A picture of a zone: its x extent and its vertical extent. */
export interface FormPicture {
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

/** A zone to read: its pieces of text, its pictures, the table's column cuts, its row edges top first (the table's
 *  top, each split, the zone's bottom), and the rows that stand alone (`CoordinateTable.lone`). */
export interface FormZone {
  texts: readonly FormText[];
  pictures: readonly FormPicture[];
  cuts: readonly number[];
  rowEdges: readonly number[];
  lone: readonly number[];
}

/** The form of a zone and, for layouts cut by blocks, the edges of its sections, top first. */
export interface ZoneReading {
  form: RowForm;
  edges?: number[];
}

/** Starting values to calibrate, measured on 41 shapes of zones (09/12/2026):
 *   `SYMMETRY_MAX`    0.7  pairs ≤ 0.62 (n=30), two addresses and texts side by side ≥ 0.81 (n=5)
 *   `MIN_TIGHT_ROWS`  4    pairs whose splits fall on a line white: 3 to 34 rows (n=16); texts side by side 2 to 3 (n=6) */
const SYMMETRY_MAX = 0.7;
const MIN_TIGHT_ROWS = 4;
/** A paragraph white: twice the median line white, at least half a font size; two baselines 2 pt apart are one line
 *  (the measures' own reading). */
const TWO_KINDS_RATIO = 2;
const PARAGRAPH_WHITE_EM = 0.5;
const SAME_LINE_PT = 2;
/** The column of what runs over the cut. */
const ACROSS = 2;

interface Line {
  column: number;
  row: number;
  y: number;
  x0: number;
  x1: number;
  size: number;
}

/** A block of a column: lines closer than a paragraph white, or a picture. */
interface Block {
  column: number;
  top: number;
  bottom: number;
  lines: Line[];
  isPicture: boolean;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

const topOf = (line: Line): number => line.y + ASCENT_EM * line.size;
const bottomOf = (line: Line): number => line.y - DESCENT_EM * line.size;

/** The row a baseline stands in: the first whose bottom edge it is above; the last one otherwise. */
function rowAt(edges: readonly number[], y: number): number {
  let low = 0;
  let high = edges.length - 2;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (y >= edges[middle + 1]!) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** One line of some pieces of one column, or of what runs over the cut. */
function lineOf(pieces: readonly FormText[], column: number, row: number): Line {
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let size = 0;
  for (const piece of pieces) {
    x0 = Math.min(x0, piece.x0);
    x1 = Math.max(x1, piece.x1);
    size = Math.max(size, piece.size);
  }
  return { column, row, y: pieces[0]!.y, x0, x1, size };
}

/** The lines of a zone below its top, top first: the pieces of one baseline in each column, or one line of both columns
 *  when a piece runs over the cut or the row stands alone. */
function linesOf(zone: FormZone, cut: number): Line[] {
  const top = zone.rowEdges[0]!;
  const sorted = zone.texts.filter((text) => text.y <= top).sort((a, b) => b.y - a.y || a.x0 - b.x0);
  const baselines: FormText[][] = [];
  for (const text of sorted) {
    const last = baselines[baselines.length - 1];
    if (last !== undefined && last[0]!.y - text.y <= SAME_LINE_PT) last.push(text);
    else baselines.push([text]);
  }
  const lone = new Set(zone.lone);
  return baselines.flatMap((pieces) => {
    const row = rowAt(zone.rowEdges, pieces[0]!.y);
    if (lone.has(row) || pieces.some((piece) => piece.x0 < cut && piece.x1 > cut)) return [lineOf(pieces, ACROSS, row)];
    const left = pieces.filter((piece) => piece.x1 <= cut);
    const right = pieces.filter((piece) => piece.x1 > cut);
    return [left, right].flatMap((side, column) => (side.length === 0 ? [] : [lineOf(side, column, row)]));
  });
}

/** The blocks of a zone, top first: lines of a column closer than a paragraph white, and the pictures whose middle
 *  stands in the zone (a picture behind the whole zone, a background, is none). */
function blocksOf(zone: FormZone, lines: readonly Line[], cut: number): Block[] {
  const columns: Line[][] = [[], [], []];
  for (const line of lines) columns[line.column]!.push(line);
  const whites = columns.flatMap((column) =>
    column.slice(1).map((line, index) => bottomOf(column[index]!) - topOf(line)),
  );
  const size = median(lines.map((line) => line.size));
  const paragraph = Math.max(TWO_KINDS_RATIO * median(whites.filter((white) => white > 0)), PARAGRAPH_WHITE_EM * size);
  const blocks: Block[] = [];
  for (const column of columns) {
    let open: Block | undefined;
    for (const line of column) {
      if (open !== undefined && open.bottom - topOf(line) < paragraph) {
        open.bottom = bottomOf(line);
        open.lines.push(line);
      } else {
        open = { column: line.column, top: topOf(line), bottom: bottomOf(line), lines: [line], isPicture: false };
        blocks.push(open);
      }
    }
  }
  const top = zone.rowEdges[0]!;
  const bottom = zone.rowEdges[zone.rowEdges.length - 1]!;
  for (const picture of zone.pictures) {
    const middle = (picture.top + picture.bottom) / 2;
    const isAcross = picture.x0 < cut && picture.x1 > cut;
    if (middle > top || middle < bottom || (isAcross && picture.top >= top && picture.bottom <= bottom)) continue;
    const column = isAcross ? ACROSS : Number((picture.x0 + picture.x1) / 2 > cut);
    blocks.push({ column, top: picture.top, bottom: picture.bottom, lines: [], isPicture: true });
  }
  return blocks.sort((a, b) => b.top - a.top || a.column - b.column);
}

/** Whether a zone holds sure pairs: the line lengths of its two columns differ, and its splits fall on paragraph whites
 *  or it has many rows. */
function isPairs(lines: readonly Line[], blocks: readonly Block[], rows: number): boolean {
  const [left, right] = [0, 1].map((column) =>
    median(lines.filter((line) => line.column === column).map((line) => (line.x1 - line.x0) / line.size)),
  );
  const symmetry = Math.min(left!, right!) / Math.max(left!, right!);
  // A split is tight when, in some column, the lines on both sides of it stand in one block.
  const isTight = blocks.some(
    (block) =>
      block.column !== ACROSS &&
      block.lines.some((line, index) => index > 0 && line.row !== block.lines[index - 1]!.row),
  );
  return symmetry <= SYMMETRY_MAX && (!isTight || rows >= MIN_TIGHT_ROWS);
}

/** Whether a row of a zone has a cell of several lines in both columns. */
function hasRowOfBlocks(lines: readonly Line[]): boolean {
  const counts = new Map<number, number>();
  for (const line of lines) {
    if (line.column === ACROSS) continue;
    const key = 2 * line.row + line.column;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].some(([key, count]) => key % 2 === 0 && count >= 2 && (counts.get(key + 1) ?? 0) >= 2);
}

const sharesColumn = (a: Block, b: Block): boolean =>
  a.column === b.column || a.column === ACROSS || b.column === ACROSS;

/** The sections of a zone cut by blocks: a section ends at every height no block crosses; two sections in turn join
 *  when no column holds a block of both. */
function sectionsOf(blocks: readonly Block[]): Block[][] {
  const raw: Block[][] = [];
  let floor = Number.POSITIVE_INFINITY;
  for (const block of blocks) {
    if (raw.length === 0 || block.top <= floor) {
      raw.push([block]);
      floor = block.bottom;
    } else {
      raw[raw.length - 1]!.push(block);
      floor = Math.min(floor, block.bottom);
    }
  }
  const sections: Block[][] = [];
  for (const section of raw) {
    const last = sections[sections.length - 1];
    if (last !== undefined && !last.some((block) => section.some((other) => sharesColumn(block, other))))
      last.push(...section);
    else sections.push([...section]);
  }
  return sections;
}

const rounded = (value: number): number => Math.round(value * 100) / 100;

/** The form of a zone read as a table without rules and, for layouts cut by blocks, the edges of its sections, top
 *  first (the zone's top, each cut between two sections, the zone's bottom); no edges: the table's own rows. Undefined
 *  when the zone has not two columns of lines: it stays a table. */
export function zoneReading(zone: FormZone): ZoneReading | undefined {
  const cut = zone.cuts.length === 1 ? zone.cuts[0]! : undefined;
  if (cut === undefined || zone.rowEdges.length < 2) return undefined;
  const lines = linesOf(zone, cut);
  if (!lines.some((line) => line.column === 0) || !lines.some((line) => line.column === 1)) return undefined;
  const blocks = blocksOf(zone, lines, cut);
  if (isPairs(lines, blocks, zone.rowEdges.length - 1))
    return { form: hasRowOfBlocks(lines) ? "layouts" : "paragraphs" };
  const sections = sectionsOf(blocks);
  const bounds = sections.map((section) => {
    let top = Number.NEGATIVE_INFINITY;
    let bottom = Number.POSITIVE_INFINITY;
    for (const block of section) {
      top = Math.max(top, block.top);
      bottom = Math.min(bottom, block.bottom);
    }
    return { top, bottom };
  });
  const cuts = bounds.slice(1).map((bound, index) => rounded((bounds[index]!.bottom + bound.top) / 2));
  return { form: "layouts", edges: [zone.rowEdges[0]!, ...cuts, zone.rowEdges[zone.rowEdges.length - 1]!] };
}
