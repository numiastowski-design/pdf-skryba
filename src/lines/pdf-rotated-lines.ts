/** The runs of a rotated text line (a title turned by a quarter or by half a turn, a vertical margin note) gathered into ONE run, read along
 *  the direction they are written in. Decides: which rotated runs share a line (same direction, same baseline across it), their order, the
 *  spaces between them. NOT here: the glyph-level words of a table (`tables/render/pdf-rotated-words.ts`), where a run closes (`glyph-runs.ts`). */

import { groupByBaseline } from "../layout/baseline-lines";
import { SAME_LINE_TOLERANCE, separatorBefore } from "./pdf-lines";
import type { PositionedItem } from "../extractor/pdf-model";
import type { PdfTextRun } from "../extractor/pdf-source";
import { isWritingDirectionTurned } from "../extractor/text-writing-direction";

/**
 * THE DEFECT (the rule: « a rotated text is published straight, its letters in the order it is READ »). The page flow
 * sorts a line by x and its lines by y, whatever the direction of the text: a title turned by half a turn came out « INTERNE DOCUMENT
 * CONFIDENTIEL », and a vertical title read bottom to top came out one word per line, the last word first. A run is already read along its
 * own axis (`glyph-runs.ts` writes the letters in paint order); only the ORDER BETWEEN runs was wrong.
 *
 * THE RULE: each run that is not written left to right (`text-writing-direction.ts`: `b` non zero relative to `a`, or `a < 0`; a shear alone, a synthetic italic, is not a turn) is placed in its own frame (`u` along its
 * writing axis, `v` across it). Runs of one direction are grouped by baseline in that frame with the page's own line rule
 * (`groupByBaseline`), ordered by `u`, and joined with the page's own word-gap rule (`pdf-lines.ts#separatorBefore`). A line of several
 * runs becomes one copy of its first run (origin, matrix, font) with the joined text and the extent along the axis. A run alone, a text
 * written left to right and a line whose runs carry a link (the spans index the run's text) stay as they are. No letter is dropped.
 *
 * Limit written: the copy is placed by its first run, so a rotated line that crosses a column border is read in the column it starts in.
 */

/** Two writing directions closer than this (per unit vector component) are one direction. */
const SAME_DIRECTION = 1e-3;

/** A run in the frame of its writing direction. */
interface FramedRun extends PositionedItem {
  run: PdfTextRun;
}

/** The writing direction of a run, rounded to `SAME_DIRECTION`, as a key; `undefined` for a degenerate matrix. */
const directionKeyOf = (run: PdfTextRun): string | undefined => {
  const axisLength = Math.hypot(run.matrix.a, run.matrix.b);
  if (axisLength === 0) return undefined;
  return `${Math.round(run.matrix.a / axisLength / SAME_DIRECTION)}|${Math.round(run.matrix.b / axisLength / SAME_DIRECTION)}`;
};

/** The run placed in its own frame: `x` along its writing axis, `y` across it. */
const frameRun = (run: PdfTextRun): FramedRun => {
  const axisLength = Math.hypot(run.matrix.a, run.matrix.b);
  const ax = run.matrix.a / axisLength;
  const ay = run.matrix.b / axisLength;
  return {
    run,
    text: run.text,
    x: run.x * ax + run.y * ay,
    y: -run.x * ay + run.y * ax,
    width: run.width,
    fontSize: run.fontSize,
  };
};

/** One line of runs, in reading order, as a single copy of its first run. */
const mergeLine = (line: readonly FramedRun[]): PdfTextRun => {
  const first = line[0]!;
  const last = line[line.length - 1]!;
  const text = line.map((framed, index) => (index === 0 ? "" : separatorBefore(line, index)) + framed.text).join("");
  return { ...first.run, text, width: Math.max(0, last.x + last.width - first.x), hasEOL: last.run.hasEOL };
};

/** Appends `value` to the list of `key`, creating it. */
const appendTo = <V>(map: Map<string, V[]>, key: string, value: V): void => {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
};

/** The runs that can be gathered, framed and bucketed by writing direction. */
const frameRunsByDirection = (runs: readonly PdfTextRun[]): Map<string, FramedRun[]> => {
  const byDirection = new Map<string, FramedRun[]>();
  for (const run of runs) {
    const key = isGatherable(run) ? directionKeyOf(run) : undefined;
    if (key !== undefined) appendTo(byDirection, key, frameRun(run));
  }
  return byDirection;
};

/** Can the run join a rotated line: turned, carrying no link (the spans index its text) and some text? */
const isGatherable = (run: PdfTextRun): boolean =>
  isWritingDirectionTurned(run.matrix) && (run as PositionedItem).links === undefined && run.text.trim() !== "";

/**
 * `runs` with every line of several rotated runs replaced by one run. `onCopy(copy, source)` is told each copy and the run it stands for
 * (the first of the line), like the other enrichments of `pdf.ts#enrichRuns`. The same array when nothing is merged.
 */
export function gatherRotatedLines(
  runs: readonly PdfTextRun[],
  onCopy: (copy: PdfTextRun, source: PdfTextRun) => void,
): readonly PdfTextRun[] {
  const copyOf = new Map<PdfTextRun, PdfTextRun>();
  const swallowed = new Set<PdfTextRun>();
  const lines = [...frameRunsByDirection(runs).values()].flatMap((items) =>
    groupByBaseline(items, SAME_LINE_TOLERANCE).filter((line) => line.length >= 2),
  );
  for (const line of lines) {
    const copy = mergeLine(line);
    copyOf.set(line[0]!.run, copy);
    onCopy(copy, line[0]!.run);
    for (const framed of line.slice(1)) swallowed.add(framed.run);
  }
  if (copyOf.size === 0) return runs;
  return runs.filter((run) => !swallowed.has(run)).map((run) => copyOf.get(run) ?? run);
}
