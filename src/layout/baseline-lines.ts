/** The one rule for « same visual line »: items whose baselines are strictly under `SAME_LINE_TOLERANCE` points of the
 *  line's FIRST item (anchored, so a chain of near-equal baselines cannot drift into one line).
 *  Not here: what a line means (`extractor/pdf-lines.ts`). */
import { PAGE_FLOW_RESEAT, reseatSuperscripts, type ReseatRules, type SuperscriptReading } from "../superscript";
import { reseatListMarkers } from "./list-marker-reseat";
import { SAME_LINE_PT } from "./tolerances";

/** Two items are on the same visual line when their baselines are less than this many points apart.
 *
 *  Written limit: a price set 1.2 pt under its line in a price list becomes a line of its own. No text is lost, and
 *  one document is not enough to move the tolerance. */
export const SAME_LINE_TOLERANCE = SAME_LINE_PT;

/** Groups items into visual lines: sorted by y descending then x, each group anchored on its first item. The groups come
 *  top to bottom, each sorted by x. A single strict sort then a pass, never a tolerant comparator (not transitive). */
export const groupByBaseline = <T extends { x: number; y: number }>(
  items: readonly T[],
  tolerance: number = SAME_LINE_TOLERANCE,
): T[][] => {
  const sorted = [...items].sort((a, b) => (a.y === b.y ? a.x - b.x : b.y - a.y));
  const groups: T[][] = [];
  for (const item of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && Math.abs(lastGroup[0]!.y - item.y) < tolerance) lastGroup.push(item);
    else groups.push([item]);
  }
  return groups.map((group) => [...group].sort((a, b) => a.x - b.x));
};

/** The lines of a page or a cell: items of empty text dropped, grouped by baseline, each raised smaller item reseated onto
 *  the line below it (`superscript/reseat.ts`), every line sorted by x. `sizeOf` is the item's text size in points (the page
 *  flow carries `fontSize`, a table glyph its `height`). `reseat` is the reseating's thresholds: the page flow's by default,
 *  the cells pass their own (`tables/rules.ts#CELL_RESEAT`). */
export const groupIntoReseatedLines = <T extends SuperscriptReading & { text: string }>(
  items: readonly T[],
  sizeOf: (item: T) => number,
  reseat: ReseatRules = PAGE_FLOW_RESEAT,
): T[][] =>
  reseatListMarkers(
    reseatSuperscripts(groupByBaseline(items.filter((item) => item.text.length > 0)), sizeOf, reseat),
    sizeOf,
  ).map((group) => [...group].sort((a, b) => a.x - b.x));
