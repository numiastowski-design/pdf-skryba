/** The foot of a page laid out on its own, before and after the stages of `./pdf-page-stages.ts` (review of 18/12/2026):
 *   - a page number set beside the last block of the page is taken out of the block and published after it
 *     (`withoutNumberBesideBlock`);
 *   - a running foot in two pieces (« Version 4 » at the left, « Page 2 of 9 » at the right) is read on the 5 mm grid on
 *     the pages the grid stage does not read (`footOnGrid`): 38-SOP published it side by side on p4 and p5, read on
 *     the grid, and as one line « Version 4 Page 2 of 9 » on p2, p3, p6 and p7, whose pictures or tables keep the grid away.
 *  Assembly: what the foot is, `furniture/page-foot.ts`; how two pieces are parted, `grid-page/`.
 *  Called by: `./pdf-page-stages.ts`. */

import type { IRBlock } from "doc-ir";

import { pageNumberBesideBlock, runningFootOf } from "../furniture";
import { groupItemsIntoLines } from "../lines";
import { computeMaximum } from "../util";
import type { PdfTextRun } from "./pdf-source";

/** A thing of the page with a height: a table, a picture, a frame. */
interface Placed {
  readonly bottom: number;
}

/** The page's running foot and its blocks, when the grid reads the foot in pieces side by side (`readOnGrid` gives
 *  blocks) and nothing placed on the page reaches down to it. Nothing otherwise. */
export const footOnGrid = (
  items: readonly PdfTextRun[],
  placed: readonly Placed[],
  readOnGrid: (foot: readonly PdfTextRun[]) => IRBlock[] | undefined,
): { runs: ReadonlySet<PdfTextRun>; blocks: IRBlock[] } | undefined => {
  const foot = runningFootOf(groupItemsIntoLines(items)).flat();
  if (foot.length === 0) return undefined;
  const top = computeMaximum(foot, (item) => item.y + item.fontSize);
  if (placed.some(({ bottom }) => bottom < top)) return undefined;
  const blocks = readOnGrid(foot);
  return blocks === undefined ? undefined : { runs: new Set(foot), blocks };
};

/** A segment without the foot's runs. Its right margin stays the one the foot gave it (`containerRight`): measured
 *  without it, the rows of 05-canada p11, read line by line, « reached the margin » and were glued to each other. */
export const aboveFoot = (
  segment: readonly PdfTextRun[][],
  foot: ReadonlySet<PdfTextRun> | undefined,
): { lines: PdfTextRun[][]; containerRight?: number } => {
  const lines = segment
    .map((line) => line.filter((item) => foot?.has(item) !== true))
    .filter((line) => line.length > 0);
  if (foot === undefined || !segment.some((line) => line.some((item) => foot.has(item))))
    return { lines: [...segment] };
  const inked = segment.flat().filter((item) => item.text.trim() !== "");
  return { lines, containerRight: computeMaximum(inked, (item) => item.x + item.width) };
};

/** The page's items without the page number set beside its last block, and that number; nothing when there is none. */
export const withoutNumberBesideBlock = (
  items: readonly PdfTextRun[],
  pageNumber: number,
): { items: PdfTextRun[]; number: PdfTextRun } | undefined => {
  const digits = String(pageNumber);
  if (!items.some((item) => item.text.trim() === digits)) return undefined;
  const number = pageNumberBesideBlock(groupItemsIntoLines(items), pageNumber);
  return number === undefined ? undefined : { items: items.filter((item) => item !== number), number };
};
