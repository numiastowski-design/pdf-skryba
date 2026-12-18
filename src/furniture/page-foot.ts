/** The foot of ONE page, read apart from the text above it (review of 18/12/2026):
 *   - its running foot (`runningFootOf`): the last lines of the page, all page furniture;
 *   - a page number set beside the last block of the page (`pageNumberBesideBlock`), which cuts that block in two when
 *     the page is read line by line.
 *  Decides: which items these are. NOT here: what is furniture (`./page-furniture.ts`), how the foot is laid out
 *  (`grid-page/`), and the pages it is asked of (`extractor/pdf-page-foot.ts`, its only caller). Pure. */

import { SAME_LINE_PT } from "./rules";

/** What the foot reads of an item. */
export interface FootItem {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly fontSize: number;
  readonly isFurniture?: true;
}

const isInked = (item: FootItem): boolean => item.text.trim() !== "";

/** The last lines of the page (`lines`, top first) whose every inked item is furniture; empty when the last is not, or
 *  when every line of the page is (nothing stands above the foot). */
export const runningFootOf = <T extends FootItem>(lines: readonly (readonly T[])[]): (readonly T[])[] => {
  let first = lines.length;
  while (first > 0 && lines[first - 1]!.every((item) => !isInked(item) || item.isFurniture === true)) first -= 1;
  return first === 0 ? [] : lines.slice(first);
};

/** The number stands this many times the size of the block it is set beside, or further, from it. Starting value to
 *  calibrate: 20 sizes on 49-GrandSoissons p27; a word space is 0.3, a tab a few. */
const MIN_NUMBER_GAP_SIZES = 5;
/** The last lines of the page the block may go on for under the number. Starting value to calibrate: 1 measured. */
const MAX_LINES_UNDER = 3;

const leftOf = (line: readonly FootItem[]): number | undefined => {
  let left: number | undefined;
  for (const item of line) if (isInked(item) && (left === undefined || item.x < left)) left = item.x;
  return left;
};

/**
 * THE PAGE NUMBER SET BESIDE THE LAST BLOCK OF THE PAGE. 49-GrandSoissons p27: a stamp of four lines in 6 pt at 61.7 pt,
 * and « 27 » in 12 pt at 291.6 on the baseline of the third: read line by line, the page gave « … : 29/09/2022 27 Date de
 * réception … ». All must hold:
 *  - the item is nothing but the page's number (its place in the document, as `headings/page-number-headings.ts` reads
 *    it), in another size than the line it stands on, and far to its right;
 *  - the block goes on UNDER it: the one to `MAX_LINES_UNDER` lines left on the page start at the left of that line, in
 *    its size. A number on the page's last line cuts nothing, and the foot's own reading parts it.
 * Written limit: a printed number that differs from the page's place is not read.
 */
export const pageNumberBesideBlock = <T extends FootItem>(
  lines: readonly (readonly T[])[],
  pageNumber: number,
): T | undefined => {
  const inkedLines = lines.map((line) => line.filter(isInked)).filter((line) => line.length > 0);
  for (let under = 1; under <= MAX_LINES_UNDER && under < inkedLines.length; under++) {
    const line = [...inkedLines[inkedLines.length - 1 - under]!].sort((a, b) => a.x - b.x);
    const number = line[line.length - 1]!;
    if (line.length < 2 || number.text.trim() !== String(pageNumber)) continue;
    const beside = line[line.length - 2]!;
    const isApart =
      number.fontSize !== beside.fontSize &&
      number.x - (beside.x + beside.width) >= MIN_NUMBER_GAP_SIZES * beside.fontSize;
    const goesOn = inkedLines
      .slice(inkedLines.length - under)
      .every(
        (below) => Math.abs(leftOf(below)! - line[0]!.x) <= SAME_LINE_PT && below[0]!.fontSize === beside.fontSize,
      );
    return isApart && goesOn ? number : undefined;
  }
  return undefined;
};
