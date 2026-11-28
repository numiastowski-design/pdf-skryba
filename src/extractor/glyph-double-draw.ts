/** The glyphs of a page without the ones drawn twice a hair apart (fake bold, double strike).
 *  Decides: which glyph is a second drawing of an earlier one (same character, same size, shifted by a fraction of an em).
 *  NOT here: the exact same-point merge (`glyph-positions.ts#collapseOverpaint`, which counts the paintings), the runs built after
 *  (`glyph-runs.ts`), the cells (`layout/cell-text.ts`). */

import type { GlyphFragment } from "./glyph-positions";

/**
 * THE DEFECT. A word processor may draw a label twice, a fraction of a point apart, to thicken it (a double strike). Read
 * glyph by glyph, both copies were published (« Street » three times for two boxes); Poppler shows the label once.
 *
 * THE RULE, Poppler's duplicate suppression (`TextOutputDev.cc`, `dupMaxPriDelta = 0.1` and `dupMaxSecDelta = 0.2` « as a
 * fraction of the font size », used to « discard duplicated text (fake boldface, drop shadows) »; Poppler compares whole
 * words, we compare glyphs): a glyph IDENTICAL to a glyph already placed (same character, same size) and shifted by less
 * than 0.1 em along the line and 0.6 em across it is a second drawing of that glyph and is kept once. A different
 * character is never removed. Only text that lies along an axis (not turned) is read: the direction of a turned glyph is
 * the run's business. The exact same-point merge keeps its own role and counts the paintings (`paintCount`); this one
 * counts nothing, so the colspan cross-check of `pdf-table-render.ts` (a label painted once per covered column) is not
 * disturbed by a thickened label.
 *
 * Starting value to calibrate (across: 0.6 em), between the two populations: double strikes sit from 0.05 to 0.5 em apart,
 * and the tightest legible leading is 0.8 em (« Exactly 8 pt » at 10 pt). It goes BEYOND Poppler's word-level 0.2 em,
 * which keeps both copies of a double strike drawn 0.3 to 0.5 em apart. Harmless contrived case: a vertical ellipsis of
 * three « . » 0.33 em apart at the same x is published as two « . » (a glyph is compared with the glyphs KEPT: the second
 * is dropped, the third is 0.66 em from the first and stays).
 */
const ALONG_EM = 0.1;
const ACROSS_EM = 0.6;
/** A glyph is « along an axis » when its matrix has no tilt beyond float noise. */
const AXIS_ALIGNED_EPSILON = 1e-6;
/** Two sizes closer than this (relative) are the same size. */
const SAME_SIZE = 1e-3;

/** Does the glyph's matrix lie along the page's axes? */
const isUpright = (glyph: GlyphFragment): boolean =>
  Math.abs(glyph.matrix.b) <= AXIS_ALIGNED_EPSILON && Math.abs(glyph.matrix.c) <= AXIS_ALIGNED_EPSILON;
/** The largest glyph the rule compares: 14 400 pt, the largest page side of the implementation limits of ISO 32000-1
 *  Annex C (200 in). A larger « glyph » is a hostile or broken matrix, kept as is and never compared: past 2^53 a size bucket no
 *  longer grows by one, and the lookup never ended. */
const DOUBLE_DRAW_MAX_GLYPH_PT = 14_400;
/** The most glyphs one cell keeps for comparison: beyond, a glyph is kept on the page but not filed. A real page puts a
 *  handful of copies of one character, at one size, in a cell of 0.1 × 0.6 em; a crafted page that puts thousands of tiny
 *  distinct sizes in one cell made the filing quadratic. Bounds the work per glyph. */
const DOUBLE_DRAW_MAX_PER_CELL = 32;

/** Is the glyph one the rule compares: ink, of a real size, upright? */
const isComparable = (glyph: GlyphFragment): boolean =>
  glyph.text.trim() !== "" &&
  glyph.width > 0 &&
  glyph.height > 0 &&
  glyph.height <= DOUBLE_DRAW_MAX_GLYPH_PT &&
  isUpright(glyph);

/** Glyphs are filed by character and SIZE BUCKET (half a point), in a grid whose cells are the rule's window of the
 *  bucket's size: 0.1 em along, 0.6 em across. A lookup visits the cells around the glyph in its own bucket and its two
 *  neighbours (18 to 83 cells: ±⌈size / bucket size⌉ cells per axis, up to 83 near 1 pt where the smaller neighbour is the
 *  0.5 pt bucket), so two sizes the rule calls the same (`isSecondDrawingOf`) are compared even when they straddle a bucket
 *  edge. Limit, written: past about 500 pt the 1e-3 size rule spans more than the ±1 bucket visited, and a pair it accepts
 *  may never be compared. Square cells of 0.1 em would visit 117 cells per glyph with a 0.6 em window. The cells visited
 *  depend on the font size, not on the page. */
const sizeBucket = (size: number): number => Math.max(1, Math.round(size * 2));
/** The bucket's size in points (half a point per step). */
const bucketSize = (bucket: number): number => bucket / 2;
const gridCellKey = (text: string, bucket: number, column: number, row: number): string =>
  `${text}|${bucket}|${column}|${row}`;
/** The grid cell of a glyph's origin, in the cells of `bucket`. */
const gridCellOf = (glyph: GlyphFragment, bucket: number): { column: number; row: number } => ({
  column: Math.floor(glyph.x / (ALONG_EM * bucketSize(bucket))),
  row: Math.floor(glyph.y / (ACROSS_EM * bucketSize(bucket))),
});

/** Is `glyph` a second drawing of `filedGlyph`: the same size, inside the rule's window? */
const isSecondDrawingOf = (glyph: GlyphFragment, filedGlyph: GlyphFragment): boolean =>
  Math.abs(filedGlyph.height - glyph.height) <= SAME_SIZE * glyph.height &&
  Math.abs(filedGlyph.x - glyph.x) < ALONG_EM * glyph.height &&
  Math.abs(filedGlyph.y - glyph.y) < ACROSS_EM * glyph.height;

/** Is there, among the glyphs filed in the cells covering the window of `glyph` in its bucket and the neighbouring ones, a
 *  glyph `glyph` is a second drawing of? */
function hasFirstDrawingIn(filed: ReadonlyMap<string, readonly GlyphFragment[]>, glyph: GlyphFragment): boolean {
  const own = sizeBucket(glyph.height);
  for (let bucket = Math.max(1, own - 1); bucket <= own + 1; bucket++) {
    if (hasFirstDrawingInBucket(filed, glyph, bucket)) return true;
  }
  return false;
}

/** The same question in the cells of one size bucket. */
function hasFirstDrawingInBucket(
  filed: ReadonlyMap<string, readonly GlyphFragment[]>,
  glyph: GlyphFragment,
  bucket: number,
): boolean {
  // A neighbour bucket is at most half a point off: its cells can be smaller than the glyph's window, so the span is
  // counted in its own cells.
  const cellSpan = Math.ceil(glyph.height / bucketSize(bucket));
  const { column, row } = gridCellOf(glyph, bucket);
  for (let dx = -cellSpan; dx <= cellSpan; dx++) {
    for (let dy = -cellSpan; dy <= cellSpan; dy++) {
      const cellGlyphs = filed.get(gridCellKey(glyph.text, bucket, column + dx, row + dy));
      if (cellGlyphs?.some((filedGlyph) => isSecondDrawingOf(glyph, filedGlyph)) === true) return true;
    }
  }
  return false;
}

/** Files a glyph in its own cell, unless the cell already holds `DOUBLE_DRAW_MAX_PER_CELL` glyphs. */
function fileGlyph(filed: Map<string, GlyphFragment[]>, glyph: GlyphFragment): void {
  const bucket = sizeBucket(glyph.height);
  const { column, row } = gridCellOf(glyph, bucket);
  const key = gridCellKey(glyph.text, bucket, column, row);
  const cellGlyphs = filed.get(key);
  if (cellGlyphs === undefined) filed.set(key, [glyph]);
  else if (cellGlyphs.length < DOUBLE_DRAW_MAX_PER_CELL) cellGlyphs.push(glyph);
}

/** `glyphs` without the second drawing of a glyph; the first one stays, so the reading order is the document's. The same array when nothing is doubled. */
export function dropDoubleDraws(glyphs: GlyphFragment[]): GlyphFragment[] {
  const filed = new Map<string, GlyphFragment[]>();
  const kept: GlyphFragment[] = [];
  for (const glyph of glyphs) {
    if (isComparable(glyph)) {
      if (hasFirstDrawingIn(filed, glyph)) continue;
      fileGlyph(filed, glyph);
    }

    kept.push(glyph);
  }
  return kept.length === glyphs.length ? glyphs : kept;
}
