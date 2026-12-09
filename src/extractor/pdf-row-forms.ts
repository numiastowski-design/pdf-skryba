/** THE FORM A TABLE WITHOUT RULES TAKES (owner's decision of 09/12/2026): a table the PDF draws stays a table; a zone
 *  WE cut into rows by the coordinates of its text (`../layout/coordinate-table.ts`, no rule) is published as
 *  - PARAGRAPHS in reading order when it holds PAIRS (a CV's years beside their titles, a label beside its value): each
 *    row's left text, then its right text, under it;
 *  - one LAYOUT per row when its pairs are ROWS OF BLOCKS (a cell of several lines on both sides of a row): the
 *    columns would be lost in paragraphs (report 014 p35, accepted on 09/12/2026);
 *  - LAYOUTS cut by blocks when the reading is NOT SURE it holds pairs (two paragraphs side by side, two addresses):
 *    a section ends at every height no block of text or picture crosses.
 *  Measured on 41 shapes of zones of 120 documents (09/12/2026): no signal alone tells pairs from texts side by side;
 *  pairs are sure when the line lengths of the two sides differ (symmetry) AND every split falls on a paragraph white
 *  or the zone has many rows. The bias, chosen: a short tight list (3 rows) comes out as layouts, not pairs.
 *  Decides: the form of a zone and, for layouts, its sections; how a rendered row takes that form. NOT here: reading the
 *  table (`../layout/coordinate-table.ts`), cutting the zones (`./pdf-row-zones.ts`). */
import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";

/** How the rows of a zone are published: paragraphs in order, or layouts (Confluence's layout sections). */
export type RowForm = "paragraphs" | "layouts";

/** How the layouts of a zone that is not sure are cut: one over the whole zone, by blocks with a picture joining the
 *  text facing it, or by blocks with a picture in a section of its own. A trial of 09/12/2026: the owner compares them. */
export type LayoutVariant = "one" | "joined" | "pictureAlone";

/** A line of a zone: its column and row in the table read by coordinates, its baseline, its x extent, its font size. */
export interface FormLine {
  column: number;
  row: number;
  y: number;
  x0: number;
  x1: number;
  size: number;
}

/** A picture of a zone: its column and its vertical extent. */
export interface FormPicture {
  column: number;
  top: number;
  bottom: number;
}

/** A zone to read: its lines (none above the table's first row), its rows, its pictures, its top and bottom. */
export interface FormZone {
  lines: readonly FormLine[];
  rows: number;
  pictures: readonly FormPicture[];
  top: number;
  bottom: number;
}

/** Starting values to calibrate, measured on 41 shapes of zones (09/12/2026):
 *   `SYMMETRY_MAX`    0.7  pairs ≤ 0.62 (n=30), two addresses and texts side by side ≥ 0.81 (n=5)
 *   `MIN_TIGHT_ROWS`  4    pairs whose splits fall on a line white: 3 to 34 rows (n=16); texts side by side 2 to 3 (n=6) */
const SYMMETRY_MAX = 0.7;
const MIN_TIGHT_ROWS = 4;
/** A paragraph white: twice the median line white, at least half a font size (`coordinate-table.ts#paragraphWhite`). */
const TWO_KINDS_RATIO = 2;
const PARAGRAPH_WHITE_EM = 0.5;
const ASCENT_EM = 0.78;
const DESCENT_EM = 0.22;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

const topOf = (line: FormLine): number => line.y + ASCENT_EM * line.size;
const bottomOf = (line: FormLine): number => line.y - DESCENT_EM * line.size;

/** A block of a column: lines closer than a paragraph white, or a picture. */
interface Block {
  column: number;
  top: number;
  bottom: number;
  lines: FormLine[];
  isPicture: boolean;
}

/** The blocks of a zone, top first. */
function blocksOf(zone: FormZone): Block[] {
  const columns = new Map<number, FormLine[]>();
  for (const line of zone.lines) columns.set(line.column, [...(columns.get(line.column) ?? []), line]);
  const sorted = [...columns.values()].map((lines) => [...lines].sort((a, b) => b.y - a.y));
  const whites = sorted.flatMap((lines) => lines.slice(1).map((line, index) => bottomOf(lines[index]!) - topOf(line)));
  const size = median(zone.lines.map((line) => line.size));
  const paragraph = Math.max(TWO_KINDS_RATIO * median(whites.filter((white) => white > 0)), PARAGRAPH_WHITE_EM * size);
  const blocks: Block[] = [];
  for (const lines of sorted) {
    let open: Block | undefined;
    for (const line of lines) {
      if (open !== undefined && open.bottom - topOf(line) < paragraph) {
        open.bottom = bottomOf(line);
        open.lines.push(line);
      } else {
        open = { column: line.column, top: topOf(line), bottom: bottomOf(line), lines: [line], isPicture: false };
        blocks.push(open);
      }
    }
  }
  for (const picture of zone.pictures) blocks.push({ ...picture, lines: [], isPicture: true });
  return blocks.sort((a, b) => b.top - a.top || a.column - b.column);
}

/** Whether a zone holds sure pairs: the line lengths of its first column and of the others differ, and its splits fall
 *  on paragraph whites or it has many rows. */
function isPairs(zone: FormZone, blocks: readonly Block[]): boolean {
  const columns = [...new Set(zone.lines.map((line) => line.column))].sort((a, b) => a - b);
  const lengths = columns.map((column) =>
    median(zone.lines.filter((line) => line.column === column).map((line) => (line.x1 - line.x0) / line.size)),
  );
  const first = lengths[0] ?? 0;
  const rest = Math.max(...lengths.slice(1));
  const symmetry = Math.min(first, rest) / Math.max(first, rest);
  // A split is tight when, in some column, the lines on both sides of it stand in one block.
  const isTight = blocks.some((block) =>
    block.lines.some((line, index) => index > 0 && line.row !== block.lines[index - 1]!.row),
  );
  return symmetry <= SYMMETRY_MAX && (!isTight || zone.rows >= MIN_TIGHT_ROWS);
}

/** Whether a row of a zone has a cell of several lines on two sides. */
function hasRowOfBlocks(zone: FormZone): boolean {
  for (let row = 0; row < zone.rows; row += 1) {
    const counts = new Map<number, number>();
    for (const line of zone.lines) if (line.row === row) counts.set(line.column, (counts.get(line.column) ?? 0) + 1);
    if ([...counts.values()].filter((count) => count >= 2).length >= 2) return true;
  }
  return false;
}

/** The sections of a zone cut by blocks: a section ends at every height no block crosses; two sections in turn join
 *  when their columns differ (a picture alone in the left column and text alone in the right), but a section holding a
 *  picture joins none in the picture-alone variant. */
function sectionsOf(blocks: readonly Block[], variant: LayoutVariant): Block[][] {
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
  const hasPicture = (section: readonly Block[]): boolean => section.some((block) => block.isPicture);
  for (const section of raw) {
    const last = sections[sections.length - 1];
    const isApart = last !== undefined && !last.some((block) => section.some((other) => other.column === block.column));
    const mayJoin = variant !== "pictureAlone" || (!hasPicture(last ?? []) && !hasPicture(section));
    if (last !== undefined && isApart && mayJoin) last.push(...section);
    else sections.push([...section]);
  }
  return sections;
}

const rounded = (value: number): number => Math.round(value * 100) / 100;

/** The form of a zone read as a table without rules and, for layouts cut by blocks, the edges of its sections, top
 *  first (the zone's top, each cut between two sections, the zone's bottom). No edges: the table's own rows. */
export function zoneReading(zone: FormZone, variant: LayoutVariant): { form: RowForm; edges?: number[] } {
  const blocks = blocksOf(zone);
  if (isPairs(zone, blocks)) return { form: hasRowOfBlocks(zone) ? "layouts" : "paragraphs" };
  if (variant === "one") return { form: "layouts", edges: [zone.top, zone.bottom] };
  const sections = sectionsOf(blocks, variant);
  const bottoms = sections.map((section) => Math.min(...section.map((block) => block.bottom)));
  const tops = sections.map((section) => Math.max(...section.map((block) => block.top)));
  const cuts = sections.slice(1).map((_, index) => rounded((bottoms[index]! + tops[index + 1]!) / 2));
  return { form: "layouts", edges: [zone.top, ...cuts, zone.bottom] };
}

/** A rendered row of a zone in the form of its zone: paragraphs, its cells' blocks in reading order; layouts, one
 *  section per row of its table, a column per cell. A row that is no table stays as it is. */
export function formedRow(row: readonly IRBlock[], form: RowForm, table: IRTable | undefined): IRBlock[] {
  if (table === undefined) return [...row];
  if (form === "paragraphs") return table.rows.flatMap((tableRow) => tableRow.cells.flatMap((cell) => cell.blocks));
  return table.rows.map((tableRow) => ({ kind: "columns", cells: tableRow.cells.map((cell) => [...cell.blocks]) }));
}
