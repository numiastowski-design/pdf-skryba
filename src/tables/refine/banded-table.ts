/**
 * BANDED TABLES: Word table styles that shade every other row and draw no vertical rule (16 p5, osfi p10). Each grey
 * row is painted as one fill per cell, laid edge to edge; the white rows between paint nothing. The vector grid saw each
 * grey row alone (or nothing, when its fills are flat enough to be read as thick lines), and the white rows came out as
 * prose.
 *
 * Two readings must agree:
 * - THE FILLS: a BAND is a run of at least two fills of the same height laid edge to edge (a shared edge within
 *   `SAME_LINE_PT`); its shared edges are column boundaries. A band inside a taller one (padding strips, rules painted on
 *   top) is no band of its own. A STACK is two bands or more, one under the other, with the same boundaries.
 * - THE TEXT: every word inside the stack sits in ONE column, crossing no boundary, and every row, grey or white, holds
 *   some — a paragraph between two shaded boxes crosses a boundary, an empty gap is no row.
 *
 * The rows are the bands and the gaps between them. Anything else abstains. A header row above, or a white row under
 * the last band, is not read here (`./header-above-grid.ts`).
 *
 * Written limit (16/12/2026): the end of a banded table carried over to the next page with ONE grey row there is no
 * stack: 16 p7, three rows « Cotisations syndicales – Du … », the middle one shaded. The grey row is a one-row table, the
 * white ones are read as lines, each label's second line after its figures (« Cotisations syndicales 50 29 58 % 21 42 %
 * 0 % – Du 18 au 22 nov. »); every word kept. Tables are not joined across pages, so the stack of the page before does
 * not count.
 *
 * Not here: the vector grid (`tables/detect/vector-grid.ts`), the merges (`tables/detect/merged-cells.ts`, which reads a white row as unpainted).
 * Pure: fills and fragments in, grids out.
 * Called by: `./grid-refinements.ts`.
 */
import { computeMaximum } from "../../util";
import type { Fragment, TableGrid } from "doc-ir/internal";
import type { PaintedBox } from "../detect/hidden-repaints";
import { itemsBetween } from "../../util";
import { SAME_LINE_PT, SAME_POSITION_PT } from "../rules";

/** A white row is at most this many times as tall as the tallest grey row of its stack. Starting value to calibrate,
 *  between real white rows (1.0 times on 16 p5, 1.16 on osfi p10: one row each, like the grey ones) and a gap holding a
 *  dozen rows between two shaded lines (2.7 times on 05 p7, whose table the alignment reading had found). */
const WHITE_ROW_MAX_RATIO = 1.5;

/** Bound against a hostile page: past this many fills, the page abstains (30 000 specks of a vector plan would compare
 *  every pair of bands). Starting value: a page of real banded tables paints a few hundred fills. */
export const MAX_BAND_FILLS = 5000;

interface Band {
  top: number;
  bottom: number;
  boundaries: number[];
}

const near = (a: number, b: number, tolerance: number): boolean => Math.abs(a - b) <= tolerance;

/** The boundaries with those closer than `SAME_POSITION_PT` to the previous one dropped: a rule painted as a piece of
 *  the chain (0.5 pt) is no column (12-orn p101). */
function withoutSlivers(boundaries: readonly number[]): number[] {
  const kept = [boundaries[0]!];
  boundaries.slice(1).forEach((boundary, index) => {
    if (boundary - kept[kept.length - 1]! > SAME_POSITION_PT) kept.push(boundary);
    // The outer right edge is the table's: it replaces the inner one it follows closely.
    else if (index === boundaries.length - 2 && kept.length > 1) kept[kept.length - 1] = boundary;
  });
  return kept;
}

/** The runs of fills of one height laid edge to edge, each of two fills or more. */
function bandsOf(fills: readonly PaintedBox[]): Band[] {
  const sorted = [...fills].sort((a, b) => b.yMax - a.yMax || b.yMin - a.yMin || a.xMin - b.xMin);
  const bands: Band[] = [];
  const used = new Set<PaintedBox>();
  for (const first of sorted) {
    if (used.has(first)) continue;
    // The fills whose top is near this one's are contiguous in `sorted` (tops falling): a window, in the same order.
    const sameHeight = itemsBetween(
      sorted,
      -(first.yMax + SAME_LINE_PT),
      -(first.yMax - SAME_LINE_PT),
      (fill) => -fill.yMax,
    ).filter((fill) => near(fill.yMin, first.yMin, SAME_LINE_PT));
    // Chain from the leftmost: each next fill starts where the previous one ends.
    const chain = [sameHeight[0]!];
    for (const fill of sameHeight.slice(1)) {
      if (near(fill.xMin, chain[chain.length - 1]!.xMax, SAME_LINE_PT)) chain.push(fill);
      else if (chain.length < 2) chain.splice(0, chain.length, fill);
      else break;
    }
    for (const fill of sameHeight) used.add(fill);
    if (chain.length < 2) continue;
    bands.push({
      top: first.yMax,
      bottom: first.yMin,
      boundaries: withoutSlivers([chain[0]!.xMin, ...chain.map((fill) => fill.xMax)]),
    });
  }
  // A band inside a taller one, over the same abscissas, is painted on it (padding strips, rules).
  return bands.filter(
    (band) =>
      !bands.some(
        (other) =>
          other !== band &&
          other.top - other.bottom > band.top - band.bottom &&
          other.top >= band.top - SAME_LINE_PT &&
          other.bottom <= band.bottom + SAME_LINE_PT &&
          other.boundaries[0]! < band.boundaries[band.boundaries.length - 1]! &&
          other.boundaries[other.boundaries.length - 1]! > band.boundaries[0]!,
      ),
  );
}

const sameBoundaries = (a: Band, b: Band): boolean =>
  a.boundaries.length === b.boundaries.length &&
  a.boundaries.every((boundary, index) => near(boundary, b.boundaries[index]!, SAME_POSITION_PT));

/** The column whose band holds the whole fragment, or `undefined` if it crosses a boundary. */
function columnHolding(fragment: Fragment, columns: readonly number[]): number | undefined {
  const left = fragment.x + SAME_LINE_PT;
  const right = fragment.x + fragment.width - SAME_LINE_PT;
  for (let column = 0; column + 1 < columns.length; column++) {
    if (left >= columns[column]! - SAME_LINE_PT && right <= columns[column + 1]! + SAME_LINE_PT) return column;
  }
  return undefined;
}

/** Does the text agree with the stack: each word in one column, each row holding some? */
function textAgrees(rows: readonly number[], columns: readonly number[], fragments: readonly Fragment[]): boolean {
  const left = columns[0]!;
  const right = columns[columns.length - 1]!;
  const inside = fragments.filter((fragment) => {
    if (fragment.text.trim().length === 0) return false;
    const centre = fragment.y + fragment.height / 2;
    return (
      centre < rows[0]! && centre > rows[rows.length - 1]! && fragment.x + fragment.width > left && fragment.x < right
    );
  });
  if (inside.some((fragment) => columnHolding(fragment, columns) === undefined)) return false;
  return rows.slice(1).every((bottom, row) =>
    inside.some((fragment) => {
      const centre = fragment.y + fragment.height / 2;
      return centre < rows[row]! && centre > bottom;
    }),
  );
}

/** A banded table: its grid, and its GREY ROWS (top, bottom), its bands. */
export interface BandedTable {
  grid: TableGrid;
  greyRows: [number, number][];
}

/** The banded tables of a page: each stack of bands, with one white row at least, whose text agrees. A stack with no
 *  white row is a table shaded all over, which the vector grid already reads. */
export function findBandedTables(fills: readonly PaintedBox[], fragments: readonly Fragment[]): BandedTable[] {
  if (fills.length > MAX_BAND_FILLS) return [];
  const bands = bandsOf(fills).sort((a, b) => b.top - a.top);
  const tables: BandedTable[] = [];
  let at = 0;
  while (at < bands.length) {
    const stack = [bands[at]!];
    while (at + 1 < bands.length) {
      const next = bands[at + 1]!;
      if (!sameBoundaries(stack[0]!, next) || next.top > stack[stack.length - 1]!.bottom + SAME_LINE_PT) break;
      stack.push(next);
      at += 1;
    }
    at += 1;
    const whiteRows: [number, number][] = [];
    for (let index = 1; index < stack.length; index++) {
      const above = stack[index - 1]!.bottom;
      const below = stack[index]!.top;
      if (above - below > SAME_LINE_PT) whiteRows.push([above, below]);
    }
    const tallest = computeMaximum(stack, (band) => band.top - band.bottom);
    if (whiteRows.length === 0 || whiteRows.some(([above, below]) => above - below > tallest * WHITE_ROW_MAX_RATIO))
      continue;
    const rows: number[] = [];
    for (const band of stack)
      for (const edge of [band.top, band.bottom])
        if (rows.length === 0 || !near(rows[rows.length - 1]!, edge, SAME_LINE_PT)) rows.push(edge);
    const columns = [...stack[0]!.boundaries];
    if (textAgrees(rows, columns, fragments))
      tables.push({
        grid: { rowBoundaries: rows, colBoundaries: columns },
        greyRows: stack.map((band) => [band.top, band.bottom]),
      });
  }
  return tables;
}
