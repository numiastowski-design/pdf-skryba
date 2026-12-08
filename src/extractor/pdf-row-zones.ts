/** THE ROWS OF A COLUMN ZONE (owner's rule, 08/12/2026: one column, one row; several columns, one row or more). A CV's
 *  years beside their titles: read as two columns, the years came out as one paragraph, « 2018 2017 2015 2001 », away
 *  from their titles.
 *  1. An ARTICLE has prose on every side of its line (`./pdf-page-columns.ts#isProse`): one row, read column by column.
 *  2. Elsewhere a ROW opens under each white that crosses the line with text on both sides below it; text with nothing
 *     facing it stays in the row above (a title on two lines beside one year). Only the crossing white is read: a cell
 *     may hold several lines beside one, on either side.
 *  3. A row starts with one line on each side, on one baseline. Any other start abstains, and the zone stays one row: a
 *     sidebar on its own line spacing has crossing whites by chance, and rows there would cut it into pieces.
 *  4. Each row is a zone of its own for the reading (`./pdf-bands.ts`); their one-row tables are then one table.
 *  Tried then dropped (08/12/2026): reading the rows across as plain lines. Two addresses side by side came out mixed,
 *  line by line (invoice 15: « ATELIER MIKSUMIA Facture adressee a »).
 *  5. A white much thinner than the zone's usual row white opens no row (`TWO_KINDS_RATIO`): the white between the lines
 *     of two cells that both run over several lines.
 *  Written limits: a zone of several cuts, of a cut that steps, or that holds zones is left as it is; where the rows
 *  stand as close as the lines, two cells that both run over two lines are two rows.
 *  Decides: the rows of a zone, the bands of a run grouped into rows, and the merge of their tables. NOT here: the lines (`layout/page-columns.ts`), the zones
 *  (`./pdf-zone-tree.ts`), the reading (`./pdf-bands.ts`), the cells (`./pdf-image-anchors.ts`).
 *  PURE: no I/O, no clock, no randomness. */

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import {
  ASCENT_EM,
  declaredZones,
  DESCENT_EM,
  isProse,
  pageColumnsOf,
  rowsMeet,
  SAME_ROW_PT,
} from "./pdf-page-columns";
import { isArticleDocument } from "./pdf-article-verdict";
import type { ColumnLine } from "../layout/page-columns";
import type { DeclaredZone } from "./pdf-bands";
import type { PdfSourcePage, PdfTextRun } from "./pdf-source";
import type { PdfPageSignals } from "./pdf-table-detector";

type Run = PdfSourcePage["runs"][number];

/** One line of text on one side of the column line. */
interface SideLine {
  isLeft: boolean;
  baseline: number;
  top: number;
  bottom: number;
}

/** The lines of one side, one per baseline. */
function sideLines(runs: readonly Run[], isLeft: boolean): SideLine[] {
  const lines = new Map<number, SideLine>();
  for (const run of runs) {
    const key = Math.round(run.y / SAME_ROW_PT);
    const top = run.y + ASCENT_EM * run.fontSize;
    const bottom = run.y - DESCENT_EM * run.fontSize;
    const line = lines.get(key);
    if (line === undefined) lines.set(key, { isLeft, baseline: run.y, top, bottom });
    else {
      line.top = Math.max(line.top, top);
      line.bottom = Math.min(line.bottom, bottom);
    }
  }
  return [...lines.values()];
}

/** The lines between two crossing whites, top first: lines whose heights overlap are one band. */
function bandsOf(lines: readonly SideLine[]): SideLine[][] {
  const bands: SideLine[][] = [];
  /** The lowest point of the open band. */
  let floor = Number.POSITIVE_INFINITY;
  for (const line of [...lines].sort((a, b) => b.top - a.top)) {
    if (bands.length === 0 || line.top < floor) {
      bands.push([line]);
      floor = line.bottom;
    } else {
      bands[bands.length - 1]!.push(line);
      floor = Math.min(floor, line.bottom);
    }
  }
  return bands;
}

/** Starting value to calibrate: the crossing whites with text on both sides below them are of two kinds, between lines
 *  and between rows, when the tallest is this many times the thinnest; only those above the middle of the two then open
 *  a row. Measured 08/12/2026 on the borderless table 17, whose cells run over two and three lines: 2 pt between its
 *  lines, 14 to 18 pt between its rows (ratio 7 to 9). On the CV every one is 3.4 to 3.5 pt (ratio 1.03): one kind.
 *  The bias, chosen: a zone whose rows stand at two distances (a wider white between two groups of rows) keeps its
 *  widest whites only, and comes out in fewer, taller rows. */
const TWO_KINDS_RATIO = 2;

/** The heights where a row opens under the first one, each in the middle of its crossing white; none when the bands
 *  are not rows (rule 3 above), or are one row. */
function splitsOf(bands: readonly SideLine[][]): number[] {
  const isFaced = (band: readonly SideLine[]): boolean =>
    band.some((line) => line.isLeft) && band.some((line) => !line.isLeft);
  // Text above the first row has no row to stay in.
  if (bands.length === 0 || !isFaced(bands[0]!)) return [];
  const topOf = (band: readonly SideLine[]): number => Math.max(...band.map((line) => line.top));
  const bottomOf = (band: readonly SideLine[]): number => Math.min(...band.map((line) => line.bottom));
  const whites = bands.map((band, index) => (index === 0 ? 0 : bottomOf(bands[index - 1]!) - topOf(band)));
  const faced = whites.filter((_, index) => index > 0 && isFaced(bands[index]!)).sort((x, y) => x - y);
  if (faced.length === 0) return [];
  const thinnest = faced[0]!;
  const tallest = faced[faced.length - 1]!;
  const least = tallest >= TWO_KINDS_RATIO * thinnest ? (thinnest + tallest) / 2 : 0;
  const splits: number[] = [];
  for (const [index, band] of bands.entries()) {
    if (!isFaced(band) || (index > 0 && whites[index]! < least)) continue;
    const left = band.filter((line) => line.isLeft);
    const right = band.filter((line) => !line.isLeft);
    if (left.length > 1 || right.length > 1) return [];
    if (Math.abs(left[0]!.baseline - right[0]!.baseline) > SAME_ROW_PT) return [];
    if (index > 0) splits.push(topOf(band) + whites[index]! / 2);
  }
  return splits;
}

/** The heights where the runs of two sides open a new row together, top first (rules 2, 3 and 5 above). */
export function alignedRows(left: readonly Run[], right: readonly Run[]): number[] {
  return splitsOf(bandsOf([...sideLines(left, true), ...sideLines(right, false)]));
}

/** The heights where the text on the two sides of a column line opens a new row, top first; none for an article, or
 *  when the sides are not rows. */
export function rowSplits(page: PdfSourcePage): (line: Pick<ColumnLine, "x" | "top" | "bottom">) => number[] {
  const runs = page.runs.filter((run) => !run.isRotated && run.text.trim() !== "");
  return ({ x, top, bottom }) => {
    const within = runs.filter((run) => run.y <= top && run.y >= bottom);
    const left = within.filter((run) => run.x + run.width <= x);
    const right = within.filter((run) => run.x >= x);
    if (left.length === 0 || right.length === 0) return [];
    if (isProse(left, x) && isProse(right)) return [];
    return alignedRows(left, right);
  };
}

/** The zones with each zone of rows cut into one zone per row, marked as one group (`DeclaredZone.rows`). */
export function splitIntoRows(zones: readonly DeclaredZone[], splitsAt: ReturnType<typeof rowSplits>): DeclaredZone[] {
  return zones.flatMap((zone, group) => {
    if (zone.cuts.length !== 1 || zone.steps !== undefined || zone.inner !== undefined) return [zone];
    const splits = splitsAt({ x: zone.cuts[0]!, top: zone.top, bottom: zone.bottom });
    if (splits.length === 0) return [zone];
    const edges = [zone.top, ...splits, zone.bottom];
    return edges.slice(1).map((bottom, row) => ({ ...zone, top: edges[row]!, bottom, rows: group }));
  });
}

/** A block list that is one plain table (no width, no cell across rows or columns, as many cells in each row): the
 *  table. One row for a row of cells; several when the row came out as numbered items (`./pdf-image-anchors.ts`). */
function plainTable(blocks: readonly IRBlock[]): IRTable | undefined {
  const table = blocks.length === 1 ? blocks[0]! : undefined;
  if (table?.kind !== "table" || table.width !== undefined || table.rows.length === 0) return undefined;
  const width = table.rows[0]!.cells.length;
  const isPlain = table.rows.every(
    (row) =>
      row.cells.length === width && row.cells.every((cell) => cell.rowspan === undefined && cell.colspan === undefined),
  );
  return isPlain ? table : undefined;
}

/** The blocks of some rendered rows, the rows of one group (`DeclaredZone.rows`) in one table: a row joins the table
 *  before it when both are one plain table, of as many cells, in the same group. */
export function mergeRowTables(rendered: readonly IRBlock[][], groups: readonly (number | undefined)[]): IRBlock[] {
  const blocks: IRBlock[] = [];
  /** The table the next row may join, and its group. */
  let open: { table: IRTable; group: number } | undefined;
  rendered.forEach((row, index) => {
    const group = groups[index];
    const plain = group === undefined ? undefined : plainTable(row);
    if (plain === undefined || group === undefined) {
      blocks.push(...row);
      open = undefined;
    } else if (open?.group === group && open.table.rows[0]!.cells.length === plain.rows[0]!.cells.length) {
      const widths = open.table.columnWidths;
      const more = plain.columnWidths;
      open.table = {
        ...open.table,
        rows: [...open.table.rows, ...plain.rows],
        // Each column as wide as its widest part.
        ...(widths === undefined || more === undefined
          ? {}
          : { columnWidths: widths.map((width, column) => Math.max(width, more[column] ?? width)) }),
      };
      blocks[blocks.length - 1] = open.table;
    } else {
      // The first table's own marks stay (numbered items carry theirs).
      open = { table: plain, group };
      blocks.push(open.table);
    }
  });
  return blocks;
}

/** The zones of every page of a document that has some, by page. An ARTICLE (`./pdf-article-verdict.ts`) has its columns searched again
 *  without the thin rules, and no rows. Elsewhere each zone of rows is cut into one zone per row, marked as one group
 *  (`DeclaredZone.rows`).
 *  The bias, chosen: in an article, a borderless table held by rules reads as columns, and a small table (a
 *  programme, a ranking) gets no rows; an article's columns are searched twice. */
export function documentZones(pages: readonly PdfSourcePage[], signals: PdfPageSignals): Map<number, DeclaredZone[]> {
  const columns = pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals).columns);
  const isArticle = isArticleDocument(
    pages.map((page, pageIndex) => ({ runs: page.runs, columns: columns[pageIndex]! })),
  );
  const zonesByPage = new Map<number, DeclaredZone[]>();
  pages.forEach((page, pageIndex) => {
    const zones = isArticle
      ? declaredZones(pageColumnsOf(page, pageIndex, signals, true).columns, rowsMeet(page))
      : splitIntoRows(declaredZones(columns[pageIndex]!, rowsMeet(page)), rowSplits(page));
    if (zones.length > 0) zonesByPage.set(pageIndex, zones);
  });
  return zonesByPage;
}

/** The bands of a run grouped into table rows: on declared zones, one row per zone; otherwise a band whose column does
 *  not rise above the previous one's opens the next row. */
export const groupIntoRows = (
  bands: readonly PdfTextRun[][][],
  findColumn: (lines: PdfTextRun[][]) => number,
  zoneOf?: (band: PdfTextRun[][]) => number | undefined,
): PdfTextRun[][][][] => {
  const rows: PdfTextRun[][][][] = [];
  let previous = Number.POSITIVE_INFINITY;
  let previousZone: number | undefined;
  for (const band of bands) {
    const zone = zoneOf?.(band);
    if (zone !== undefined) {
      if (rows.length > 0 && zone === previousZone) rows[rows.length - 1]!.push(band);
      else rows.push([band]);
      previousZone = zone;
      previous = Number.POSITIVE_INFINITY;
      continue;
    }
    previousZone = undefined;
    const column = findColumn(band);
    if (column > previous) rows[rows.length - 1]!.push(band);
    else rows.push([band]);
    previous = column;
  }
  return rows;
};
