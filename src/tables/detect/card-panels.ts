/** THE CARD PANELS OF A PAGE, MEASURED (family « stat cards », `../families/stat-cards.ts`, 17/12/2026): filled panels of
 *  one colour set in a grid of rows and columns, each holding a short text, and what the family reads on them.
 *  dgf-587c284cc386 p1: six grey rounded panels, three per row in two rows, each a large number then a sentence; read as
 *  prose, the three panels of a row came out line by line across each other.
 *  Decides: which fills are panels (a fill holding some text, no smaller fill of its colour inside), how panels of one
 *  colour line up into rows and a grid (`tolerancePt`), and the facts of each grid. NOT here: the family's condition
 *  (`../families/stat-cards.ts`), the grid it becomes in the detector (`./pdf-table-detector.ts`), the cells' reading
 *  (`../render/card-grid.ts`).
 *  Pure. Called by: `./pdf-table-detector.ts`. */
import type { Fragment, TableGrid } from "doc-ir/internal";

/** A visible fill of the page as this module reads it (`extractor/pdf-visible-marks.ts#VisibleMark`, written here in the
 *  fields read): the box of the whole painted path, curves included. The detector's own fills (`./page-walk.ts`) lose a
 *  rounded panel, its curves dropped down to one straight side. */
export interface PanelFill {
  readonly color?: string | undefined;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** A panel's box, PDF points, y upward. */
export interface PanelBox {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/** What is measured on one grid of panels, nothing more: the family is written in these facts only. */
export interface CardGridFacts {
  readonly rows: number;
  readonly columns: number;
  /** The largest disagreement, in points, between what a regular grid makes equal: every panel's width, the left and
   *  right edges of a column, the top and the height of the panels of a row. */
  readonly spreadPt: number;
  /** The narrowest white between two panels side by side, and between two rows, in points: below or at 0 they touch. */
  readonly columnGapPt: number;
  readonly rowGapPt: number;
  /** Inked fragments in the grid's outer box that no panel holds. */
  readonly textOutsidePanels: number;
  /** Every panel's first inked text opens on a digit. */
  readonly opensOnNumber: boolean;
  /** The smallest ratio, over the panels, of the first line's size to the page's body size. */
  readonly numberSizeRatio: number;
}

export interface CardGrid {
  /** The panels, row by row from the top, each row from the left. */
  readonly panels: readonly (readonly PanelBox[])[];
  readonly facts: CardGridFacts;
}

/** A COLOUR WITH MORE TEXT-HOLDING FILLS THAN THIS MAKES NO CARD GRID, and pays no nesting test nor facts: both compare
 *  pairs, and a page may hold 20 000 fills of one colour (`MAX_VISIBLE_MARKS`, highlighted text: 31 s). Starting value
 *  to calibrate. Measured on the 193 fixture PDFs (17/12/2026), colours holding text in four fills or more: the one
 *  card grid the family holds has 6 (dgf p1); 245 colour-pages have 4 to 64, 16 have 65 to 193, all table cell shadings
 *  (`#c6d9f1` of the 2015 Word plans, 19-pmogo p14 the largest), none a card grid. */
export const MAX_CARD_PANELS = 64;

/** Starting value to calibrate (17/12/2026, counter-review): the fills holding text on one page, all colours together,
 *  past which the page holds no card grid. `MAX_CARD_PANELS` bounds one colour only: 5 000 colours of four fills each, a
 *  2 × 2 grid over the page's words, cost 15 s. Measured on the 193 fixture PDFs: 193 text-holding fills on the page
 *  that has the most, 6 on the one card grid the family holds (dgf p1). */
const MAX_PAGE_PANELS = 4 * MAX_CARD_PANELS;

const centreOf = (fragment: Fragment): { x: number; y: number } => ({
  x: fragment.x + fragment.width / 2,
  y: fragment.y + fragment.height / 2,
});

const holds = (box: PanelBox, fragment: Fragment): boolean => {
  const { x, y } = centreOf(fragment);
  return x >= box.left && x <= box.right && y >= box.bottom && y <= box.top;
};

const toPanel = (fill: PanelFill): PanelBox => ({
  left: fill.xMin,
  right: fill.xMax,
  bottom: fill.yMin,
  top: fill.yMax,
});

/** The centres in one block of `CENTRE_BLOCK` consecutive heights, their abscissas sorted. */
const CENTRE_BLOCK = 64;

/** The first index of `sorted` (rising) at which `isPast` holds (binary search). */
const firstPast = (
  sorted: readonly number[],
  isPast: (value: number) => boolean,
  from = 0,
  to = sorted.length,
): number => {
  let [low, high] = [from, to];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (isPast(sorted[mid]!)) high = mid;
    else low = mid + 1;
  }
  return low;
};

/** Whether a box holds the centre of an inked fragment: the centres sorted by height ONCE, each box looks up its own
 *  height range only (a page of many fills and many words does not test every pair). Within that range, whole blocks of
 *  `CENTRE_BLOCK` heights are asked by their sorted abscissas (counter-review of 17/12/2026: a tall narrow fill beside
 *  the words scanned every centre of its height, 20 000 such fills over 20 000 words 5.5 s,
 *  `./card-panels.test.ts`). The answer is the same: some centre within both ranges. */
const textIndexOf = (inked: readonly Fragment[]): ((box: PanelBox) => boolean) => {
  const centres = inked.map(centreOf).sort((first, second) => first.y - second.y);
  const heights = centres.map((centre) => centre.y);
  const blocks: number[][] = [];
  for (let start = 0; start < centres.length; start += CENTRE_BLOCK)
    blocks.push(
      centres
        .slice(start, start + CENTRE_BLOCK)
        .map((centre) => centre.x)
        .filter((x) => !Number.isNaN(x))
        .sort((first, second) => first - second),
    );
  const isAt = (at: number, box: PanelBox): boolean => centres[at]!.x >= box.left && centres[at]!.x <= box.right;
  return (box) => {
    const low = firstPast(heights, (y) => !(y < box.bottom));
    const end = firstPast(heights, (y) => y > box.top, low);
    let at = low;
    for (; at < end && at % CENTRE_BLOCK !== 0; at++) if (isAt(at, box)) return true;
    for (; at + CENTRE_BLOCK <= end; at += CENTRE_BLOCK) {
      const xs = blocks[at / CENTRE_BLOCK]!;
      const first = firstPast(xs, (x) => x >= box.left);
      if (first < xs.length && xs[first]! <= box.right) return true;
    }
    for (; at < end; at++) if (isAt(at, box)) return true;
    return false;
  };
};

const isInside = (inner: PanelBox, outer: PanelBox): boolean =>
  inner !== outer &&
  inner.left >= outer.left &&
  inner.right <= outer.right &&
  inner.bottom >= outer.bottom &&
  inner.top <= outer.top;

const spreadOf = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);

/** The fragments' lines, top down: fragments whose centres stand within half the smaller height of each other. */
const linesOf = (fragments: readonly Fragment[]): Fragment[][] => {
  const lines: Fragment[][] = [];
  for (const fragment of [...fragments].sort((first, second) => centreOf(second).y - centreOf(first).y)) {
    const last = lines.at(-1)?.[0];
    const isSameLine =
      last !== undefined &&
      Math.abs(centreOf(last).y - centreOf(fragment).y) <= Math.min(last.height, fragment.height) / 2;
    if (isSameLine) lines.at(-1)!.push(fragment);
    else lines.push([fragment]);
  }
  for (const line of lines) line.sort((first, second) => first.x - second.x);
  return lines;
};

/** Rows of `tolerancePt`-aligned tops, top down, each from the left, two panels or more. */
const rowsOf = (panels: readonly PanelBox[], tolerancePt: number): PanelBox[][] => {
  const rows: PanelBox[][] = [];
  for (const panel of [...panels].sort((first, second) => second.top - first.top)) {
    const row = rows.at(-1);
    if (row !== undefined && Math.abs(row[0]!.top - panel.top) <= tolerancePt) row.push(panel);
    else rows.push([panel]);
  }
  const kept = rows.filter((row) => row.length >= 2);
  for (const row of kept) row.sort((first, second) => first.left - second.left);
  return kept;
};

/** The next row continues the grid: as many panels, each column's edges within `tolerancePt`, wholly below. */
const continuesGrid = (above: readonly PanelBox[], below: readonly PanelBox[], tolerancePt: number): boolean =>
  above.length === below.length &&
  below[0]!.top < Math.min(...above.map((panel) => panel.bottom)) &&
  above.every(
    (panel, col) =>
      Math.abs(panel.left - below[col]!.left) <= tolerancePt &&
      Math.abs(panel.right - below[col]!.right) <= tolerancePt,
  );

/** The facts of one grid: at most `MAX_CARD_PANELS` panels, each looking at the page's inked fragments once. */
const factsOf = (
  panels: readonly (readonly PanelBox[])[],
  inked: readonly Fragment[],
  bodySize: number,
): CardGridFacts => {
  const all = panels.flat();
  const columns = panels[0]!.length;
  const spreads = [
    spreadOf(all.map((panel) => panel.right - panel.left)),
    ...Array.from({ length: columns }, (_, col) => spreadOf(panels.map((row) => row[col]!.left))),
    ...Array.from({ length: columns }, (_, col) => spreadOf(panels.map((row) => row[col]!.right))),
    ...panels.map((row) => spreadOf(row.map((panel) => panel.top))),
    ...panels.map((row) => spreadOf(row.map((panel) => panel.top - panel.bottom))),
  ];
  const columnGaps = panels.flatMap((row) => row.slice(1).map((panel, col) => panel.left - row[col]!.right));
  const rowGaps = panels
    .slice(1)
    .map((row, index) => Math.min(...panels[index]!.map((panel) => panel.bottom)) - Math.max(...row.map((p) => p.top)));
  const outer = {
    left: Math.min(...all.map((panel) => panel.left)),
    right: Math.max(...all.map((panel) => panel.right)),
    bottom: Math.min(...all.map((panel) => panel.bottom)),
    top: Math.max(...all.map((panel) => panel.top)),
  };
  const inOuter = inked.filter((fragment) => holds(outer, fragment));
  const firstLines = all.map((panel) => linesOf(inOuter.filter((fragment) => holds(panel, fragment)))[0] ?? []);
  return {
    rows: panels.length,
    columns,
    spreadPt: Math.max(...spreads),
    columnGapPt: Math.min(...columnGaps),
    rowGapPt: Math.min(...rowGaps),
    textOutsidePanels: inOuter.filter((fragment) => !all.some((panel) => holds(panel, fragment))).length,
    opensOnNumber: firstLines.every((line) =>
      /^\d/u.test(
        line
          .map((fragment) => fragment.text)
          .join("")
          .trim(),
      ),
    ),
    numberSizeRatio: Math.min(
      ...firstLines.map((line) => (line.length === 0 ? 0 : Math.max(...line.map((f) => f.height)) / bodySize)),
    ),
  };
};

/**
 * THE GRIDS OF PANELS OF A PAGE. A panel is a fill that holds the centre of an inked fragment and holds no smaller such
 * fill of its colour (a panel of panels is the inner ones'). The panels of one colour whose tops stand within
 * `tolerancePt` make a row; consecutive rows of as many panels, column edges within `tolerancePt`, make a grid of two
 * rows or more. Every candidate comes back with its facts: the family decides.
 */
export function cardGridsOf(
  filled: readonly PanelFill[],
  fragments: readonly Fragment[],
  bodySize: number | undefined,
  tolerancePt: number,
): CardGrid[] {
  if (bodySize === undefined || !(bodySize > 0)) return [];
  const inked = fragments.filter((fragment) => fragment.text.trim() !== "");
  const holdsText = textIndexOf(inked);
  const byColour = new Map<string, PanelBox[]>();
  let holding = 0;
  for (const fill of filled) {
    const panel = toPanel(fill);
    if (fill.color === undefined || !holdsText(panel)) continue;
    holding += 1;
    if (holding > MAX_PAGE_PANELS) return [];
    const list = byColour.get(fill.color);
    if (list === undefined) byColour.set(fill.color, [panel]);
    else list.push(panel);
  }
  const grids: CardGrid[] = [];
  for (const candidates of byColour.values()) {
    // Two rows of two at least: a colour with fewer panels makes no grid; one with more than `MAX_CARD_PANELS` is not a
    // grid of cards. Neither pays the nesting test, nor the facts, which compare pairs.
    if (candidates.length < 4 || candidates.length > MAX_CARD_PANELS) continue;
    const panels = candidates.filter((panel) => !candidates.some((other) => isInside(other, panel)));
    let chain: PanelBox[][] = [];
    const close = (): void => {
      if (chain.length >= 2) grids.push({ panels: chain, facts: factsOf(chain, inked, bodySize) });
      chain = [];
    };
    for (const row of rowsOf(panels, tolerancePt)) {
      if (chain.length > 0 && !continuesGrid(chain.at(-1)!, row, tolerancePt)) close();
      chain.push(row);
    }
    close();
  }
  return grids;
}

/** The table grid of a grid of panels: its column and row boundaries in the middle of the whites between the panels,
 *  its outer edges the panels' own. */
export function tableGridOf(panels: readonly (readonly PanelBox[])[]): TableGrid {
  const first = panels[0]!;
  const middle = (low: number, high: number): number => (low + high) / 2;
  const colBoundaries = [
    Math.min(...panels.map((row) => row[0]!.left)),
    ...first
      .slice(1)
      .map((_, col) =>
        middle(Math.max(...panels.map((row) => row[col]!.right)), Math.min(...panels.map((row) => row[col + 1]!.left))),
      ),
    Math.max(...panels.map((row) => row.at(-1)!.right)),
  ];
  const rowBoundaries = [
    Math.max(...first.map((panel) => panel.top)),
    ...panels
      .slice(1)
      .map((row, index) =>
        middle(Math.max(...row.map((panel) => panel.top)), Math.min(...panels[index]!.map((panel) => panel.bottom))),
      ),
    Math.min(...panels.at(-1)!.map((panel) => panel.bottom)),
  ];
  return { colBoundaries, rowBoundaries };
}
