/** THE ROW BOUNDARIES A TEXT HIGHLIGHT DRAWS, measured and dropped. Whether a boundary is one is a case family's
 *  (`../families/highlighted-lines.ts`); this file measures its facts and merges the two rows.
 *  Pure: a grid, the page's fills, fragments and lines in, a grid out. Called by: `./grid-refinements.ts`. */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import type { PaintedBox } from "../detect/hidden-repaints";
import { lowerBound } from "../detect/intervals";
import { MAX_SEPARATOR_THICKNESS } from "../detect/vector-grid";
import { HIGHLIGHTED_LINES } from "../families/highlighted-lines";
import { SAME_LINE_PT, SAME_POSITION_PT } from "../rules";

type HorizontalLine = Extract<ClassifiedLine, { orientation: "horizontal" }>;

/** Bounds against a hostile page, where the grid is left as it is: the rows times the fills and the rules they are asked
 *  of, and the words read under the fills of one page. The fixture PDFs spend under 100 000 of each. */
const MAX_ROW_TESTS = 3_000_000;
const MAX_WORD_TESTS = 3_000_000;

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_POSITION_PT;

/** Does `fill` start and end where the text it covers does? `byHeight` holds the page's words, lowest centre first. */
function hugsItsText(
  fill: PaintedBox,
  byHeight: readonly { word: Fragment; centre: number }[],
  tests: { left: number },
): boolean {
  let left = Infinity;
  let right = -Infinity;
  const first = lowerBound(byHeight.length, (index) => byHeight[index]!.centre > fill.yMin);
  for (let index = first; index < byHeight.length && byHeight[index]!.centre < fill.yMax; index++) {
    if (tests.left-- <= 0) return false;
    const { word } = byHeight[index]!;
    const centre = word.x + word.width / 2;
    if (centre < fill.xMin || centre > fill.xMax) continue;
    left = Math.min(left, word.x);
    right = Math.max(right, word.x + word.width);
  }
  return Math.abs(left - fill.xMin) <= SAME_LINE_PT && Math.abs(right - fill.xMax) <= SAME_LINE_PT;
}

/** The grids without the row boundaries that only a text highlight draws. */
export function withoutHighlightRows(
  grids: readonly TableGrid[],
  fills: readonly PaintedBox[],
  fragments: readonly Fragment[],
  lines: readonly ClassifiedLine[],
): TableGrid[] {
  // A thin fill is a rule painted as a rectangle, never a highlight.
  const bands = fills.filter((fill) => fill.yMax - fill.yMin > MAX_SEPARATOR_THICKNESS);
  if (bands.length === 0 || grids.every((grid) => grid.rowBoundaries.length < 3)) return [...grids];
  const rules = lines.filter(
    (line): line is HorizontalLine =>
      line.orientation === "horizontal" && (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS,
  );
  const byHeight = fragments
    .filter((fragment) => fragment.text.trim().length > 0)
    .map((word) => ({ word, centre: word.y + word.height / 2 }))
    .sort((a, b) => a.centre - b.centre);
  const tests = { left: MAX_WORD_TESTS };
  const hugging = new Map<PaintedBox, boolean>();
  const isHugging = (fill: PaintedBox): boolean => {
    const known = hugging.get(fill) ?? hugsItsText(fill, byHeight, tests);
    hugging.set(fill, known);
    return known;
  };
  return grids.map((grid) => {
    const rows = grid.rowBoundaries;
    if (rows.length * (rules.length + bands.length) > MAX_ROW_TESTS) return grid;
    const left = grid.colBoundaries[0]!;
    const right = grid.colBoundaries[grid.colBoundaries.length - 1]!;
    const isInside = (low: number, high: number): boolean => low < right && high > left;
    const isRuled = (y: number): boolean => rules.some((rule) => isNear(rule.y, y) && isInside(rule.xMin, rule.xMax));
    const isGridRuled = isRuled(rows[0]!) && isRuled(rows[rows.length - 1]!);
    if (!isGridRuled) return grid;
    const isHighlightEdge = (y: number): boolean => {
      if (isRuled(y)) return false;
      const touching = bands.filter(
        (fill) => (isNear(fill.yMin, y) || isNear(fill.yMax, y)) && isInside(fill.xMin, fill.xMax),
      );
      return HIGHLIGHTED_LINES.applies({
        isGridRuled,
        isRuled: false,
        fills: touching.length,
        huggingFills: touching.filter(isHugging).length,
      });
    };
    const kept = rows.filter((y, index) => index === 0 || index === rows.length - 1 || !isHighlightEdge(y));
    return kept.length === rows.length ? grid : { ...grid, rowBoundaries: kept };
  });
}
