/** THE COLUMNS OF A PAGE, from what is visible on it: where a vertical white runs from one horizontal corridor to
 *  another, with content on both sides. Pure geometry on boxes, in default user space (y upwards).
 *  Decides: the corridors (full-width whites), the column lines (x, top, bottom), and which white is too narrow, too
 *  short or too lonely to be a column.
 *  NOT here: reading the PDF (the boxes come from `columns/pdf-page-columns.ts`), finding the tables (their regions
 *  come from the caller and are used as given), what a column becomes on the published page (the rendering, a later lot).
 *  Accepted limit (14/12/2026): a headline that spans some columns but not all, with no corridor of its own, is cut by
 *  the column line under it (L'Alouette p1, « La langue | française en fête »): no word lost, order kept.
 *  Accepted limit (16/12/2026): a note set right under a table, its white no taller than the page's own line whites, is
 *  in the table's slice, and its full lines cross every gutter: no column there, the table read as lines (`05-canada`
 *  p11: a 3.9 pt white, the page's median line white 3.9 pt; p16). No discriminant, the white is the lines' own: we
 *  abstain.
 *  A lone line at the top of one side, a white of more than a line under it, stands above the columns
 *  (`./column-starts.ts`, 17/12/2026: 282-dsfa p1's running title, read as the first line of the right column).
 *
 *  The rules (set on drawings of twelve real pages, 04/12/2026):
 *  1. Everything VISIBLE counts: text, the visible part of images, stroke sides, fills. A drawn element loses 2 pt on each
 *     edge, never below its axis (a rule or a border stays a line), the pieces of one rule welded first; text keeps
 *     its box.
 *  2. A corridor is a full-width white of at least 1 em (the page's median font size) AND at least twice the page's
 *     median line white (the white between a text line and the next one below it in its own column): the rows of a form
 *     or a table are not corridors. Below three such whites, 1 em alone decides. Tried then dropped: the median of the
 *     FULL-WIDTH whites (the first drawings), which a photo beside a column leaves with two or three values.
 *     The page's top and bottom are corridors.
 *  3. A column line runs from a corridor to a corridor, possibly across several, where the texts on either side stand at
 *     least half an em apart; nothing visible crosses it, nor a written space (given by the caller; 07/12/2026), nor a
 *     TAB (a wide space run, `./pdf-page-columns.ts`) on a line alone between two corridors (16/12/2026): a running
 *     footer « title ⇥ 10 » is one line, not a row of the statement above it (`17-fr` p10).
 *  4. Cut by something between two corridors, it is no column there; a line of text may stop it instead, at a white
 *     thinner than a corridor (`./column-text-stop.ts`).
 *  5. Each slice between two corridors it crosses has content on both sides (any visible element: a rule or a table
 *     block counts here; rule 6 then asks for text or an image over the line's whole height); the line covers that
 *     content only. Then the line goes on, up and down, into a slice whose content holds in one column: nothing in it
 *     crosses this line or a line beside it (a block under one column, beside the other's blank; a title over several
 *     columns stops it). Before that, a line is cut at a slice whose content crosses the place of another line that does
 *     not reach it (festival p7: a box over the middle line); the cut-off end is a candidate of its own, judged by rules
 *     6 and 7. `./column-reach.ts`.
 *  6. On each side, in the band up to the neighbouring line, two lines of text (distinct baselines) or an image.
 *  7. Each side is at least 40 pt wide.
 *  8. A table region is one opaque block, exactly as given: the text and the marks inside it do not count on their own.
 *     Tried then dropped: growing a region over the thin marks touching it, which only hid a region handed in at the
 *     wrong height.
 *  Twin lines in one white keep the tallest, at its own x. Rules 6, 7 and the markers: `./column-sides.ts`.
 *  Bounds: past `MAX_COLUMN_OBSTACLES` obstacles, `MAX_CORRIDORS` corridors or `MAX_COLUMN_WORK` units of work, the page
 *  has no column (it reads as before). */

import { withSides, type Obstacle } from "./column-sides";
import { extended, textWhite, withoutTwins, type Channel, type Slice } from "./column-reach";
import { OutOfWork, spend, type Budget } from "./column-work";
import { endAtHorizontals } from "./column-ends";
import { startUnderLoneTops } from "./column-starts";
import { boundedWhiteColumns, MIN_WIDTH_EM, withWhites } from "./column-whites";
import { searchedWithStops, type SeeStretch } from "./column-text-stop";
import { SAME_ROW_PT } from "./rules";

export interface ColumnBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** A text run's box with its baseline and font size. */
export interface ColumnText extends ColumnBox {
  baseline: number;
  fontSize: number;
}

export interface ColumnMark extends ColumnBox {
  kind: "fill" | "stroke" | "image";
}

export interface ColumnsInput {
  page: ColumnBox;
  texts: readonly ColumnText[];
  marks: readonly ColumnMark[];
  /** Table regions, set aside as opaque blocks: the text and marks inside one do not count on their own. */
  tables: readonly ColumnBox[];
  /** The written spaces, which no column crosses; neither text nor drawn, they only block (rule 3). Absent: none. */
  spaces?: readonly ColumnBox[];
  /** The tabs, which block only on a line alone between two corridors (rule 3). Absent: none. */
  tabs?: readonly ColumnBox[];
}

export interface Corridor {
  bottom: number;
  top: number;
}

export interface ColumnLine {
  x: number;
  top: number;
  bottom: number;
  /** The side of the line a column family's framed box stands on (`./families/index.ts#withFamilyColumns`); absent: a
   *  line of the general search. */
  framedBox?: "left" | "right";
}

export interface PageColumns {
  corridors: Corridor[];
  columns: ColumnLine[];
  /** Units of work spent (`MAX_COLUMN_WORK`); absent when the page stopped early (no text, past a bound). */
  work?: number;
}

/** Starting values to calibrate, each seen on the twelve drawn pages:
 *   `DRAWN_TOLERANCE_PT`  2   a photo frame touching a text line no longer closes the white between them
 *   `THIN_HALF_PT`        0.5 a rule or a border thinner than twice the tolerance keeps its axis, this thick
 *   `MEDIAN_WHITE_RATIO`  2   a form's rows (d49 p4) stop being corridors, the festival's photo row stays one; under
 *                             a line of text that stops a line: a form's rows at 1, a catalogue's header at 5.8
 *   `MIN_WHITES`          3   fewer line whites make no median
 *   `LINE_LOOKAHEAD`    200   runs looked at below a run to find the next line of its column
 *   `INSIDE_TABLE_PT`     2   a run or mark this close to a table region's edge belongs to it */
const DRAWN_TOLERANCE_PT = 2;
const THIN_HALF_PT = 0.5;
const MEDIAN_WHITE_RATIO = 2;
const MIN_WHITES = 3;
const LINE_LOOKAHEAD = 200;
const INSIDE_TABLE_PT = 2;
/** Bounds against a hostile page: past these, the page has no column and reads as before. */
export const MAX_COLUMN_OBSTACLES = 20_000;
const MAX_CORRIDORS = 200;
/** Obstacles and corridors looked at, all steps together. Starting value; what real pages spend is a test
 *  (`page-columns.fixtures` in the extractor: the densest page seen, d55 p26, spent 253 627 on 08/12/2026). */
/** Accepted limit (14/12/2026): no bound per DOCUMENT. On 149 fixture PDFs the column step costs at most 0.77 s for a
 *  whole document (113 pages, 6.5 M units, its reading 6.4 s) and 1.4 M units on its densest page: no document is slow
 *  because of it. */
export const MAX_COLUMN_WORK = 20_000_000;
const EDGE_SLACK_PT = 0.5;
/** Above this share of the page, a table region is the page itself, not a table (as `columns/rules.ts#PAPER_SHARE`). */
const PAGE_WIDE_SHARE = 0.8;

const NONE: PageColumns = { corridors: [], columns: [] };

const hasFiniteEdges = (box: ColumnBox): boolean =>
  Number.isFinite(box.xMin) && Number.isFinite(box.xMax) && Number.isFinite(box.yMin) && Number.isFinite(box.yMax);

const cutTo = (box: ColumnBox, page: ColumnBox): ColumnBox | undefined => {
  const cut = {
    xMin: Math.max(box.xMin, page.xMin),
    xMax: Math.min(box.xMax, page.xMax),
    yMin: Math.max(box.yMin, page.yMin),
    yMax: Math.min(box.yMax, page.yMax),
  };
  return cut.xMin <= cut.xMax && cut.yMin <= cut.yMax ? cut : undefined;
};

const inside = (box: ColumnBox, region: ColumnBox): boolean =>
  box.xMin >= region.xMin - INSIDE_TABLE_PT &&
  box.xMax <= region.xMax + INSIDE_TABLE_PT &&
  box.yMin >= region.yMin - INSIDE_TABLE_PT &&
  box.yMax <= region.yMax + INSIDE_TABLE_PT;

/** The pieces of one rule welded end to end, before the tolerance: a rule drawn in pieces, one per table column, would
 *  otherwise lose the tolerance at every joint and open a hole right where a gutter lies (04/12/2026, annual report doc
 *  17). Thin marks of one row (or one column) that touch become one; everything else is left as it is. */
function weldedRules(marks: readonly ColumnMark[]): ColumnMark[] {
  const isThin = (low: number, high: number): boolean => high - low <= 2 * DRAWN_TOLERANCE_PT;
  // One pass. Tried then dropped: three filters, the last searching both thin lists for every mark (quadratic).
  const horizontal: ColumnMark[] = [];
  const vertical: ColumnMark[] = [];
  const rest: ColumnMark[] = [];
  for (const m of marks) {
    const flat = isThin(m.yMin, m.yMax);
    let group = rest;
    if (m.kind !== "image" && flat !== isThin(m.xMin, m.xMax)) group = flat ? horizontal : vertical;
    group.push(m);
  }
  const weld = (pieces: readonly ColumnMark[], along: "x" | "y"): ColumnMark[] => {
    const [lo, hi, acrossLo, acrossHi] =
      along === "x" ? (["xMin", "xMax", "yMin", "yMax"] as const) : (["yMin", "yMax", "xMin", "xMax"] as const);
    const sorted = [...pieces].sort((a, b) => a[acrossLo] - b[acrossLo] || a[lo] - b[lo]);
    const out: ColumnMark[] = [];
    for (const piece of sorted) {
      const last = out[out.length - 1];
      const sameRow = last !== undefined && Math.abs(last[acrossLo] - piece[acrossLo]) <= THIN_HALF_PT;
      if (last !== undefined && sameRow && piece[lo] <= last[hi] + THIN_HALF_PT) {
        last[hi] = Math.max(last[hi], piece[hi]);
        last[acrossHi] = Math.max(last[acrossHi], piece[acrossHi]);
      } else out.push({ ...piece });
    }
    return out;
  };
  return [...rest, ...weld(horizontal, "x"), ...weld(vertical, "y")];
}

/** One edge pair under the tolerance: trimmed by it, never below the axis. */
function shrink(low: number, high: number): [number, number] {
  if (high - low > 2 * DRAWN_TOLERANCE_PT) return [low + DRAWN_TOLERANCE_PT, high - DRAWN_TOLERANCE_PT];
  const middle = (low + high) / 2;
  return [middle - THIN_HALF_PT, middle + THIN_HALF_PT];
}

const median = (values: readonly number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** The median white between a text line and the next line below it that overlaps it horizontally; 0 below
 *  `MIN_WHITES` such whites.
 *  Tried and dropped (16/12/2026): leaving out the text of the page's vector figures (computed before the zones). On
 *  `05-canada` p6 a chart's labels lift the median to 13.13 pt, so the 14.3 pt white above the statement is no corridor
 *  and the statement is read as prose; without them it became an 11x3 table. But the same change, over every fixture
 *  page, folded a list and its heading into a 1x2 table (`06-sshrcs` p26), set a picture or a running footer in a 1x2
 *  table (p38, p82) and added blank paragraphs (`19-pmogo` p10): four losses for one gain. */
function medianLineWhite(texts: readonly Obstacle[]): number {
  const sorted = [...texts].sort((a, b) => b.yMax - a.yMax);
  const whites: number[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const box = sorted[index]!;
    const end = Math.min(sorted.length, index + 1 + LINE_LOOKAHEAD);
    for (let next = index + 1; next < end; next += 1) {
      const below = sorted[next]!;
      // The slack keeps a leading equal to the font size (white 0, float noise) on the next line, not the one after.
      if (below.yMax > box.yMin + EDGE_SLACK_PT || below.xMax <= box.xMin || below.xMin >= box.xMax) continue;
      whites.push(Math.max(0, box.yMin - below.yMax));
      break;
    }
  }
  return whites.length >= MIN_WHITES ? (median(whites) ?? 0) : 0;
}

/** The corridors, top first: the page's top, every full-width white that passes rule 2, the page's bottom; and every
 *  full-width white, top first. */
function findCorridors(
  obstacles: readonly Obstacle[],
  page: ColumnBox,
  emPt: number,
  medianWhite: number,
): { corridors: Corridor[]; whites: Corridor[] } {
  const sorted = [...obstacles].sort((a, b) => b.yMax - a.yMax);
  const whites: Corridor[] = [];
  let lowest = sorted[0]!.yMin;
  for (let index = 1; index < sorted.length; index += 1) {
    const box = sorted[index]!;
    if (lowest - box.yMax > 0) whites.push({ bottom: box.yMax, top: lowest });
    lowest = Math.min(lowest, box.yMin);
  }
  const inner = whites.filter((white) => {
    const height = white.top - white.bottom;
    return height >= emPt && height >= MEDIAN_WHITE_RATIO * medianWhite;
  });
  return {
    whites,
    corridors: [{ bottom: sorted[0]!.yMax, top: page.yMax }, ...inner, { bottom: page.yMin, top: lowest }],
  };
}

/** The tabs on a line alone between two corridors (rule 3): one baseline of text, give or take `SAME_ROW_PT`, in their
 *  slice. A tab beside other lines is a gutter's white (a statement's « label ⇥ figure », `05-canada` p10). */
function loneLineTabs(
  tabs: readonly Obstacle[],
  corridors: readonly Corridor[],
  texts: readonly Obstacle[],
  budget: Budget,
): Obstacle[] {
  spend(budget, tabs.length * (corridors.length + texts.length));
  return tabs.filter((tab) => {
    const middle = (tab.yMin + tab.yMax) / 2;
    const index = corridors.findIndex(
      (above, at) => middle <= above.bottom && middle >= (corridors[at + 1]?.top ?? middle),
    );
    const top = corridors[index]?.bottom ?? Infinity;
    const bottom = corridors[index + 1]?.top ?? -Infinity;
    const lines = texts.flatMap((text) =>
      text.baseline !== undefined && text.baseline < top && text.baseline > bottom ? [text.baseline] : [],
    );
    return lines.every((baseline) => Math.abs(baseline - lines[0]!) <= SAME_ROW_PT);
  });
}

function sliceTable(corridors: readonly Corridor[], obstacles: readonly Obstacle[], budget: Budget): Slice[] {
  spend(budget, corridors.length * obstacles.length);
  const slices: Slice[] = [];
  for (let index = 0; index + 1 < corridors.length; index += 1) {
    slices.push({
      top: corridors[index]!.bottom,
      bottom: corridors[index + 1]!.top,
      count: 0,
      minXMax: Infinity,
      maxXMin: -Infinity,
    });
  }
  for (const box of obstacles) {
    for (const slice of slices) {
      if (box.yMax <= slice.bottom || box.yMin >= slice.top) continue;
      slice.count += 1;
      slice.minXMax = Math.min(slice.minXMax, box.xMax);
      slice.maxXMin = Math.max(slice.maxXMin, box.xMin);
    }
  }
  return slices;
}

/** The free vertical stretches over the open interval (a, b): the gaps between the obstacles that cross it. */
function freeStretches(crossing: readonly Obstacle[], page: ColumnBox): Corridor[] {
  const sorted = [...crossing].sort((a, b) => b.yMax - a.yMax);
  const stretches: Corridor[] = [];
  let top = page.yMax;
  for (const box of sorted) {
    if (box.yMax < top) stretches.push({ top, bottom: box.yMax });
    top = Math.min(top, box.yMin);
  }
  if (top > page.yMin) stretches.push({ top, bottom: page.yMin });
  return stretches;
}

/** Every run of slices a free stretch holds (rules 3 to 5), as [first slice, last slice]. */
function runsOf(
  stretch: Corridor,
  corridors: readonly Corridor[],
  slices: readonly Slice[],
  a: number,
  b: number,
  budget: Budget,
): [number, number][] {
  spend(budget, corridors.length);
  const covered: number[] = [];
  corridors.forEach((corridor, index) => {
    if (corridor.top <= stretch.top + EDGE_SLACK_PT && corridor.bottom >= stretch.bottom - EDGE_SLACK_PT)
      covered.push(index);
  });
  const runs: [number, number][] = [];
  let open: number | undefined;
  for (let k = 0; k + 1 < covered.length; k += 1) {
    const sliceIndex = covered[k]!;
    // Covered corridors are consecutive: a corridor inside the stretch is covered by it.
    const slice = slices[sliceIndex]!;
    const hasBothSides = slice.count > 0 && slice.minXMax <= a && slice.maxXMin >= b;
    if (!hasBothSides || covered[k + 1] !== sliceIndex + 1) {
      if (open !== undefined) runs.push([open, sliceIndex - 1]);
      open = undefined;
      continue;
    }
    open ??= sliceIndex;
  }
  if (open !== undefined) runs.push([open, covered[covered.length - 1]! - 1]);
  return runs;
}

/** Sweeps x over the edges of the obstacles: between two consecutive edges the obstacles crossing are the same, so the
 *  interval is judged once. Neighbouring intervals with the same run make one channel. */
function findChannels(
  obstacles: readonly Obstacle[],
  corridors: readonly Corridor[],
  slices: readonly Slice[],
  page: ColumnBox,
  { xFrom, xTo, see }: { xFrom: number; xTo: number; see: SeeStretch | undefined },
  budget: Budget,
): Channel[] {
  const edges = [...new Set(obstacles.flatMap((box) => [box.xMin, box.xMax]))]
    .filter((x) => x >= xFrom && x <= xTo)
    .sort((a, b) => a - b);
  const byStart = [...obstacles].sort((a, b) => a.xMin - b.xMin);
  let active: Obstacle[] = [];
  let next = 0;
  const open = new Map<string, Channel>();
  const done: Channel[] = [];
  for (let index = 0; index + 1 < edges.length; index += 1) {
    const a = edges[index]!;
    const b = edges[index + 1]!;
    while (next < byStart.length && byStart[next]!.xMin <= a) active.push(byStart[next++]!);
    spend(budget, 2 * active.length);
    active = active.filter((box) => box.xMax > a);
    const crossing = active.filter((box) => box.xMin <= a && box.xMax >= b);
    spend(budget, crossing.length);
    const seen = new Set<string>();
    for (const stretch of freeStretches(crossing, page)) {
      see?.(stretch, crossing, a, b);
      for (const [first, last] of runsOf(stretch, corridors, slices, a, b, budget)) {
        const key = `${first}|${last}`;
        seen.add(key);
        const channel = open.get(key);
        if (channel === undefined) open.set(key, { xFrom: a, xTo: b, first, last });
        else channel.xTo = b;
      }
    }
    for (const [key, channel] of open) {
      if (seen.has(key)) continue;
      done.push(channel);
      open.delete(key);
    }
  }
  return [...done, ...open.values()];
}

/** The corridors and column lines of one page. A page past the bounds, or with no text, has none. */
export function findPageColumns(input: ColumnsInput): PageColumns {
  try {
    return columnsWithin(input, { left: MAX_COLUMN_WORK });
  } catch (error) {
    if (error instanceof OutOfWork) return NONE;
    throw error;
  }
}

function columnsWithin(input: ColumnsInput, budget: Budget): PageColumns {
  const { page } = input;
  // A « table » over most of the page is no table to set aside (crop marks read as a page-wide grid, sd-4979761; a
  // page-wide frame, dgf p2): as a page-wide fill is the paper. A real page-wide table keeps its borders, which block.
  const pageArea = (page.xMax - page.xMin) * (page.yMax - page.yMin);
  const tables = input.tables.filter((table) => {
    if (!hasFiniteEdges(table)) return false;
    const cut = cutTo(table, page);
    return cut !== undefined && (cut.xMax - cut.xMin) * (cut.yMax - cut.yMin) <= PAGE_WIDE_SHARE * pageArea;
  });
  // Charged before any box is read: every box is tested against every table.
  const spaceCount = (input.spaces?.length ?? 0) + (input.tabs?.length ?? 0);
  spend(budget, tables.length * (input.texts.length + input.marks.length + spaceCount));
  const free = (box: ColumnBox): boolean => !tables.some((table) => inside(box, table));
  const texts: Obstacle[] = input.texts
    .filter((text) => hasFiniteEdges(text) && Number.isFinite(text.baseline) && free(text))
    .flatMap((text) => {
      const cut = Number.isFinite(text.fontSize) && text.fontSize > 0 ? cutTo(text, page) : undefined;
      return cut === undefined
        ? []
        : [{ ...cut, kind: "text" as const, baseline: text.baseline, fontSize: text.fontSize }];
    });
  const drawn: Obstacle[] = weldedRules(input.marks.filter((mark) => hasFiniteEdges(mark) && free(mark))).flatMap(
    (mark) => {
      const cut = cutTo(mark, page);
      if (cut === undefined) return [];
      const [xMin, xMax] = shrink(cut.xMin, cut.xMax);
      const [yMin, yMax] = shrink(cut.yMin, cut.yMax);
      return [{ xMin, xMax, yMin, yMax, kind: mark.kind === "image" ? ("image" as const) : ("other" as const) }];
    },
  );
  const blocks: Obstacle[] = tables.flatMap((table) => {
    const cut = cutTo(table, page);
    return cut === undefined ? [] : [{ ...cut, kind: "other" as const }];
  });
  const blocking = (space: ColumnBox): Obstacle[] => {
    const cut = hasFiniteEdges(space) && free(space) ? cutTo(space, page) : undefined;
    return cut === undefined ? [] : [{ ...cut, kind: "other" as const }];
  };
  const written = (input.spaces ?? []).flatMap(blocking);
  const tabs = (input.tabs ?? []).flatMap(blocking);
  // The corridors and slices come from what is visible: a lone space must not cut a corridor. The spaces only block.
  const visible = [...texts, ...drawn, ...blocks];
  if (texts.length === 0 || visible.length + written.length + tabs.length > MAX_COLUMN_OBSTACLES) return NONE;

  const emPt = median(texts.map((text) => text.fontSize ?? 0)) ?? 0;
  const medianWhite = medianLineWhite(texts);
  const { corridors, whites } = findCorridors(visible, page, emPt, medianWhite);
  if (corridors.length > MAX_CORRIDORS) return NONE;
  const spaces = [...written, ...loneLineTabs(tabs, corridors, texts, budget)];
  const obstacles = [...visible, ...spaces];
  // Candidate x run over the text AND the images: a column of pictures left of all the text is a column (rule 6).
  let xFrom = Infinity;
  let xTo = -Infinity;
  for (const box of obstacles) {
    if (box.kind === "other") continue;
    xFrom = Math.min(xFrom, box.xMin);
    xTo = Math.max(xTo, box.xMax);
  }
  // Searched on the corridors, and again on the whites where a line of text stops a line (`./column-text-stop.ts`).
  const search = (cut: readonly Corridor[], see?: SeeStretch): { slices: Slice[]; channels: Channel[] } => {
    const table = sliceTable(cut, visible, budget);
    return { slices: table, channels: findChannels(obstacles, cut, table, page, { xFrom, xTo, see }, budget) };
  };
  const minWhite = MEDIAN_WHITE_RATIO * medianWhite;
  const scene = { whites, corridors, visible, spaces: new Set(spaces), emPt, minWhite, maxCorridors: MAX_CORRIDORS };
  const { slices, channels } = searchedWithStops(search, scene, budget);
  const found = channels.filter((channel) => textWhite(channel, texts, slices, budget) >= MIN_WIDTH_EM * emPt);
  const lineOf = (channel: Channel): ColumnLine & { channel: Channel; width: number } => ({
    x: (channel.xFrom + channel.xTo) / 2,
    width: channel.xTo - channel.xFrom,
    top: slices[channel.first]!.top,
    bottom: slices[channel.last]!.bottom,
    channel,
  });
  const byX = (a: ColumnLine, b: ColumnLine): number => a.x - b.x || b.top - a.top;
  // Rules 6 and 7 run BEFORE the reach too: a false candidate (the white between bullets and their text, a sliver
  // over a photo) must neither cut a real line nor narrow its sides (review, 04/12/2026: it cut festival p7 under its
  // photos, and a list under a column removed the column). Then again after the reach, on the final heights.
  const sound = withSides(withoutTwins(found, obstacles, slices, budget).map(lineOf).sort(byX), obstacles, budget);
  // Twins again after the reach: two candidates of one gutter may reach the same slices (review, 04/12/2026).
  const reached = withoutTwins(
    extended(
      sound.map((line) => line.channel),
      obstacles,
      slices,
      { emPt, budget },
    ),
    obstacles,
    slices,
    budget,
  );
  const columns = withSides(reached.map(lineOf).sort(byX), obstacles, budget).map(({ x, top, bottom }) => ({
    x,
    top,
    bottom,
  }));
  // The big whites (`./column-whites.ts`): where no line of the full-width search stands, or over the pieces it broke
  // a gutter into (`withWhites`); not the spaces: a white keeps only the lines right of it that start together, which
  // no river of justified spaces does.
  // Each line then ends at the first horizontal white of its columns (`./column-ends.ts`).
  // A lone line at the top of one side stands above the columns (`./column-starts.ts`).
  const all = startUnderLoneTops(
    endAtHorizontals(
      withWhites(columns, boundedWhiteColumns(visible, corridors, page, emPt, budget), emPt),
      visible,
      emPt,
    ),
    visible,
    budget,
  );
  return { corridors, columns: all, work: MAX_COLUMN_WORK - budget.left };
}
