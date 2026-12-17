/** THE ROWS OF A COLUMN ZONE (owner's rule, 08/12/2026: one column, one row; several columns, one row or more). A CV's
 *  years beside their titles: read as two columns, the years came out as one paragraph, « 2018 2017 2015 2001 », away
 *  from their titles.
 *  1. A zone with PROSE on both sides of each of its cuts (`columns/pdf-article-verdict.ts#isProseColumn`: full lines, ten
 *     font sizes long) is read column by column. The fill alone took a column of right-aligned figures for prose.
 *     Accepted limit (14/12/2026): it is published as a one-row table, so its photos sit in the cells (booklet p13).
 *     Accepted limit (16/12/2026): a figures table whose columns end against the zone's cut fills its sides as prose
 *     does (`05-canada` p9, « Cash Flow Realized on Loans »: labels and right-aligned figures reach the cut at 223.6 pt
 *     on every line), and is published as one row of columns: no word lost, its rows not read.
 *     Tried and dropped the same day: a page layout instead (nine pages moved); the publisher's wiki degrades a
 *     layout inside a tab, and a PDF is published one tab per page (`page-plan/pdf-image-anchors.ts`).
 *     Accepted limit (16/12/2026): a figures statement on a page that has NO column zone is not read here at all, and
 *     its rows are published as paragraphs, every word kept (`documentZones` gives none): 17-fr p11 and its twin 05
 *     p11 (« Tableau des flux de trésorerie liés au Trésor », the statement under a title, its note across the page
 *     under it), 17-fr p17 (the credit-quality table under a page of prose). Why the page columns find no zone there is
 *     not isolated.
 *  2. Elsewhere the zone is a TABLE read by the coordinates of its text (`tables/coordinates/coordinate-table.ts`): its own column
 *     separators replace the zone's cuts, and each of its rows is a zone of its own for the reading
 *     (`reading/pdf-bands.ts`); their one-row tables are then one table. The lines above its first row leave the zone.
 *  3. No table found there, or a contents list (`./pdf-contents-rows.ts` gives each entry its row): the zone stays as
 *     it is. Without table, a cut that only passes between words (`tables/coordinates/coordinate-table.ts#isWordSpaceCut`) goes;
 *     with none left, the zone goes and its lines read whole (a booklet's « Digital services | et B&B »).
 *  3 bis. A table ends at its closing rule (`closingRule`): the lowest rule across the zone's whole text, when ONE line
 *     is left under it in the zone, a white of a line or more away (`RULE_CLEARANCE_EM`). That line is the next block's
 *     (a CV, 08/12/2026: the next job's « SOCIETE GENERALE | 2015 » under the job's bottom border was a row of its
 *     table); the zone stops at the rule. More lines under it are the body of a table ruled under its header; a line
 *     right under it is a total under its rule: the zone stays.
 *  3 ter. The rules across the zone's whole text, give or take `RULE_REACH_PT`, go to the table reading with what each
 *     text says (`tables/coordinates/coordinate-table.ts`, rule 7: a ruled table of figures reads its rows by rules and neighbours).
 *  4. Nor a table whose columns are all full lines with about one line per row: texts side by side (`isSideBySide`).
 *  4 bis. A row the table says is LONE (a title or a caption alone in the first column between two tables) gets no zone:
 *     its lines read whole, and the rows under it are another table.
 *  4 ter. A column of the table that holds only bullets alone is no column (`isBulletColumn`): a list whose bullet stands
 *     1.2 em left of its items passes the word-space rule (report 23 p3, 08/12/2026: « • | 75-79 ans » in a table).
 *     The cut goes; with none left, the zone stays as it is.
 *  5. Nor a table across a cut of the zone whose two sides are each a table of their own, with rows that do not open
 *     at the same heights (`ROW_AGREEMENT_PT`): two columns of independent blocks on one line grid (a catalogue's two
 *     columns of lots, 08/12/2026: the across table opened a row only where both sides happened to, lots 94 to 96 in
 *     one row). Two readings must agree; the zone stays as it is.
 *  6. The rows of a group make one table (`mergeRowTables`); a row with text in its first column only, rendered as
 *     paragraphs, joins the group's open table as a row (`oneCellRow`): a group label of a figures statement (report 17
 *     p8, 09/12/2026: « Prêts » cut the statement in three tables). A row with text in ANOTHER column only joins it
 *     too, and opens the table when the group's next row is a table of as many columns: the header of a value column
 *     over an empty first cell (report 55 p26: « Number of Requests » was a paragraph above its table).
 *  Written limit (17/12/2026), rule 6: a block of labels and values above an item table, in the same zone, joins it
 *  (15-Facture p1: « Numero de facture | | F-2026-0147 | » and three more rows, then the item table's header
 *  « Designation | Qte | PU HT | Total HT » in the middle of one table). What would part them, a white of two lines
 *  and a bold header row under it, is not read here; every word is kept.
 *  Tried then dropped (09/12/2026), rule 6: any row in one column other than the first joining a table (report 17 p8:
 *  the title of a second table, its middle in the second column, became a cell and made one table of two). A row
 *  whose text runs over a cut stands in no column (`rowPlaceOf`).
 *  Tried then dropped (08/12/2026): reading the rows across as plain lines (two addresses side by side came out mixed,
 *  line by line); rows read on the two sides of ONE cut only (a zone of several cuts was left in columns: the figures
 *  of an invoice stacked by column, away from their labels); no table of two columns with a row whose one-line cells
 *  stand more than half a line apart (a letter's two addresses, paired line by line, at 0.67 line: a CV's label set
 *  0.92 line under its value lost its row; the discriminant is not defined, the letter keeps its pairing).
 *  A zone whose cut steps, or that holds zones, is read the same way, on its whole text: a short gutter inside a
 *  figures table made the zone hold another, and it stayed in columns (an annual report's note, 08/12/2026).
 *  Decides: the zones of a document's pages, the bands of a run grouped into rows, and the merge of their tables. NOT
 *  here: the lines (`columns/page-columns.ts`), the zones (`columns/pdf-zone-tree.ts`), the table's geometry
 *  (`tables/coordinates/coordinate-table.ts`), the reading (`reading/pdf-bands.ts`), the cells (`./pdf-image-anchors.ts`).
 *  PURE: no I/O, no clock, no randomness. */

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import { declaredZones, isArticleDocument, isProse, isProseColumn, pageColumnsOf, rowsMeet } from "../columns";
import { isFramedSideBySide, isSideBySideBlocks, type Frame } from "./families/side-by-side-blocks";
import { ASCENT_EM, BULLET, DESCENT_EM, SAME_ROW_PT } from "./pdf-row-rules";
import { computeMaximum, computeMinimum } from "../util";
import { isContentsColumn } from "./pdf-contents-rows";
import { coordinateTable, isWordSpaceCut, type CoordinateTable } from "../tables";
import type { ColumnText } from "../columns";
import type { DeclaredZone, RowForm, RowPlace } from "../model";
import { cellOfLines } from "../images";
import { formedRow } from "./pdf-formed-rows";
import { zonesAroundTitles } from "./pdf-row-titles";
import { zoneReading, type ZoneReading } from "./pdf-row-forms";
import type { PdfSourcePage, PdfTextRun } from "../extractor/pdf-source";
import type { VisibleMark } from "../extractor/pdf-visible-marks";
import type { PdfPageSignals } from "../tables";

type Run = PdfSourcePage["runs"][number];

/** Whether the text on both sides of every cut of a zone is prose (rule 1): each side is the column next to the cut. */
function isProseZone(cuts: readonly number[], runs: readonly Run[]): boolean {
  return cuts.every((cut, index) => {
    const before = cuts[index - 1] ?? Number.NEGATIVE_INFINITY;
    const after = cuts[index + 1] ?? Number.POSITIVE_INFINITY;
    const left = runs.filter((run) => run.x + run.width <= cut && run.x >= before);
    const right = runs.filter((run) => run.x >= cut && run.x + run.width <= after);
    return isProseColumn(left, cut) && isProseColumn(right);
  });
}

/** Whether the last column of a zone may be the page numbers of a contents list (`./pdf-contents-rows.ts`, which
 *  gives each entry its row): such a zone is left to it. */
function isContentsZone(cuts: readonly number[], runs: readonly Run[]): boolean {
  const last = computeMaximum(cuts, (cut) => cut);
  const lines = new Map<number, Run[]>();
  const facing = new Set<number>();
  for (const run of runs) {
    const key = Math.round(run.y / SAME_ROW_PT);
    if (run.x + run.width / 2 < last) facing.add(key);
    else {
      const line = lines.get(key);
      if (line === undefined) lines.set(key, [run]);
      else line.push(run);
    }
  }
  const sorted = [...lines.entries()].sort((a, b) => b[0] - a[0]);
  return isContentsColumn(
    sorted.map(([key, line]) => ({
      text: [...line]
        .sort((a, b) => a.x - b.x)
        .map((run) => run.text.trim())
        .join(" "),
      isFacing: facing.has(key) || facing.has(key - 1) || facing.has(key + 1),
    })),
  );
}

/** Starting value to calibrate: a table found in prose columns has about one line per row. Measured on 117 documents
 *  (08/12/2026), among the tables whose every column has full lines: texts side by side 1.15 to 1.20 (four criteria
 *  of a report, four authors of a programme, two columns of a composition test), tables 1.86 to 7.5 (CVs, a welcome
 *  booklet, a plan's requirements). */
const SIDE_BY_SIDE_LINES_PER_ROW = 1.5;

/** Whether a table found in a zone is texts side by side (rule 4): every one of its columns has full lines
 *  (`columns/pdf-page-columns.ts#isProse`, to the separator it stands left of) and nearly every line opens a row. The zone's
 *  own cut may see only the last gutter: three columns on its left read as one long, the narrow one on its right too
 *  short to pass for prose (`06` p119: 7.7 font sizes, the threshold 10). */
function isSideBySide(table: CoordinateTable, runs: readonly Run[]): boolean {
  const top = table.top ?? Number.POSITIVE_INFINITY;
  const within = runs.filter((run) => run.y <= top);
  const cuts = [...table.cuts].sort((a, b) => a - b);
  const bounds = [Number.NEGATIVE_INFINITY, ...cuts, Number.POSITIVE_INFINITY];
  const columns: Run[][] = cuts.map(() => []).concat([[]]);
  for (const run of within) {
    let best = 0;
    let most = Number.NEGATIVE_INFINITY;
    for (let column = 0; column < columns.length; column += 1) {
      const overlap = Math.min(run.x + run.width, bounds[column + 1]!) - Math.max(run.x, bounds[column]!);
      if (overlap > most) [best, most] = [column, overlap];
    }
    columns[best]!.push(run);
  }
  const lines = new Set(within.map((run) => Math.round(run.y / SAME_ROW_PT))).size;
  return (
    lines <= SIDE_BY_SIDE_LINES_PER_ROW * (table.splits.length + 1) &&
    columns.every((column, index) => column.length > 0 && isProse(column, cuts[index]))
  );
}

/** The tables one zone may break into at its lone rows, to number their groups apart. */
const MAX_TABLE_PARTS = 1_000;

/** Two row starts this close are one (rule 5): the `COORDINATE_SAME_LINE_PT` of `tables/coordinates/coordinate-table.ts`. */
const ROW_AGREEMENT_PT = 2;

/** Rule 5: does a cut of the zone have, on each side, a table of its own whose rows open at other heights? */
function hasIndependentSides(cuts: readonly number[], texts: readonly ColumnText[]): boolean {
  return cuts.some((cut, index) => {
    const before = cuts[index - 1] ?? Number.NEGATIVE_INFINITY;
    const after = cuts[index + 1] ?? Number.POSITIVE_INFINITY;
    const left = coordinateTable(texts.filter((text) => text.xMax <= cut && text.xMin >= before));
    const right = coordinateTable(texts.filter((text) => text.xMin >= cut && text.xMax <= after));
    if (left === undefined || right === undefined) return false;
    const [fewer, more] = left.splits.length <= right.splits.length ? [left, right] : [right, left];
    if (fewer.splits.length === 0) return false;
    return !fewer.splits.every((split) => more.splits.some((other) => Math.abs(other - split) <= ROW_AGREEMENT_PT));
  });
}

/** A zone found no table, without its cuts that only pass between words (rule 3); none left: no zone. A cut that steps
 *  or a zone that holds zones stays as it is. */
function withoutWordSpaceCuts(zone: DeclaredZone, texts: readonly ColumnText[]): DeclaredZone[] {
  if (zone.steps !== undefined || zone.inner !== undefined) return [zone];
  const cuts = zone.cuts.filter((cut) => !isWordSpaceCut(texts, cut));
  if (cuts.length === zone.cuts.length) return [zone];
  return cuts.length === 0 ? [] : [{ ...zone, cuts }];
}

/** Whether the texts between a cut and the one before it are all a bullet alone (rule 4 ter). */
function isBulletColumn(cuts: readonly number[], index: number, within: readonly PdfTextRun[]): boolean {
  const before = cuts[index - 1] ?? Number.NEGATIVE_INFINITY;
  const column = within.filter((run) => run.x + run.width / 2 < cuts[index]! && run.x + run.width / 2 > before);
  return column.length > 0 && column.every((run) => run.text.replace(BULLET, "") === "");
}

/** A rule is at most this thick (rule 3 bis): Word draws a table border 0.5 pt thick. */
const MAX_RULE_PT = 1.5;
/** Or a flat filled bar, its pieces joined: at most `BAR_MAX_PT` thick and `BAR_MIN_RATIO` times longer than thick.
 *  Copied, values unchanged, from the columns' `columns/pdf-page-columns.ts#isRule` on 16/12/2026 (an annual report
 *  draws the rules of its figures as bars 3 to 4 pt thick, 08/12/2026); now the row zones' own. `05-canada` p10: the
 *  bar under each statement's header, 2.4 pt by 371 pt in eleven pieces (some 2.4 pt long), was no rule, and rule 7
 *  of the coordinate table set the header in the statement's first row. */
const BAR_MAX_PT = 6;
const BAR_MIN_RATIO = 20;
/** Pieces of one rule, at most this far apart along it and across it: Word cuts a border at each cell edge. */
const RULE_JOINT_PT = 1;

/** The x a page's rules cover at one height, one entry per rule, pieces joined (rule 3 bis), inside a zone. */
function rulesWithin(marks: readonly VisibleMark[], zone: DeclaredZone): { y: number; from: number; to: number }[] {
  const flats = marks
    .filter((mark) => mark.kind !== "image" && mark.yMax - mark.yMin <= BAR_MAX_PT)
    .map((mark) => ({
      y: (mark.yMin + mark.yMax) / 2,
      from: mark.xMin,
      to: mark.xMax,
      low: mark.yMin,
      high: mark.yMax,
    }))
    .filter((rule) => rule.y < zone.top && rule.y > zone.bottom)
    .sort((a, b) => a.y - b.y || a.from - b.from);
  const joined: (typeof flats)[number][] = [];
  for (const flat of flats) {
    const last = joined.at(-1);
    if (last !== undefined && Math.abs(flat.y - last.y) <= RULE_JOINT_PT && flat.from <= last.to + RULE_JOINT_PT) {
      last.to = Math.max(last.to, flat.to);
      last.low = Math.min(last.low, flat.low);
      last.high = Math.max(last.high, flat.high);
    } else joined.push({ ...flat });
  }
  const isRule = (bar: (typeof flats)[number]): boolean =>
    bar.high - bar.low <= MAX_RULE_PT ||
    (bar.high - bar.low <= BAR_MAX_PT && bar.to - bar.from >= BAR_MIN_RATIO * (bar.high - bar.low));
  return joined.filter(isRule).map(({ y, from, to }) => ({ y, from, to }));
}

/** A rule across the text may stop this short of it (rule 3 ter): report 55 p26's borders start 0.3 pt right of its
 *  titles. A value to calibrate. */
const RULE_REACH_PT = 1;

/** The heights of the rules across the whole of some runs, inside a zone (rule 3 ter). */
function rulesAcross(marks: readonly VisibleMark[], zone: DeclaredZone, within: readonly Run[]): number[] {
  if (within.length === 0) return [];
  const left = computeMinimum(within, (run) => run.x);
  const right = computeMaximum(within, (run) => run.x + run.width);
  return rulesWithin(marks, zone)
    .filter((rule) => rule.from <= left + RULE_REACH_PT && rule.to >= right - RULE_REACH_PT)
    .map((rule) => rule.y);
}

/** A value to calibrate (rule 3 bis), measured 08/12/2026: from a rule to the letters of the line under it, a total
 *  stands 0.23 font size away (report 05 p7), the next block 1.8 (a CV's next job). */
const RULE_CLEARANCE_EM = 1;

/** Where a zone's table ends at its closing rule (rule 3 bis); undefined when it does not. */
function closingRule(
  zone: DeclaredZone,
  within: readonly PdfTextRun[],
  marks: readonly VisibleMark[],
): number | undefined {
  if (within.length === 0 || zone.steps !== undefined || zone.inner !== undefined) return undefined;
  const left = computeMinimum(within, (run) => run.x);
  const right = computeMaximum(within, (run) => run.x + run.width);
  const across = rulesWithin(marks, zone).filter((rule) => rule.from <= left && rule.to >= right);
  const lowest = across[0]?.y;
  if (lowest === undefined || !within.some((run) => run.y > lowest)) return undefined;
  const under = within.filter((run) => run.y < lowest);
  const baselines = under.map((run) => run.y);
  if (
    under.length === 0 ||
    computeMaximum(baselines, (y) => y) - computeMinimum(baselines, (y) => y) > ROW_AGREEMENT_PT
  )
    return undefined;
  const isAway = under.every((run) => lowest - (run.y + ASCENT_EM * run.fontSize) >= RULE_CLEARANCE_EM * run.fontSize);
  return isAway ? lowest : undefined;
}

/** The form of a table read without rules (`./pdf-row-forms.ts`): its pieces of text and the page's pictures. */
function readingOf(
  table: CoordinateTable,
  rowEdges: readonly number[],
  within: readonly Run[],
  marks: readonly VisibleMark[],
): ZoneReading | undefined {
  return zoneReading({
    texts: within.map((run) => ({ y: run.y, x0: run.x, x1: run.x + run.width, size: run.fontSize })),
    pictures: marks
      .filter((mark) => mark.kind === "image")
      .map((mark) => ({ x0: mark.xMin, x1: mark.xMax, top: mark.yMax, bottom: mark.yMin })),
    cuts: table.cuts,
    rowEdges,
    lone: table.lone ?? [],
  });
}

/** A zone's runs as the coordinate table reads them. */
const textsOf = (within: readonly Run[]): ColumnText[] =>
  within.map((run) => ({
    xMin: run.x,
    xMax: run.x + run.width,
    yMin: run.y - DESCENT_EM * run.fontSize,
    yMax: run.y + ASCENT_EM * run.fontSize,
    baseline: run.y,
    fontSize: run.fontSize,
    text: run.text,
  }));

/** A zone read as a table (rules 2 to 5): one zone per row, on the table's own separators, marked as its group's parts
 *  from `firstPart` on, and how many parts it used; undefined when the zone is no table. */
function tableRowsOf(
  zone: DeclaredZone,
  within: readonly Run[],
  marks: readonly VisibleMark[],
  group: number,
  firstPart: number,
): { zones: DeclaredZone[]; parts: number } | undefined {
  const texts = textsOf(within);
  const read = coordinateTable(texts, rulesAcross(marks, zone, within));
  const cuts = read?.cuts.filter((_, index) => !isBulletColumn(read.cuts, index, within)) ?? [];
  const table = read === undefined || cuts.length === 0 ? undefined : { ...read, cuts };
  if (table === undefined || isSideBySide(table, within) || hasIndependentSides(zone.cuts, texts)) return undefined;
  // Two readings of the columns that disagree: the zone stays as the page columns found it (`./families/`).
  if (isSideBySideBlocks(zone.cuts, table.cuts, texts)) return { zones: [{ ...zone, blocks: true }], parts: 1 };
  const rowEdges = [table.top ?? zone.top, ...table.splits, zone.bottom];
  const reading = table.ruled === true ? undefined : readingOf(table, rowEdges, within, marks);
  const edges = reading?.edges ?? rowEdges;
  const form: { form?: RowForm } = reading === undefined ? {} : { form: reading.form };
  // A lone row (a title between two tables, `CoordinateTable.lone`) gets no zone, so its lines read whole; the rows
  // under it are another table (another group). Groups stay apart from one zone to the next.
  const lone = new Set(reading?.edges === undefined ? table.lone : []);
  let part = firstPart;
  const zones = edges.slice(1).flatMap((bottom, row) => {
    if (lone.has(row)) {
      part += 1;
      return [];
    }
    return [{ top: edges[row]!, bottom, cuts: table.cuts, rows: group * MAX_TABLE_PARTS + part, ...form }];
  });
  return { zones, parts: part - firstPart + 1 };
}

/** The zone read as tables around its titles (`./pdf-row-titles.ts`), each part a table of its own; undefined when
 *  it holds no title, or when a part with text reads as no table (two readings must agree). */
function tablesAroundTitles(
  zone: DeclaredZone,
  within: readonly Run[],
  marks: readonly VisibleMark[],
  group: number,
): DeclaredZone[] | undefined {
  const parts = zonesAroundTitles(zone, within);
  if (parts === undefined) return undefined;
  const zones: DeclaredZone[] = [];
  let next = 0;
  for (const part of parts) {
    const read = tableRowsOf(
      part,
      within.filter((run) => run.y < part.top && run.y > part.bottom),
      marks,
      group,
      next,
    );
    if (read === undefined) return undefined;
    zones.push(...read.zones);
    next += read.parts;
  }
  return zones;
}

/** The zones of a page with each zone that is a table cut into one zone per row, on the table's own separators,
 *  marked as one group (`DeclaredZone.rows`). */
export function tableZones(
  zones: readonly DeclaredZone[],
  page: PdfSourcePage,
  marks: readonly VisibleMark[] = [],
  frames: readonly Frame[] = [],
): DeclaredZone[] {
  const runs = page.runs.filter((run) => !run.isRotated && run.text.trim() !== "");
  return zones.flatMap((declared, group) => {
    const inDeclared = runs.filter((run) => run.y <= declared.top && run.y >= declared.bottom);
    const rule = closingRule(declared, inDeclared, marks);
    const zone = rule === undefined ? declared : { ...declared, bottom: rule };
    const within = rule === undefined ? inDeclared : inDeclared.filter((run) => run.y >= rule);
    // Two framed blocks side by side are one row of cells, never a table (`./families/side-by-side-blocks.ts`).
    if (frames.length > 1 && isFramedSideBySide(zone.cuts, frames, textsOf(within))) return [{ ...zone, blocks: true }];
    if (isProseZone(zone.cuts, within) || isContentsZone(zone.cuts, within)) return [zone];
    return (
      tablesAroundTitles(zone, within, marks, group) ??
      tableRowsOf(zone, within, marks, group, 0)?.zones ??
      withoutWordSpaceCuts(zone, textsOf(within))
    );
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

/** Where a row of bands stands in its zone of rows; undefined outside one. A row of ONE band placed right of the first
 *  column whose text runs over a cut of the zone stands in no column (-1): a title over a table, no cell of it (report
 *  17 p8: the title of a second table, x 54 to 436, has its middle in the second column). */
export function rowPlaceOf(zones: readonly DeclaredZone[], bands: readonly PdfTextRun[][][]): RowPlace | undefined {
  const cells = bands.map((band) => cellOfLines(zones, band));
  // A row of layouts may open on a picture's band, which has no text: its place is its first band of text's.
  const first = cells[0] ?? cells.find((cell) => cell?.form !== undefined);
  if (first?.rows === undefined || first.width === undefined) return undefined;
  const columns = cells.map((cell) => cell?.band ?? -1);
  // In a zone with a form, a band over the cut comes out as it is wherever it starts: no half of a layout.
  if (bands.length === 1 && (columns[0]! > 0 || first.form !== undefined)) {
    const runs = bands[0]!.flat(2).filter((run) => run.text.trim() !== "");
    const cuts = zones.find((zone) => zone.rows === first.rows)?.cuts ?? [];
    const isAcross = cuts.some((cut) => runs.some((run) => run.x < cut) && runs.some((run) => run.x + run.width > cut));
    if (isAcross) columns[0] = -1;
  }
  return { group: first.rows, width: first.width, columns, ...(first.form === undefined ? {} : { form: first.form }) };
}

/** A one-row table with an empty cell for each column of its zone that holds no text in that row: a figures table
 *  whose label cell or dash is missing keeps each figure under its column. As it is when its cells are not the row's
 *  bands. */
function padded(table: IRTable, place: RowPlace): IRTable {
  const cells = table.rows[0]!.cells;
  const isPlaced =
    table.rows.length === 1 &&
    cells.length === place.columns.length &&
    cells.length < place.width &&
    place.columns.every(
      (column, index) => column >= 0 && column < place.width && column > (place.columns[index - 1] ?? -1),
    );
  if (!isPlaced) return table;
  const row = Array.from({ length: place.width }, (_, column) => {
    const index = place.columns.indexOf(column);
    return index === -1 ? { blocks: [] } : cells[index]!;
  });
  return { ...table, rows: [{ ...table.rows[0]!, cells: row }] };
}

/** A row whose text stands in one column of its zone only, rendered as paragraphs, as a one-row table: its paragraphs
 *  in that column's cell, the others empty (a group label inside a figures statement, report 17 p8's « Prêts »; the
 *  header of a value column over an empty first cell, report 55 p26). */
function oneCellRow(row: readonly IRBlock[], place: RowPlace): IRTable | undefined {
  const column = place.columns[0];
  const isOneCell =
    row.length > 0 &&
    place.width > 1 &&
    column !== undefined &&
    column >= 0 &&
    column < place.width &&
    row.every((block) => block.kind === "paragraph") &&
    place.columns.every((other) => other === column);
  if (!isOneCell) return undefined;
  const cells = Array.from({ length: place.width }, (_, index) => ({ blocks: index === column ? [...row] : [] }));
  return { kind: "table", rows: [{ cells }] };
}

/** The blocks of some rendered rows, the rows of one group (`DeclaredZone.rows`) in one table: a row joins the table
 *  before it when both are one plain table, of as many cells, in the same group; or when its text stands in one column
 *  only (`oneCellRow`): the first inside the group's open table, another there or right over the group's next table. */
export function mergeRowTables(rendered: readonly IRBlock[][], places: readonly (RowPlace | undefined)[]): IRBlock[] {
  const blocks: IRBlock[] = [];
  /** The table the next row may join, and its group. */
  let open: { table: IRTable; group: number } | undefined;
  rendered.forEach((row, index) => {
    const place = places[index];
    const group = place?.group;
    const whole = place === undefined ? undefined : plainTable(row);
    // A table without rules: paragraphs or layouts, no table (`./pdf-row-forms.ts`); a title over it stays as it is.
    if (place?.form !== undefined) {
      const isTitle = place.columns.length === 1 && place.columns[0] === -1;
      const alone = whole === undefined ? oneCellRow(row, place) : undefined;
      const shaped = whole === undefined ? (alone === undefined ? row : [alone]) : [padded(whole, place)];
      blocks.push(...(isTitle ? row : formedRow(shaped, place.form, place.width)));
      open = undefined;
      return;
    }
    // A row in one column only: a label in the first inside the open table, a header in another inside it or right
    // over the group's first table.
    const next = places[index + 1];
    const isOverTable =
      place !== undefined &&
      next !== undefined &&
      place.columns[0] !== 0 &&
      next.group === place.group &&
      next.width === place.width &&
      plainTable(rendered[index + 1]!) !== undefined;
    const label =
      whole === undefined && place !== undefined && (open?.group === group || isOverTable)
        ? oneCellRow(row, place)
        : undefined;
    const plain = label ?? (whole === undefined || place === undefined ? undefined : padded(whole, place));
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

/** The zones of every page of a document that has some, by page. The columns are searched WITHOUT the thin rules
 *  (owner's rule, 08/12/2026: ignore the rules, draw our own lines). An ARTICLE (`columns/pdf-article-verdict.ts`) has
 *  no rows; elsewhere each zone that is a table is cut into its rows (`tableZones`).
 *  The bias, chosen: in an article, a borderless table reads as columns, and a small table (a programme, a ranking)
 *  gets no rows. */
export function documentZones(pages: readonly PdfSourcePage[], signals: PdfPageSignals): Map<number, DeclaredZone[]> {
  const columns = pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals, true).columns);
  const isArticle = isArticleDocument(
    pages.map((page, pageIndex) => ({ runs: page.runs, columns: columns[pageIndex]! })),
  );
  const zonesByPage = new Map<number, DeclaredZone[]>();
  pages.forEach((page, pageIndex) => {
    const zones = declaredZones(columns[pageIndex]!, rowsMeet(page));
    const frames = signals.boxesByPage.get(pageIndex);
    const read = isArticle ? zones : tableZones(zones, page, signals.visibleByPage.get(pageIndex), frames);
    if (read.length > 0) zonesByPage.set(pageIndex, read);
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
