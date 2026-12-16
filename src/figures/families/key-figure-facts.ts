/** WHAT IS MEASURED on a row of pictograms with big numbers beside them, for the family of key figures
 *  (`./key-figures.ts`). A report shows its key numbers so: a round icon, and at its right a stack of lines, each a
 *  number set large and bold and a label in the body's size (06-sshrcs p10, 16/12/2026: « 352 completed committee
 *  member surveys », « 14 competitions surveyed », « 39.5% response rate » beside one icon, « 8 observer reports (from
 *  nine observers) » beside the other).
 *
 *  Two readings, which the family asks to agree:
 *  1. **The pictograms.** The page's pictures small and square enough to be icons (`isPictogram`), grouped in rows by
 *     their vertical overlap; beside each, its COLUMN: the topmost line that starts just right of it at its height, then
 *     every line under it that starts at the same left, each close below the one before (`columnOf`).
 *  2. **The key figures.** The runs set at least `BIG_SHARE` times the page's body size that hold a digit, read on the
 *     whole page without the pictograms.
 *  A pictogram with no key figure in its column, or a key figure in the row's height in no column, is a disagreement.
 *
 *  Measured on 06-sshrcs p10 (16/12/2026; every value a starting value to calibrate):
 *  | fact                                | the two pictograms           | what they must not take              |
 *  | sides of a pictogram                | 58.0 × 57.7 and 60.0 × 61.3 pt | the coloured bar above, 468 × 13 pt  |
 *  | gap from a pictogram to its column  | 12.7 and 10.8 pt             | the paragraph under, 5.4 pt LEFT of it |
 *  | baseline gaps inside a column       | 21.2, 33.9, 39.7 and 21.4 pt | column to paragraph, 39.4 pt but 76 pt left |
 *  | big numbers to the body (11 pt)     | 24 pt, 2.18 times            | the heading, 11 pt bold, 1.0 times   |
 *  The other rows of pictograms of the 193 fixtures (16/12/2026): 13 on 06-sshrcs (p8, p24 to p56, p119; 2 or 3 icons
 *  beside headings and prose), none holding a key figure (`withFigures: 0`): the second reading alone sets them apart.
 *  Decides: nothing. Called by: `../key-figure-blocks.ts`. Pure; the caller bounds the pictograms (`MAX_PICTOGRAMS`). */
import { computeMaximum } from "../../util";
import { centreIn, groupsOf, runBox, union, type Box } from "../figure-geometry";
import type { PictureMark } from "./picture-facts";

/** A run as the key figures read it (`../vector-figures.ts#FigureRun` is one). */
export interface KeyFigureRun {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly fontSize: number;
  /** The run reads as a paragraph's (`../figure-labels.ts#proseRuns`). */
  readonly prose?: "long" | "edge" | undefined;
}

/** What is measured on ONE row of pictograms. */
export interface KeyFigureFacts {
  readonly pictograms: number;
  /** The pictograms whose column holds a key figure and a label set smaller. */
  readonly withFigures: number;
  /** The key figures in the row's height that no column holds: the second reading sees more than the first. */
  readonly looseFigures: number;
  /** The words inside the row's box that no column holds. */
  readonly strangers: number;
  /** The lines of the columns that read as prose. */
  readonly proseLines: number;
  /** The other marks whose centre lies inside the row's box. */
  readonly otherMarks: number;
}

/** One row: its facts, its pictograms, each one's column (its runs in reading order), and the box of them all. */
export interface KeyFigureRow<R extends KeyFigureRun> {
  readonly facts: KeyFigureFacts;
  readonly pictograms: readonly PictureMark[];
  readonly columns: readonly (readonly R[])[];
  /** Each pictogram with its column: the row reads them one after the other. */
  readonly frames: readonly Box[];
  readonly box: Box;
}

/** Starting value to calibrate. A pictogram is square to this ratio (06 p10: 1.005 and 1.02; the bar above: 36). */
const SQUARE_RATIO = 1.25;
/** Starting value to calibrate. A pictogram's sides, at least (06 p10: 57.7 pt; a bullet drawn as a picture, 5 to 10). */
const MIN_SIDE_PT = 24;
/** Starting value to calibrate. A pictogram's longest side, at most this share of the page's width (06 p10: 0.10; a
 *  photograph across a column, 0.3 and more). */
const MAX_SIDE_SHARE = 0.15;
/** Starting value to calibrate. A column starts this close right of its pictogram (06 p10: 12.7 and 10.8 pt). */
const COLUMN_GAP_PT = 24;
/** The lines of a column start at the same left, to float noise (06 p10: 0.0 pt). */
const ALIGN_PT = 1;
/** Starting value to calibrate. Two lines of a column stand at most this many times their larger size apart (06 p10:
 *  21.2 to 39.7 pt under a 24 pt line, at most 1.65 times). */
const LINE_GAP_SHARE = 2;
/** Starting value to calibrate. A key figure is set this many times the body's size at least (06 p10: 2.18; the
 *  heading 1.0). */
const BIG_SHARE = 1.5;
/** Two runs of one baseline are one line when the gap between them is under this many times their size (06 p10: 2.3 pt
 *  between « 352 » and its label; 166 pt between the two columns). */
const SEGMENT_GAP_SHARE = 1;
/** A line of this many words or more is prose (as `../vector-figures.ts`). */
const PROSE_WORDS = 12;

interface Line<R> {
  readonly runs: R[];
  readonly xMin: number;
  readonly y: number;
  readonly size: number;
}

const width = (box: Box): number => box.xMax - box.xMin;
const height = (box: Box): number => box.yMax - box.yMin;

/** Is this picture an icon? Small, square, at least `MIN_SIDE_PT` on its shorter side. */
export function isPictogram(mark: PictureMark, page: { width: number }): boolean {
  const [short, long] = [Math.min(width(mark), height(mark)), Math.max(width(mark), height(mark))];
  return (
    mark.kind === "image" && short >= MIN_SIDE_PT && long <= SQUARE_RATIO * short && long <= MAX_SIDE_SHARE * page.width
  );
}

/** The page's body size: the size most of its letters are set in. */
export function bodySizeOf(runs: readonly KeyFigureRun[]): number {
  const letters = new Map<number, number>();
  for (const run of runs) {
    const size = Math.round(run.fontSize * 2) / 2;
    letters.set(size, (letters.get(size) ?? 0) + run.text.trim().length);
  }
  let [body, most] = [0, 0];
  for (const [size, count] of letters) if (count > most) [body, most] = [size, count];
  return body;
}

/** The page's words as lines: runs of one baseline, cut where they stand apart, top to bottom. */
function linesOf<R extends KeyFigureRun>(runs: readonly R[]): Line<R>[] {
  const sorted = runs.filter((run) => run.text.trim() !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: R[][] = [];
  for (const run of sorted) {
    const row = rows[rows.length - 1];
    if (row !== undefined && Math.abs(row[0]!.y - run.y) < 0.5 * Math.min(row[0]!.fontSize, run.fontSize))
      row.push(run);
    else rows.push([run]);
  }
  const lines: Line<R>[] = [];
  for (const row of rows) {
    let line: R[] = [];
    for (const run of row.sort((a, b) => a.x - b.x)) {
      const last = line[line.length - 1];
      const size = Math.max(run.fontSize, last?.fontSize ?? 0);
      if (last !== undefined && run.x - (last.x + last.width) >= SEGMENT_GAP_SHARE * size) {
        lines.push(lineOf(line));
        line = [];
      }
      line.push(run);
    }
    if (line.length > 0) lines.push(lineOf(line));
  }
  return lines;
}

const lineOf = <R extends KeyFigureRun>(runs: R[]): Line<R> => ({
  runs,
  xMin: runs[0]!.x,
  y: runs[0]!.y,
  size: computeMaximum(runs, (run) => run.fontSize),
});

/** The column beside a pictogram: the topmost line starting just right of it at its height, then the lines under it at
 *  the same left, each close below the one before. `lines` top to bottom. */
function columnOf<R extends KeyFigureRun>(pictogram: PictureMark, lines: readonly Line<R>[]): Line<R>[] {
  const first = lines.find(
    (line) =>
      line.xMin >= pictogram.xMax &&
      line.xMin <= pictogram.xMax + COLUMN_GAP_PT &&
      line.y >= pictogram.yMin &&
      line.y <= pictogram.yMax,
  );
  if (first === undefined) return [];
  const column = [first];
  for (const line of lines) {
    const last = column[column.length - 1]!;
    if (line.y >= last.y || Math.abs(line.xMin - first.xMin) > ALIGN_PT) continue;
    if (last.y - line.y > LINE_GAP_SHARE * Math.max(last.size, line.size)) break;
    column.push(line);
  }
  return column;
}

const isProseLine = (line: Line<KeyFigureRun>): boolean =>
  line.runs.some((run) => run.prose !== undefined) ||
  line.runs
    .map((run) => run.text.trim())
    .join(" ")
    .split(/\s+/u).length >= PROSE_WORDS;

/** The rows of pictograms of a page and their facts. `images` are the page's pictures; `others` its other marks. */
export function keyFigureRowsOf<R extends KeyFigureRun>(
  runs: readonly R[],
  images: readonly PictureMark[],
  others: readonly PictureMark[],
  page: { width: number },
): KeyFigureRow<R>[] {
  const pictograms = images.filter((mark) => isPictogram(mark, page));
  if (pictograms.length === 0) return [];
  const big = BIG_SHARE * bodySizeOf(runs);
  const isKeyFigure = (run: R): boolean => run.fontSize >= big && /\d/u.test(run.text);
  const lines = linesOf(runs);
  const keyFigures = lines.flatMap((line) => line.runs.filter(isKeyFigure));
  const notPictograms = [...others, ...images.filter((mark) => !pictograms.includes(mark))];
  const rows = groupsOf(pictograms, (mark) => ({ xMin: 0, xMax: 0, yMin: mark.yMin, yMax: mark.yMax }), 0);
  return rows.map((row) => {
    row.sort((a, b) => a.xMin - b.xMin);
    const columns = row.map((pictogram) => columnOf(pictogram, lines));
    const held = new Set(columns.flat().flatMap((line) => line.runs));
    const frames = row.map((pictogram, at) =>
      union([pictogram, ...[...columns[at]!].flatMap((l) => l.runs.map(runBox))]),
    );
    const box = union(frames);
    const withFigures = columns.filter(
      (column) =>
        column.some((line) => line.runs.some(isKeyFigure)) &&
        column.some((line) => line.runs.some((run) => run.fontSize < big)),
    ).length;
    const looseFigures = keyFigures.filter((run) => !held.has(run) && run.y >= box.yMin && run.y <= box.yMax).length;
    const strangers = lines.flatMap((line) => line.runs).filter((run) => !held.has(run) && centreIn(runBox(run), box));
    const facts: KeyFigureFacts = {
      pictograms: row.length,
      withFigures,
      looseFigures,
      strangers: strangers.length,
      proseLines: columns.flat().filter(isProseLine).length,
      otherMarks: notPictograms.filter((mark) => centreIn(mark, box)).length,
    };
    return {
      facts,
      pictograms: row,
      columns: columns.map((column) => column.flatMap((line) => line.runs)),
      frames,
      box,
    };
  });
}
