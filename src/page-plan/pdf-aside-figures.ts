/** The lines that run BESIDE a picture, and the one-row table that publishes the two side by side.
 *  NOT here: where a picture stands among the lines it COVERS (`images/image-frontier.ts`), which picture a line
 *  is ordered against (`images/pdf-region-order.ts`), nor the reading of the picture itself
 *  (`./pdf-image-anchors.ts`).
 *  In the page plan since 11/12/2026 (moved from `extractor/`): its one caller is `./pdf-image-anchors.ts`, and what a
 *  picture and the lines beside it become is the page's assembly, which this module owns. */

import { computeMaximum, computeMinimum } from "../lib/extent";
import type { IRBlock } from "doc-ir";

import type { ImageAnchor, PageRegion } from "../extractor/pdf-model";
import { groupVisualLines } from "../images";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A picture, the lines that run beside it, and the table that holds both. */
export interface AsideFigure {
  readonly anchor: ImageAnchor;
  readonly lines: readonly PdfTextRun[][];
  readonly region: PageRegion;
}

/** The runs of a line that carry ink: blanks left out. */
const filterInked = (line: readonly PdfTextRun[]): PdfTextRun[] => line.filter((run) => run.text.trim() !== "");

/**
 * The table takes every line the picture shortens. A line runs beside the picture when it ends before its left
 * edge; no threshold.
 *
 * The run extends past the picture's vertical extent, which keeps sentences whole: a line that starts just above
 * the picture's top edge is already shortened, and bounding the run to the extent would leave it out.
 *
 * Shorter is not enough, the line has to butt against the picture: on a page where most lines end left of the
 * picture for another reason, the first version swallowed the whole page. The run goes from the first to the last
 * line that butts, the short lines in between included (the paragraph ends of the block). To butt is to end within
 * one em of the edge, the em being the line's own.
 */
const findBesideRun = (anchor: ImageAnchor, lines: readonly PdfTextRun[][]): PdfTextRun[][] => {
  if (anchor.bottom === undefined || anchor.xMax === undefined) return [];
  const [top, bottom, left] = [anchor.top, anchor.bottom, anchor.xMin];
  const inks = lines.map(filterInked);
  /** The line ends against the picture: left of it, and within one em of its edge. */
  const isButting = (index: number): boolean => {
    const ink = inks[index]!;
    if (ink.length === 0) return false;
    const right = computeMaximum(ink, (run) => run.x + run.width);
    return right <= left && left - right <= computeMaximum(ink, (run) => run.fontSize);
  };
  /** The line meets the picture's height: the run has to hold at least one, or it is beside nothing. */
  const isMeetingPicture = (index: number): boolean => {
    const ink = inks[index]!;
    return (
      ink.length > 0 &&
      computeMaximum(ink, (run) => run.y + run.height) >= bottom &&
      computeMinimum(ink, (run) => run.y) <= top
    );
  };
  const butting = lines.map((_, index) => index).filter((index) => isButting(index));
  if (!butting.some((index) => isMeetingPicture(index))) return [];
  return lines.slice(butting[0], butting[butting.length - 1]! + 1);
};

/**
 * THE PICTURE BECOMES A CELL, NOT AN INSERTION POINT.
 *
 * ⚠️ The region does NOT consume its band, although its lines are published inside it. Consuming would drop every
 * line whose centre falls in [bottom, top] — including text standing to the RIGHT of the picture, which belongs to
 * nobody here and would be silently lost. The caller removes the run's own items instead, which loses nothing.
 */
const buildFigure = (
  anchor: ImageAnchor,
  lines: readonly PdfTextRun[][],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): AsideFigure | undefined => {
  const ink = lines.flatMap(filterInked);
  if (ink.length === 0) return undefined;
  const beside = toBlocks(lines.map((line) => [...line]));
  if (beside.length === 0) return undefined;
  const table: IRBlock = { kind: "table", rows: [{ cells: [{ blocks: beside }, { blocks: anchor.blocks }] }] };
  // The table is read where the run STARTS: everything above it comes before, everything below comes after.
  const top = Math.max(
    computeMaximum(ink, (run) => run.y + run.height),
    anchor.top,
  );
  return {
    anchor,
    lines,
    region: {
      top,
      bottom: top,
      orderAt: top,
      xMin: computeMinimum(ink, (run) => run.x),
      blocks: [table],
      consumesBand: false,
    },
  };
};

/**
 * Every picture of this page that has text running beside it, with the table that publishes the two side by side.
 * A picture with no such text is left alone: it keeps its place in the flow.
 *
 * ⚠️ ONE PICTURE AT MOST PER RUN OF LINES: the runs are taken highest first, and a line already taken by one
 * picture is not offered to the next — two pictures at the same height would otherwise publish the same text
 * twice.
 */
export const findAsideFigures = (
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): { figures: AsideFigure[]; taken: Set<PdfTextRun> } => {
  // Most pages have no picture: their lines are not grouped for nothing.
  if (anchors.length === 0) return { figures: [], taken: new Set() };
  const lines = groupVisualLines(items);
  const taken = new Set<PdfTextRun>();
  const figures: AsideFigure[] = [];
  for (const anchor of [...anchors].sort((first, second) => second.top - first.top)) {
    const free = lines.filter((line) => line.every((run) => !taken.has(run)));
    const besideRun = findBesideRun(anchor, free);
    if (besideRun.length === 0) continue;
    const figure = buildFigure(anchor, besideRun, toBlocks);
    if (figure === undefined) continue;
    for (const run of besideRun.flat()) taken.add(run);
    figures.push(figure);
  }
  return { figures, taken };
};
