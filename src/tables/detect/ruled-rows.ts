/** THE GRID OF A TABLE RULED BY ROWS ONLY, its rules painted cell by cell (`../families/rules-cut-at-cells.ts`, the
 *  family that decides; 17/12/2026, `dgf-587c284cc386` p2). Measures, on the thin horizontals of a page: the rules (the
 *  pieces at one height, within `SAME_POSITION_PT`), the joints where a rule's pieces meet, the stacks of rules cut at
 *  the same joints; and, on the text, the lines of each row, the header line above the first rule, the words that
 *  cross a joint or stand beside. Builds the grid the family accepts: its columns at the rules' ends and joints, its
 *  rows at the rules, plus a header row one row's height above the first rule when a line stands there.
 *  A rule whose pieces leave a gap is no rule of a table (two rules side by side): it breaks a stack.
 *  Pure. Called by: `./pdf-table-detector.ts`. */
import { buildMergeMap, type ClassifiedLine, type Fragment, type MergeMap, type TableGrid } from "doc-ir/internal";
import { SAME_POSITION_PT } from "../rules";
import { RULES_CUT_AT_CELLS, type RuledRowsFacts } from "../families/rules-cut-at-cells";
import { groupFragmentsIntoVisualLines } from "./fragment-cells";
import { MAX_SEPARATOR_THICKNESS } from "./vector-grid";

/** A rule: its height, and its ends and joints from the left. */
interface Rule {
  readonly y: number;
  readonly cuts: readonly number[];
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_POSITION_PT;

/** The ends and joints of the pieces at one height, or `undefined` when a gap parts them. Pieces with the same ends are
 *  one piece (the two long sides of a thin fill). */
function cutsOf(pieces: readonly { xMin: number; xMax: number }[]): number[] | undefined {
  const sorted = [...pieces].sort((a, b) => a.xMin - b.xMin || a.xMax - b.xMax);
  const cuts = [sorted[0]!.xMin, sorted[0]!.xMax];
  for (const piece of sorted.slice(1)) {
    const last = cuts[cuts.length - 1]!;
    if (near(piece.xMin, cuts[cuts.length - 2]!) && near(piece.xMax, last)) continue;
    if (!near(piece.xMin, last)) return undefined;
    cuts[cuts.length - 1] = (last + piece.xMin) / 2;
    cuts.push(piece.xMax);
  }
  return cuts;
}

/** The page's rules, top down: thin horizontals within `SAME_POSITION_PT` of each other in height are one rule. */
function rulesOf(lines: readonly ClassifiedLine[]): Rule[] {
  const flats = lines
    .flatMap((line) =>
      line.orientation === "horizontal" && (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS ? [line] : [],
    )
    .sort((a, b) => b.y - a.y);
  const bands: (typeof flats)[] = [];
  for (const flat of flats) {
    const band = bands.at(-1);
    if (band !== undefined && near(band[0]!.y, flat.y)) band.push(flat);
    else bands.push([flat]);
  }
  return bands.flatMap((band) => {
    const cuts = cutsOf(band);
    const y = band.reduce((sum, flat) => sum + flat.y, 0) / band.length;
    return cuts === undefined ? [] : [{ y, cuts }];
  });
}

/** The stacks of consecutive rules cut at the same places, with one joint or more. */
function stacksOf(rules: readonly Rule[]): Rule[][] {
  const same = (a: Rule, b: Rule): boolean =>
    a.cuts.length === b.cuts.length && a.cuts.every((cut, index) => near(cut, b.cuts[index]!));
  const stacks: Rule[][] = [];
  for (const rule of rules) {
    const stack = stacks.at(-1);
    if (stack !== undefined && same(stack[0]!, rule)) stack.push(rule);
    else stacks.push([rule]);
  }
  return stacks.filter((stack) => stack[0]!.cuts.length >= 3);
}

/** An inked fragment with its centre height and its rank among the page's fragments. */
interface Centred {
  readonly fragment: Fragment;
  readonly centre: number;
  readonly rank: number;
}

/** The first index of `sorted` whose centre passes `isPast`, the centres rising (binary search). */
function firstPast(sorted: readonly Centred[], isPast: (centre: number) => boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (isPast(sorted[middle]!.centre)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The inked fragments whose centre stands strictly between `bottom` and `top`, in the page's order. They are sorted by
 *  centre ONCE and each band is taken by binary search (17/12/2026: filtering every fragment again for each rule cost
 *  rules × fragments, 38 s for 20 000 rules, `./ruled-rows.cost.test.ts`). A centre that is no finite number stands
 *  strictly between no two heights: it is left out from the start. */
function bandReader(fragments: readonly Fragment[]): (top: number, bottom: number) => Fragment[] {
  const sorted = fragments
    .map((fragment, rank) => ({ fragment, centre: fragment.y + fragment.height / 2, rank }))
    .filter(({ fragment, centre }) => fragment.text.trim().length > 0 && Number.isFinite(centre))
    .sort((a, b) => a.centre - b.centre || a.rank - b.rank);
  return (top, bottom) => {
    if (Number.isNaN(top) || Number.isNaN(bottom)) return [];
    const from = firstPast(sorted, (centre) => centre > bottom);
    const to = firstPast(sorted, (centre) => centre >= top);
    return sorted
      .slice(from, Math.max(from, to))
      .sort((a, b) => a.rank - b.rank)
      .map(({ fragment }) => fragment);
  };
}

/** The family's facts on one stack, and its grid's top. */
function measureStack(
  stack: readonly Rule[],
  between: (top: number, bottom: number) => Fragment[],
): { facts: RuledRowsFacts; top: number } {
  const cuts = stack[0]!.cuts;
  const left = cuts[0]!;
  const right = cuts[cuts.length - 1]!;
  const lineCount = (band: readonly Fragment[]): number =>
    groupFragmentsIntoVisualLines(band.filter((fragment) => fragment.x < right && fragment.x + fragment.width > left))
      .length;
  const first = stack[0]!.y;
  const above = first + (first - stack[1]!.y);
  const headerLines = lineCount(between(above, first));
  const top = headerLines === 0 ? first : above;
  const band = between(top, stack[stack.length - 1]!.y);
  const joints = cuts.slice(1, -1);
  const strayWords = band.filter(
    (fragment) =>
      fragment.x + fragment.width <= left ||
      fragment.x >= right ||
      joints.some((joint) => fragment.x < joint && fragment.x + fragment.width > joint),
  ).length;
  const columnOf = (fragment: Fragment): number => cuts.findIndex((cut) => fragment.x + fragment.width / 2 < cut) - 1;
  return {
    facts: {
      rules: stack.length,
      columns: cuts.length - 1,
      linesPerRow: stack.slice(1).map((rule, index) => lineCount(between(stack[index]!.y, rule.y))),
      headerLines,
      strayWords,
      contentColumns: new Set(band.map(columnOf).filter((column) => column >= 0)).size,
    },
    top,
  };
}

/** The grids of the page's tables ruled by rows only, each one the family accepts (`RULES_CUT_AT_CELLS`). */
export function ruledRowGrids(lines: readonly ClassifiedLine[], fragments: readonly Fragment[]): TableGrid[] {
  const stacks = stacksOf(rulesOf(lines)).filter((stack) => stack.length >= 2);
  if (stacks.length === 0) return [];
  const between = bandReader(fragments);
  return stacks.flatMap((stack) => {
    const { facts, top } = measureStack(stack, between);
    if (!RULES_CUT_AT_CELLS.applies(facts)) return [];
    const rows = stack.map((rule) => rule.y);
    return [{ rowBoundaries: top === rows[0] ? rows : [top, ...rows], colBoundaries: [...stack[0]!.cuts] }];
  });
}

/** The page's grids with its row-ruled grids (`ruledRowGrids`): a one-column frame around one gives way to it, as to the
 *  grids drawn inside it (`./frame-contents.ts`); one that shares a band with a grid of columns is left out (that grid's
 *  rules already read it). */
export function withRuledRows(grids: readonly TableGrid[], ruled: readonly TableGrid[]): TableGrid[] {
  const boxOf = (grid: TableGrid) => ({
    left: grid.colBoundaries[0]!,
    right: grid.colBoundaries[grid.colBoundaries.length - 1]!,
    top: grid.rowBoundaries[0]!,
    bottom: grid.rowBoundaries[grid.rowBoundaries.length - 1]!,
  });
  const overlaps = (a: TableGrid, b: TableGrid): boolean => {
    const [p, q] = [boxOf(a), boxOf(b)];
    return p.left < q.right && q.left < p.right && p.bottom < q.top && q.bottom < p.top;
  };
  const isFrameAround = (frame: TableGrid, inner: TableGrid): boolean => {
    const [outer, box] = [boxOf(frame), boxOf(inner)];
    return (
      frame.colBoundaries.length === 2 &&
      outer.left <= box.left + SAME_POSITION_PT &&
      outer.right >= box.right - SAME_POSITION_PT &&
      outer.top >= box.top &&
      outer.bottom <= box.bottom
    );
  };
  const kept = ruled.filter((inner) => grids.every((grid) => !overlaps(grid, inner) || isFrameAround(grid, inner)));
  return [...grids.filter((grid) => !kept.some((inner) => isFrameAround(grid, inner))), ...kept];
}

/** A row-ruled grid merges no cell: no vertical is drawn, and the gaps the merge reading looks for are everywhere. */
export function unmergedCells(grid: TableGrid): MergeMap {
  const ones = grid.colBoundaries.slice(1).map(() => 1);
  return buildMergeMap(
    grid,
    grid.rowBoundaries.slice(1).map(() => ones),
  );
}
