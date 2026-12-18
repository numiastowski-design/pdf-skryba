/** A raised call drawn glyph by glyph is ONE run: « (2) » hangs back on its line whole, or not at all.
 *  Decides: which neighbouring items of one line are one run, for the reseating (`./reseat.ts`).
 *  NOT here: where a run goes (`./reseat.ts`), the white itself (the caller's, `ReseatRules.wholeRunGapEm`).
 *
 *  WHY (49-GrandSoissons-RPQS p9 and p11, 18/12/2026). A table cell reads glyphs, not runs, and judged them one by one:
 *  of the call « (2) » after « Service de », « ( » and « 2 » started within the trailing reach of the line and « ) » 0.54
 *  em past its end (« ) » at 95.04 pt, the line's end at 89.61 pt). The cell read « ) / Service de (2 ». On p6 the same
 *  call stood before a line of blanks and lost « ) » to it. A call is judged where it OPENS, so the run follows its first
 *  glyph.
 *  Called by: `./reseat.ts`. Pure. */
import { isBlankText } from "../layout";
import type { SuperscriptReading } from "./reseat";

/** Items that move together, with the box and the size the rule judges them by. */
export interface WholeRun<T> {
  readonly box: SuperscriptReading;
  readonly size: number;
  readonly items: readonly T[];
}

/** The runs of one line: neighbours by x, of one size and one baseline, no blank between them, less than `maxGapEm` of
 *  their size apart. Absent `maxGapEm`, each item is a run of its own, in the line's own order. */
export const wholeRunsOf = <T extends SuperscriptReading>(
  line: readonly T[],
  sizeOf: (item: T) => number,
  maxGapEm: number | undefined,
): WholeRun<T>[] => {
  if (maxGapEm === undefined) return line.map((item) => ({ box: item, size: sizeOf(item), items: [item] }));
  const runs: { items: T[]; size: number }[] = [];
  let previous: T | undefined;
  for (const item of [...line].sort((a, b) => a.x - b.x)) {
    const size = sizeOf(item);
    const last = runs[runs.length - 1];
    const goesOn =
      last !== undefined &&
      previous !== undefined &&
      size === last.size &&
      item.y === previous.y &&
      !isBlankText(item.text) &&
      !isBlankText(previous.text) &&
      item.x - (previous.x + previous.width) <= maxGapEm * size;
    if (goesOn) last.items.push(item);
    else runs.push({ items: [item], size });
    previous = item;
  }
  return runs.map(({ items, size }) => ({ box: boxOf(items), size, items }));
};

/** One box around the items of a run, at their baseline, with their text. */
const boxOf = <T extends SuperscriptReading>(items: readonly T[]): SuperscriptReading => {
  const first = items[0]!;
  let right = -Infinity;
  for (const item of items) right = Math.max(right, item.x + item.width);
  return { x: first.x, y: first.y, width: right - first.x, text: items.map((item) => item.text ?? "").join("") };
};
