/** THE COLUMNS OF A PAGE, from what is visible on it: where a vertical white runs from one horizontal corridor to
 *  another, with content on both sides. Pure geometry on boxes, in default user space (y upwards).
 *  Decides: the corridors (full-width whites), the column lines (x, top, bottom), and which white is too narrow, too
 *  short or too lonely to be a column.
 *  NOT here: reading the PDF (the boxes come from `extractor/pdf-page-columns.ts`), the tables (set aside by the caller as
 *  opaque blocks), what a column becomes on the published page (the rendering, a later lot).
 *
 *  The rules (set on drawings of twelve real pages, 04/12/2026):
 *  1. Everything VISIBLE counts: text, the visible part of images, stroke sides, fills. A drawn element loses 2 pt on each
 *     edge, never below its axis (a rule or a border stays a line); text keeps its box.
 *  2. A corridor is a full-width white of at least 1 em (the page's median font size) AND at least twice the page's
 *     median line white (the white between a text line and the next one below it in its own column): the rows of a form
 *     or a table are not corridors. Below three such whites, 1 em alone decides. Tried then dropped: the median of the
 *     FULL-WIDTH whites (the first drawings), which a photo beside a column leaves with two or three values.
 *     The page's top and bottom are corridors.
 *  3. A column line runs from a corridor to a corridor, possibly across several; nothing visible crosses it.
 *  4. Cut by something between two corridors, it is no column there.
 *  5. Each slice between two corridors it crosses has content on both sides; the line covers that content only.
 *  6. On each side, in the band up to the neighbouring line, two lines of text (distinct baselines) or an image.
 *  7. Each side is at least 40 pt wide.
 *  Twin lines in one white keep the tallest, at its own x. */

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
}

export interface Corridor {
  bottom: number;
  top: number;
}

export interface ColumnLine {
  x: number;
  top: number;
  bottom: number;
}

export interface PageColumns {
  corridors: Corridor[];
  columns: ColumnLine[];
}

/** Starting values to calibrate, each seen on the twelve drawn pages:
 *   `DRAWN_TOLERANCE_PT`  2   a photo frame touching a text line no longer closes the white between them
 *   `THIN_HALF_PT`        0.5 a rule or a border thinner than twice the tolerance keeps its axis, this thick
 *   `MEDIAN_WHITE_RATIO`  2   a form's rows (d49 p4) stop being corridors, the festival's photo row stays one
 *   `MIN_WHITES`          3   fewer line whites make no median
 *   `LINE_LOOKAHEAD`    200   runs looked at below a run to find the next line of its column
 *   `MIN_SIDE_PT`        40   as `gutter.ts#MIN_COLUMN_PT`: a bullet (5 pt) is no column, the narrowest real one is 142
 *   `SAME_BASELINE_PT`    2   two sizes on one line are one line
 *   `TABLE_REACH_PT`      3   a table region reaches its own border, which the detector may stop short of (d55 p30)
 *   `TABLE_GROWTH_ROUNDS` 8   sides of a border chained one to the next */
const DRAWN_TOLERANCE_PT = 2;
const THIN_HALF_PT = 0.5;
const MEDIAN_WHITE_RATIO = 2;
const MIN_WHITES = 3;
const LINE_LOOKAHEAD = 200;
const MIN_SIDE_PT = 40;
const SAME_BASELINE_PT = 2;
const TABLE_REACH_PT = 3;
const TABLE_GROWTH_ROUNDS = 8;
/** Bounds against a hostile page: past these, the page has no column and reads as before. */
export const MAX_COLUMN_OBSTACLES = 20_000;
const MAX_CORRIDORS = 200;
const EDGE_SLACK_PT = 0.5;

type Kind = "text" | "image" | "other";
interface Obstacle extends ColumnBox {
  kind: Kind;
}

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
  box.xMin >= region.xMin - SAME_BASELINE_PT &&
  box.xMax <= region.xMax + SAME_BASELINE_PT &&
  box.yMin >= region.yMin - SAME_BASELINE_PT &&
  box.yMax <= region.yMax + SAME_BASELINE_PT;

/** One edge pair under the tolerance: trimmed by it, never below the axis. */
function shrink(low: number, high: number): [number, number] {
  if (high - low > 2 * DRAWN_TOLERANCE_PT) return [low + DRAWN_TOLERANCE_PT, high - DRAWN_TOLERANCE_PT];
  const middle = (low + high) / 2;
  return [middle - THIN_HALF_PT, middle + THIN_HALF_PT];
}

const isThin = (box: ColumnBox): boolean =>
  box.xMax - box.xMin <= 2 * DRAWN_TOLERANCE_PT || box.yMax - box.yMin <= 2 * DRAWN_TOLERANCE_PT;

/** Each table region grown over the thin marks that touch it (its own borders, stroked or drawn as thin fills), a bounded
 *  number of rounds: a border is a chain of sides. Never over an image or a thick fill (a photo touching a table must not
 *  be swallowed, nor the page after it). */
function grownTables(tables: readonly ColumnBox[], marks: readonly ColumnMark[]): ColumnBox[] {
  const borders = marks.filter((mark) => mark.kind !== "image" && isThin(mark));
  return tables.map((table) => {
    const grown = { ...table };
    for (let round = 0; round < TABLE_GROWTH_ROUNDS; round += 1) {
      let hasGrown = false;
      for (const mark of borders) {
        const touches =
          mark.xMin <= grown.xMax + TABLE_REACH_PT &&
          mark.xMax >= grown.xMin - TABLE_REACH_PT &&
          mark.yMin <= grown.yMax + TABLE_REACH_PT &&
          mark.yMax >= grown.yMin - TABLE_REACH_PT;
        const isInside =
          mark.xMin >= grown.xMin && mark.xMax <= grown.xMax && mark.yMin >= grown.yMin && mark.yMax <= grown.yMax;
        if (!touches || isInside) continue;
        grown.xMin = Math.min(grown.xMin, mark.xMin);
        grown.xMax = Math.max(grown.xMax, mark.xMax);
        grown.yMin = Math.min(grown.yMin, mark.yMin);
        grown.yMax = Math.max(grown.yMax, mark.yMax);
        hasGrown = true;
      }
      if (!hasGrown) break;
    }
    return grown;
  });
}

const median = (values: readonly number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** The median white between a text line and the next line below it that overlaps it horizontally; 0 below
 *  `MIN_WHITES` such whites. */
function medianLineWhite(texts: readonly Obstacle[]): number {
  const sorted = [...texts].sort((a, b) => b.yMax - a.yMax);
  const whites: number[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const box = sorted[index]!;
    const end = Math.min(sorted.length, index + 1 + LINE_LOOKAHEAD);
    for (let next = index + 1; next < end; next += 1) {
      const below = sorted[next]!;
      if (below.yMax > box.yMin || below.xMax <= box.xMin || below.xMin >= box.xMax) continue;
      whites.push(box.yMin - below.yMax);
      break;
    }
  }
  return whites.length >= MIN_WHITES ? (median(whites) ?? 0) : 0;
}

/** The corridors, top first: the page's top, every full-width white that passes rule 2, the page's bottom. */
function findCorridors(obstacles: readonly Obstacle[], page: ColumnBox, emPt: number, medianWhite: number): Corridor[] {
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
  return [{ bottom: sorted[0]!.yMax, top: page.yMax }, ...inner, { bottom: page.yMin, top: lowest }];
}

/** What each slice (between corridor `i` and corridor `i + 1`) needs for rule 5, in O(1) per question: the smallest
 *  right edge and the largest left edge of its obstacles. */
interface Slice {
  top: number;
  bottom: number;
  count: number;
  minXMax: number;
  maxXMin: number;
}

function sliceTable(corridors: readonly Corridor[], obstacles: readonly Obstacle[]): Slice[] {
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
): [number, number][] {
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

interface Channel {
  xFrom: number;
  xTo: number;
  first: number;
  last: number;
}

/** Sweeps x over the edges of the obstacles: between two consecutive edges the obstacles crossing are the same, so the
 *  interval is judged once. Neighbouring intervals with the same run make one channel. */
function findChannels(
  obstacles: readonly Obstacle[],
  corridors: readonly Corridor[],
  slices: readonly Slice[],
  page: ColumnBox,
  xFrom: number,
  xTo: number,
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
    active = active.filter((box) => box.xMax > a);
    const crossing = active.filter((box) => box.xMin <= a && box.xMax >= b);
    const seen = new Set<string>();
    for (const stretch of freeStretches(crossing, page)) {
      for (const [first, last] of runsOf(stretch, corridors, slices, a, b)) {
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

/** Twins: two channels with nothing visible between them, over the height they share, are one white; the tallest stays. */
function withoutTwins(
  channels: readonly Channel[],
  obstacles: readonly Obstacle[],
  slices: readonly Slice[],
): Channel[] {
  const height = (channel: Channel): number => slices[channel.first]!.top - slices[channel.last]!.bottom;
  const kept: Channel[] = [];
  for (const channel of [...channels].sort((a, b) => height(b) - height(a) || a.xFrom - b.xFrom)) {
    const twin = kept.some((other) => {
      const top = Math.min(slices[other.first]!.top, slices[channel.first]!.top);
      const bottom = Math.max(slices[other.last]!.bottom, slices[channel.last]!.bottom);
      if (top <= bottom) return false;
      const from = Math.min(other.xTo, channel.xTo);
      const to = Math.max(other.xFrom, channel.xFrom);
      return !obstacles.some((box) => box.xMax > from && box.xMin < to && box.yMax > bottom && box.yMin < top);
    });
    if (!twin) kept.push(channel);
  }
  return kept;
}

/** Rules 6 and 7, repeated until stable: a line whose side is too narrow, or holds neither two lines of text nor an
 *  image, goes; its neighbours are then judged again against the next line or the content's edge. */
function withSides(lines: ColumnLine[], obstacles: readonly Obstacle[]): ColumnLine[] {
  let current = lines;
  for (;;) {
    const failing = current.find((line) => !hasSides(line, current, obstacles));
    if (failing === undefined) return current;
    current = current.filter((line) => line !== failing);
  }
}

function hasSides(line: ColumnLine, lines: readonly ColumnLine[], obstacles: readonly Obstacle[]): boolean {
  const inSpan = obstacles.filter((box) => box.yMax > line.bottom && box.yMin < line.top);
  const overlapping = lines.filter((other) => other !== line && other.top > line.bottom && other.bottom < line.top);
  const leftEdge = Math.max(
    ...overlapping.filter((other) => other.x < line.x).map((other) => other.x),
    Math.min(...inSpan.map((box) => box.xMin)),
  );
  const rightEdge = Math.min(
    ...overlapping.filter((other) => other.x > line.x).map((other) => other.x),
    Math.max(...inSpan.map((box) => box.xMax)),
  );
  if (line.x - leftEdge < MIN_SIDE_PT || rightEdge - line.x < MIN_SIDE_PT) return false;
  return hasContent(inSpan, leftEdge, line.x) && hasContent(inSpan, line.x, rightEdge);
}

/** Two lines of text (distinct baselines) or an image, whose centre lies in the band. */
function hasContent(boxes: readonly Obstacle[], from: number, to: number): boolean {
  const inBand = boxes.filter((box) => (box.xMin + box.xMax) / 2 > from && (box.xMin + box.xMax) / 2 < to);
  if (inBand.some((box) => box.kind === "image")) return true;
  const baselines = inBand
    .filter((box): box is Obstacle & { baseline: number } => box.kind === "text" && "baseline" in box)
    .map((box) => box.baseline)
    .sort((a, b) => a - b);
  let distinct = 0;
  let last = -Infinity;
  for (const baseline of baselines) {
    if (baseline - last > SAME_BASELINE_PT) distinct += 1;
    last = baseline;
  }
  return distinct >= 2;
}

/** The corridors and column lines of one page. A page past the bounds, or with no text, has none. */
export function findPageColumns(input: ColumnsInput): PageColumns {
  const { page } = input;
  const tables = grownTables(input.tables.filter(hasFiniteEdges), input.marks.filter(hasFiniteEdges));
  const free = (box: ColumnBox): boolean => !tables.some((table) => inside(box, table));
  const texts: Obstacle[] = input.texts
    .filter((text) => hasFiniteEdges(text) && Number.isFinite(text.baseline) && free(text))
    .flatMap((text) => {
      const cut = cutTo(text, page);
      return cut === undefined ? [] : [{ ...text, ...cut, kind: "text" as const }];
    });
  const drawn: Obstacle[] = input.marks
    .filter((mark) => hasFiniteEdges(mark) && free(mark))
    .flatMap((mark) => {
      const cut = cutTo(mark, page);
      if (cut === undefined) return [];
      const [xMin, xMax] = shrink(cut.xMin, cut.xMax);
      const [yMin, yMax] = shrink(cut.yMin, cut.yMax);
      return [{ xMin, xMax, yMin, yMax, kind: mark.kind === "image" ? ("image" as const) : ("other" as const) }];
    });
  const blocks: Obstacle[] = tables.flatMap((table) => {
    const cut = cutTo(table, page);
    return cut === undefined ? [] : [{ ...cut, kind: "other" as const }];
  });
  const obstacles = [...texts, ...drawn, ...blocks];
  if (texts.length === 0 || obstacles.length > MAX_COLUMN_OBSTACLES) return NONE;

  const emPt = median(texts.map((text) => (text as unknown as ColumnText).fontSize)) ?? 0;
  const corridors = findCorridors(obstacles, page, emPt, medianLineWhite(texts));
  if (corridors.length > MAX_CORRIDORS) return NONE;
  const slices = sliceTable(corridors, obstacles);
  let xFrom = Infinity;
  let xTo = -Infinity;
  for (const text of texts) {
    xFrom = Math.min(xFrom, text.xMin);
    xTo = Math.max(xTo, text.xMax);
  }
  const channels = withoutTwins(findChannels(obstacles, corridors, slices, page, xFrom, xTo), obstacles, slices);
  const lines = channels
    .map((channel) => ({
      x: (channel.xFrom + channel.xTo) / 2,
      top: slices[channel.first]!.top,
      bottom: slices[channel.last]!.bottom,
    }))
    .sort((a, b) => a.x - b.x || b.top - a.top);
  return { corridors, columns: withSides(lines, obstacles) };
}
