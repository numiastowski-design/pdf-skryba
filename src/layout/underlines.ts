/**
 * TEXT UNDERLINES are no grid lines. A link's underline is a thin horizontal line just under its baseline, no wider than
 * its text; inside a table cell it cut the cell into two rows, and the rest of the cell fell under the label column
 * (07-moj p20, 09/12/2026). Such a line is taken out of the grid's lines; it stays painted.
 *
 * An underline: thin (`UNDERLINE_MAX_PT`), set under a baseline by at most `UNDERLINE_DROP_SHARE` of the text's height,
 * and covered by the text on that baseline over `UNDERLINE_COVER_SHARE` of its length. A rule wider than the text above it
 * (a row's border under a short heading), set lower, or continued at an end by another line at its height (a row border
 * drawn one piece per cell, 12-orn p20) is kept. The two short ends of a dropped underline go with it. Pure: lines and fragments in, lines out.
 */
import type { ClassifiedLine, Fragment } from "./geometry";

/** An underline is at most this thick. Starting value to calibrate: Word link underlines of 0.60 to 0.84 pt measured
 *  (`./vector-grid.ts`), table rules of 0.5 pt too: thickness alone separates nothing, it only bounds. */
const UNDERLINE_MAX_PT = 2;
/** How far under the baseline, as a share of the text's height. Starting value to calibrate: 1.4 to 2.2 pt under 12-pt
 *  text (0.12 to 0.18) on 07-moj p20; a row rule sits under the descenders and the cell padding. */
const UNDERLINE_DROP_SHARE = 0.25;
/** The share of the line the text above it must cover. Starting value to calibrate: 1.0 on 07-moj p20. */
const UNDERLINE_COVER_SHARE = 0.9;

/** The length of [from, to] the fragments' x extents cover. */
function covered(from: number, to: number, fragments: readonly Fragment[]): number {
  const spans = fragments
    .map((fragment) => [Math.max(from, fragment.x), Math.min(to, fragment.x + fragment.width)] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let reached = from;
  for (const [start, end] of spans) {
    if (end <= reached) continue;
    total += end - Math.max(start, reached);
    reached = end;
  }
  return total;
}

/** Two pieces this close at their ends, and at the same height, continue each other. Starting value to calibrate: 0.0 to
 *  0.1 pt between the pieces of a Word row border (12-orn p20). */
const CONTINUES_PT = 1;

type Horizontal = Extract<ClassifiedLine, { orientation: "horizontal" }>;

/** A piece of a longer rule: another horizontal at its height touches one of its ends. */
const continues = (line: Horizontal, lines: readonly ClassifiedLine[]): boolean =>
  lines.some(
    (other) =>
      other !== line &&
      other.orientation === "horizontal" &&
      Math.abs(other.y - line.y) <= CONTINUES_PT &&
      (Math.abs(other.xMin - line.xMax) <= CONTINUES_PT || Math.abs(other.xMax - line.xMin) <= CONTINUES_PT),
  );

const isUnderline = (
  line: ClassifiedLine,
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
): boolean => {
  if (line.orientation !== "horizontal" || (line.thickness ?? 0) > UNDERLINE_MAX_PT || line.xMax <= line.xMin)
    return false;
  if (continues(line, lines)) return false;
  const above = fragments.filter(
    (fragment) =>
      fragment.text.trim() !== "" &&
      fragment.y > line.y &&
      fragment.y - line.y <= UNDERLINE_DROP_SHARE * fragment.height &&
      fragment.x < line.xMax &&
      fragment.x + fragment.width > line.xMin,
  );
  return covered(line.xMin, line.xMax, above) >= UNDERLINE_COVER_SHARE * (line.xMax - line.xMin);
};

/**
 * An END of an underline: a vertical at one of its ends, no taller than the underline's own band. An underline painted
 * as a filled rectangle has two short sides; they are the underline as much as its long sides, and four of them out of
 * two underlined letters outvoted a table's borders (18 p16). A vertical that runs on past the band (a cell border the
 * underline happens to touch) is kept.
 */
const isUnderlineEnd = (line: ClassifiedLine, underlines: readonly Horizontal[]): boolean =>
  line.orientation === "vertical" &&
  underlines.some((underline) => {
    const band = (underline.thickness ?? 0) + CONTINUES_PT;
    return (
      (Math.abs(line.x - underline.xMin) <= CONTINUES_PT || Math.abs(line.x - underline.xMax) <= CONTINUES_PT) &&
      line.yMin >= underline.y - band &&
      line.yMax <= underline.y + band
    );
  });

/** The lines less the text underlines and their ends. */
export function withoutUnderlines(lines: readonly ClassifiedLine[], fragments: readonly Fragment[]): ClassifiedLine[] {
  const underlines = new Set(lines.filter((line): line is Horizontal => isUnderline(line, lines, fragments)));
  if (underlines.size === 0) return [...lines];
  const dropped = [...underlines];
  return lines.filter((line) => !underlines.has(line as Horizontal) && !isUnderlineEnd(line, dropped));
}
