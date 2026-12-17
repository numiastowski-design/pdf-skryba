/** FAMILY « LEVEL BAR IN A CELL »: a bar drawn in a table cell as coloured rectangles side by side, no word in the cell
 *  (30-Bulletin p1, the « Niveau atteint » column: green, yellow and red segments). The table publishes a cell's words,
 *  never its drawing: the column came out empty (owner, 17/12/2026: each bar a picture in its cell). Two readings agree:
 *  the segments make one bar (side by side, touching, on one band) and they are a drawing, not a shading (two colours or
 *  more, the bar shorter than its cell).
 *  What it must not take: a shaded cell (one fill, the cell's width), a cell holding a word, a row of shaded cells (each
 *  in its own cell).
 *  Decides: the facts of one cell and the condition of this family. Called by: `../cell-bars.ts`. Pure. */
import type { CellBarFamily } from "./index";

/** A segment as the facts read it. */
export interface BarSegment {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly color?: string | undefined;
}

/** What is measured on the fills of one cell. */
export interface CellBarFacts {
  readonly segments: number;
  readonly colours: number;
  /** Every segment touches the next one, left to right, within `TOUCH_PT`. */
  readonly touching: boolean;
  /** The spread of their feet and of their tops, pt. */
  readonly bandSpread: number;
  /** The bar's width over the cell's. */
  readonly widthShare: number;
  /** Runs whose centre lies in the cell. */
  readonly words: number;
}

/** Two segments this close side by side touch. */
const TOUCH_PT = 0.5;

/** The facts of `segments`, the fills inside one cell of `cellWidth`, holding `words` runs. */
export function cellBarFactsOf(segments: readonly BarSegment[], cellWidth: number, words: number): CellBarFacts {
  const sorted = [...segments].sort((a, b) => a.xMin - b.xMin);
  let touching = sorted.length > 0;
  for (let index = 1; index < sorted.length; index += 1)
    if (Math.abs(sorted[index]!.xMin - sorted[index - 1]!.xMax) > TOUCH_PT) touching = false;
  const spread = (values: readonly number[]): number =>
    values.length === 0 ? Infinity : Math.max(...values) - Math.min(...values);
  const width = sorted.length === 0 ? 0 : sorted[sorted.length - 1]!.xMax - sorted[0]!.xMin;
  return {
    segments: sorted.length,
    colours: new Set(sorted.map((segment) => segment.color)).size,
    touching,
    bandSpread: Math.max(spread(sorted.map((s) => s.yMin)), spread(sorted.map((s) => s.yMax))),
    widthShare: cellWidth > 0 ? width / cellWidth : Infinity,
    words,
  };
}

/** Starting values to calibrate, measured on 17/12/2026 on 30-Bulletin p1 (3 bars): 2 to 3 segments, 3 colours each,
 *  feet and tops 0.00 pt apart, the bar 0.49 of its cell. A shaded cell: one fill of one colour, the cell's width (1.0). */
const MIN_SEGMENTS = 2;
const MIN_COLOURS = 2;
const MAX_BAND_SPREAD_PT = 0.5;
const MAX_WIDTH_SHARE = 0.9;

export const LEVEL_BAR_IN_A_CELL: CellBarFamily = {
  name: "level bar in a cell",
  applies: (facts) =>
    facts.segments >= MIN_SEGMENTS &&
    facts.colours >= MIN_COLOURS &&
    facts.touching &&
    facts.bandSpread <= MAX_BAND_SPREAD_PT &&
    facts.widthShare <= MAX_WIDTH_SHARE &&
    facts.words === 0,
  specimens: [
    {
      file: "pdf/30-Bulletin-Fusion-Et-Couleur.pdf",
      page: 1,
      alt: "",
      gone: "",
      date: "2026-12-17",
      why: "the level bars of the « Niveau atteint » column were lost: the column came out empty",
    },
  ],
};
