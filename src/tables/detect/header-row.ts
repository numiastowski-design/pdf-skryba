/** How the page marks a grid's FIRST rows against the rows below them: their fill, the weight and the colour of their text. Facts for the
 *  renderer's header decision (`../render/pdf-table-render.ts`), measured where the page's fills and runs still are.
 *  Decides: nothing, it measures. NOT here: what the facts mean (`../render/header-row-decision.ts`).
 *  Called by: `./pdf-table-detector.ts`. */
import type { Fragment, TableGrid } from "doc-ir/internal";
import type { PaintedBox } from "./hidden-repaints";

/** A row's fill: the colour covering at least `ROW_FILL_MIN_SHARE` of it, white and no fill alike read as `none`. */
export type RowFill = string;
export const NO_FILL: RowFill = "none";
/** Starting value to calibrate (16/12/2026): a row is « filled » when one colour (white aside) covers at least half of
 *  it. Measured on every grid row of the 193 fixture PDFs: 643 rows covered at 90 % or more (shaded rows), 4 746 under
 *  10 %; between them a trough, 24, 27, 12 and 12 rows per tenth from 40 to 80 %. */
const ROW_FILL_MIN_SHARE = 0.5;

/** The three states of knowledge of a run's weight (`extractor/font-weight.ts#FontWeight`, outside this module). */
type FontWeight = "bold" | "normal" | "unknown";

/** The weight of a row's words: how many runs read each of the three states. */
export type RowWeight = Readonly<Record<FontWeight, number>>;

export interface HeaderFacts {
  /** One per grid row, top first. */
  readonly fills: readonly RowFill[];
  readonly weights: readonly RowWeight[];
  /** The colours of the row's words, `#rrggbb`; `BLACK_OR_MIXED` for a run in black, in an unknown or a mixed colour. */
  readonly colours: readonly (readonly string[])[];
}

export const BLACK_OR_MIXED = "black";

/** A text run as the detector holds it: its box, its weight and its colour (`PdfTextRun.color`). */
type WeightedRun = Fragment & { readonly weight: FontWeight; readonly color?: string | undefined };

const overlap = (low: number, high: number, otherLow: number, otherHigh: number): number =>
  Math.max(0, Math.min(high, otherHigh) - Math.max(low, otherLow));

function fillOf(filled: readonly PaintedBox[], left: number, right: number, bottom: number, top: number): RowFill {
  const area = (right - left) * (top - bottom);
  if (area <= 0) return NO_FILL;
  const byColour = new Map<string, number>();
  for (const box of filled) {
    const covered = overlap(box.xMin, box.xMax, left, right) * overlap(box.yMin, box.yMax, bottom, top);
    if (covered > 0) byColour.set(box.color, (byColour.get(box.color) ?? 0) + covered);
  }
  // Of two colours reaching the share, the one first painted later: the eye sees the later paint.
  let seen: RowFill = NO_FILL;
  for (const [colour, covered] of byColour) if (covered >= ROW_FILL_MIN_SHARE * area) seen = colour;
  return seen.toLowerCase() === "#ffffff" ? NO_FILL : seen;
}

/** The row facts of `grid` (`rowBoundaries` top first), from the page's solid fills and text runs. */
export function headerFactsOf(
  grid: TableGrid,
  filled: readonly PaintedBox[],
  runs: readonly WeightedRun[],
): HeaderFacts {
  const { rowBoundaries: rows, colBoundaries: cols } = grid;
  const left = cols[0]!;
  const right = cols[cols.length - 1]!;
  const fills: RowFill[] = [];
  const weights: Record<FontWeight, number>[] = [];
  const colours: Set<string>[] = [];
  for (let row = 0; row + 1 < rows.length; row++) {
    const top = Math.max(rows[row]!, rows[row + 1]!);
    const bottom = Math.min(rows[row]!, rows[row + 1]!);
    fills.push(fillOf(filled, left, right, bottom, top));
    weights.push({ bold: 0, normal: 0, unknown: 0 });
    colours.push(new Set());
  }
  for (const run of runs) {
    if (run.text.trim().length === 0) continue;
    const x = run.x + run.width / 2;
    const y = run.y + run.height / 2;
    if (x < left || x > right) continue;
    const row = fills.findIndex(
      (_, index) => y <= Math.max(rows[index]!, rows[index + 1]!) && y >= Math.min(rows[index]!, rows[index + 1]!),
    );
    if (row < 0) continue;
    weights[row]![run.weight]++;
    colours[row]!.add(run.color ?? BLACK_OR_MIXED);
  }
  return { fills, weights, colours: colours.map((set) => [...set]) };
}
