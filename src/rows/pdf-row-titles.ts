/** A TITLE IS NO ROW OF A TABLE (owner's review of 15/12/2026, report 05 p7 and p8). The column zones of a page
 *  (`columns/pdf-zone-tree.ts`) may hold, with a table of figures, the title set over it: « Exposure by Currency » on
 *  top of its table (p7), « Commercial and Sovereign Exposure by Industry and Country » between two tables (p8). Read
 *  with the table, the title is a row of it (p8: the two tables one), or crosses the white of its first column and the
 *  table is lost (p7: the gutter between the countries and their amounts no longer a separator, nine columns in one
 *  row).
 *  THE RULE, read on the type: a line in a LARGER font than every figure of the zone, and holding no digit, is a
 *  title (a total set larger, « Total 48,072 », stays a row). The zone is cut around it: the title reads whole, outside any zone, and each part is read on its own.
 *  Measured on report 05 p7 and p8: titles 11 pt, every figure 10 pt, headers 9 and 10 pt.
 *  A title is ONE run of text: its pieces follow each other within `MAX_TITLE_GAP_EM`. A line whose words stand apart,
 *  one per column, is a header row set larger than the figures (headers 11 pt over figures 10 pt), not a title (review
 *  of 15/12/2026); so are two titles side by side (06, a page of charts: « Success Rate Trend » and « Allocation and
 *  Award Number », 92 pt apart): we abstain, the zone stays whole.
 *  ABSTENTION: under `MIN_FIGURES` figures there is no body to measure against; and the caller keeps the zone whole
 *  unless EVERY part with text reads as a table (`./pdf-row-zones.ts#tableZones`).
 *  Decides: which lines of a zone are titles, and the zones around them. NOT here: the table reading
 *  (`tables/coordinates/coordinate-table.ts`), the zones (`columns/pdf-zone-tree.ts`).
 *  PURE. Called by: `./pdf-row-zones.ts`. */
import type { DeclaredZone } from "../model";
import type { PdfTextRun } from "../extractor/pdf-source";
import { ASCENT_EM, DESCENT_EM, SAME_ROW_PT } from "./pdf-row-rules";

/** A figure: digits with their separators, a sign, a currency or a percent. The coordinate table's own
 *  (`tables/coordinates/coordinate-table.ts#FIGURE_PIECE`), with a digit required: a dash alone is a nil, not a
 *  figure whose size counts. */
// eslint-disable-next-line sonarjs/super-linear-regex -- judged safe: one character class, anchored
const FIGURE = /^[\s\d.,%$€£¥()+\-−–—]+$/u;
const DIGIT = /\d/u;

/** Under this many figures, no title is read: one or two numbers do not make a body of figures. Starting value to
 *  calibrate; report 05 p7's currency table holds 22. */
const MIN_FIGURES = 3;

/** Two font sizes this close are one: the reader's sizes come rounded to a quarter point. */
const SIZE_STEP_PT = 0.25;

/** The widest gap between two pieces of one title, in its size. Starting value to calibrate: a word space is about
 *  0.25 em; on 05 p7 and p8 every title came as one piece; two titles side by side on 06 stand 6.5 em apart. */
const MAX_TITLE_GAP_EM = 1;

/** Do the pieces of a line follow each other, left to right, within `MAX_TITLE_GAP_EM`? */
function isOneRun(line: readonly PdfTextRun[]): boolean {
  const pieces = [...line].sort((a, b) => a.x - b.x);
  return pieces.every((piece, index) => {
    const previous = pieces[index - 1];
    return previous === undefined || piece.x - (previous.x + previous.width) <= MAX_TITLE_GAP_EM * piece.fontSize;
  });
}

const isFigure = (run: PdfTextRun): boolean => FIGURE.test(run.text) && DIGIT.test(run.text);

/** The title lines of some runs, top first, each as the height its letters take. */
export function titleLines(runs: readonly PdfTextRun[]): { top: number; bottom: number }[] {
  const texts = runs.filter((run) => run.text.trim() !== "");
  const figures = texts.filter(isFigure);
  if (figures.length < MIN_FIGURES) return [];
  const figureSize = Math.max(...figures.map((run) => run.fontSize));
  const lines: PdfTextRun[][] = [];
  for (const run of [...texts].sort((a, b) => b.y - a.y)) {
    const last = lines.at(-1);
    if (last !== undefined && last[0]!.y - run.y <= SAME_ROW_PT) last.push(run);
    else lines.push([run]);
  }
  return lines
    .filter((line) => line.every((run) => run.fontSize > figureSize + SIZE_STEP_PT && !DIGIT.test(run.text)))
    .filter(isOneRun)
    .map((line) => ({
      top: Math.max(...line.map((run) => run.y + ASCENT_EM * run.fontSize)),
      bottom: Math.min(...line.map((run) => run.y - DESCENT_EM * run.fontSize)),
    }));
}

/** The zone cut around its title lines, top first, the parts that hold text only, each with the zone's cuts and no
 *  inner zone (the table reading draws its own lines); `undefined` when the zone holds no title. */
export function zonesAroundTitles(zone: DeclaredZone, runs: readonly PdfTextRun[]): DeclaredZone[] | undefined {
  const titles = titleLines(runs);
  if (titles.length === 0) return undefined;
  const edges = [zone.top, ...titles.flatMap((title) => [title.top, title.bottom]), zone.bottom];
  const parts: DeclaredZone[] = [];
  for (let index = 0; index + 1 < edges.length; index += 2) {
    const [top, bottom] = [edges[index]!, edges[index + 1]!];
    if (runs.some((run) => run.text.trim() !== "" && run.y < top && run.y > bottom))
      parts.push({ top, bottom, cuts: zone.cuts });
  }
  return parts;
}
