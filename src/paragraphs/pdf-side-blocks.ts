/** A SMALL BLOCK SET BESIDE A BIGGER ONE IS READ BELOW IT (01/12/2026, the owner: « logically we put it under that
 *  big block »). A festival cover's title, four words on two lines in 36 and 61 pt, holds left of its third word a
 *  two-line block in 14 pt (the edition number). Lines are ordered by baseline, so the small block fell between the
 *  title's second and third words and cut the title in two.
 *
 *  The rule, in the owner's words: a block of lines of ONE size (two lines or more), set on the band of neighbouring
 *  lines, side by side without touching them; when every such neighbour is bigger, the block goes right after the big
 *  block those neighbours belong to — the bigger lines whose boxes overlap in height, step by step. Anything else stays
 *  where it is. No threshold: one size is the same size, bigger is bigger, and the boxes either overlap or not.
 *
 *  A heading and its paragraph are one under the other, never on one band: the rule does not see them.
 *  NOT here: the order of the lines (`lines/pdf-lines.ts`), the paragraphs made of them (`./pdf-paragraphs.ts`).
 *  Called by: `./pdf-paragraphs.ts#paragraphsFromLines`, alone: in the paragraph module since 11/12/2026 (moved from
 *  `extractor/`), the rule is this module's own. */

import type { Line } from "../extractor/pdf-model";

/** Two sizes the reader writes the same: equal to the hundredth of a point. */
const sameSize = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

/** A line's box in height: from its baseline up one size. */
const overlapInHeight = (a: Line, b: Line): boolean => a.y < b.y + b.fontSize && b.y < a.y + a.fontSize;

const apartInWidth = (a: Line, b: Line): boolean => a.right <= b.left || b.right <= a.left;

/** The end (exclusive) of the run of lines of one size that starts at `from`. */
const runEnd = (lines: readonly Line[], from: number): number => {
  let to = from + 1;
  while (to < lines.length && sameSize(lines[to]!.fontSize, lines[from]!.fontSize)) to += 1;
  return to;
};

/** Where the block `[from, to)` goes, or undefined when it stays: right after the last line of its big neighbour. */
const destinationOf = (lines: readonly Line[], from: number, to: number): number | undefined => {
  const size = lines[from]!.fontSize;
  const block = lines.slice(from, to);
  const others = lines.map((line, index) => ({ line, index })).filter(({ index }) => index < from || index >= to);
  const beside = others.filter(({ line }) =>
    block.some((mine) => overlapInHeight(mine, line) && apartInWidth(mine, line)),
  );
  if (beside.length === 0 || beside.some(({ line }) => line.fontSize <= size || sameSize(line.fontSize, size)))
    return undefined;
  // The big block: the bigger lines reached from the neighbours, step by step, through boxes that overlap in height.
  const big = new Set(beside.map(({ index }) => index));
  let grew = true;
  while (grew) {
    grew = false;
    for (const { line, index } of others) {
      if (big.has(index) || line.fontSize <= size || sameSize(line.fontSize, size)) continue;
      if ([...big].some((member) => overlapInHeight(lines[member]!, line))) {
        big.add(index);
        grew = true;
      }
    }
  }
  const last = Math.max(...big);
  return last >= to ? last + 1 : undefined;
};

/** The segment's lines, each small block set beside a bigger one moved right below it. */
export function sideBlocksBelowTheirNeighbours(lines: readonly Line[]): Line[] {
  const out = [...lines];
  let from = 0;
  while (from < out.length) {
    const to = runEnd(out, from);
    const destination = to - from >= 2 ? destinationOf(out, from, to) : undefined;
    if (destination === undefined) {
      from = to;
      continue;
    }
    const block = out.splice(from, to - from);
    out.splice(destination - block.length, 0, ...block);
    // The lines that were after the block now start at `from`: read them from there.
  }
  return out;
}
