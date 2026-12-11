/** The glyphs of vertical text (a column header turned by a quarter) gathered into the words they spell, read along their own direction.
 *  Decides: which rotated glyphs form one word (the run rule of `extractor/glyph-runs.ts`, on the rotated glyphs only) and the one fragment that stands for it.
 *  NOT here: the runs of the page flow (`extractor/glyph-runs.ts`), the cell lines (`./cell-text.ts`), where the table is found.
 *  Called by: `./pdf-table-render.ts`. */

import type { GlyphFragment } from "../../extractor/glyph-positions";
import { groupGlyphsIntoRuns } from "../../extractor/glyph-runs";
import type { PdfTextRun } from "../../extractor/pdf-source";
import { isWritingDirectionTurned } from "../../extractor/text-writing-direction";
import { TURNED_WORD_RUN_RULES } from "./rules";

/**
 * THE DEFECT. Column headers may be printed turned by a quarter, one glyph above the next. A table cell groups glyphs into lines by
 * their ordinate and reads each line left to right: every letter of « Verfügbarkeit » was a line of its own, listed from the top of
 * the page, which is the END of the word: « t i e k r a b g ü f r e V ».
 * Poppler reads the word in the direction of its rotation. The page flow already does (`extractor/glyph-runs.ts` closes a run on a change of
 * direction and writes the letters in paint order, which IS the reading order along the axis).
 *
 * THE RULE: the rotated glyphs of a table, in paint order, go through the same run rule as the page flow; each run of two glyphs or
 * more becomes ONE fragment, at its first glyph, carrying the run's text. A single rotated glyph stays as it is. A table whose rotated
 * glyphs carry a link is left untouched (the link is tied to the glyphs). Nothing is dropped but a blank drawn over a letter and a blank
 * that starts a run: no letter is lost.
 *
 * Limit written: the fragment is placed by its first glyph, so a rotated word that crosses a cell border is read in the cell it starts in.
 */

/** A glyph lies on a run when it is within this × the run's size across the run's axis (the run rule's own baseline tolerance, `extractor/glyph-runs.ts#BASELINE_SHIFT_EM`). */
const ACROSS_EM = 0.25;
/** … and within this many points of the run's extent along it (float noise of composed matrices). */
const ALONG_SLACK = 0.5;

/** Side of a cell of the glyph grid below, in points. */
const GRID_CELL = 32;
/** The grid cell of one coordinate. */
const gridCellOf = (coordinate: number): number => Math.floor(coordinate / GRID_CELL);

/** The key of a pair of coordinates: a grid cell, or a glyph origin. */
const coordinateKeyOf = (x: number, y: number): string => `${x}|${y}`;

/** Does `glyph` lie on `run` (same direction, inside its extent along the axis, on its baseline)? */
const liesOnRun = (glyph: GlyphFragment, run: PdfTextRun): boolean => {
  const runAxisLength = Math.hypot(run.matrix.a, run.matrix.b);
  const glyphAxisLength = Math.hypot(glyph.matrix.a, glyph.matrix.b);
  if (
    runAxisLength === 0 ||
    glyphAxisLength === 0 ||
    Math.abs(glyph.matrix.a / glyphAxisLength - run.matrix.a / runAxisLength) > 1e-3 ||
    Math.abs(glyph.matrix.b / glyphAxisLength - run.matrix.b / runAxisLength) > 1e-3
  )
    return false;
  const ax = run.matrix.a / runAxisLength;
  const ay = run.matrix.b / runAxisLength;
  const dx = glyph.x - run.x;
  const dy = glyph.y - run.y;
  const along = dx * ax + dy * ay;
  return (
    along >= -ALONG_SLACK &&
    along <= run.width + ALONG_SLACK &&
    Math.abs(-dx * ay + dy * ax) <= ACROSS_EM * run.fontSize
  );
};

/** The rotated glyphs bucketed by the grid cell of their origin: a run only tests the glyphs of the cells its own box touches, so the work
 *  grows with the glyphs near each run, not with runs × glyphs (the cost test of `pdf-rotated-words.test.ts`). */
const bucketByGridCell = (glyphs: readonly GlyphFragment[]): Map<string, GlyphFragment[]> => {
  const grid = new Map<string, GlyphFragment[]>();
  for (const glyph of glyphs) {
    const key = coordinateKeyOf(gridCellOf(glyph.x), gridCellOf(glyph.y));
    const cell = grid.get(key);
    if (cell === undefined) grid.set(key, [glyph]);
    else cell.push(glyph);
  }
  return grid;
};

/** The glyphs in the cells that touch the box `liesOnRun` accepts around `run` (its extent along its axis, widened by the across tolerance). */
const findGlyphsNearRun = (grid: ReadonlyMap<string, GlyphFragment[]>, run: PdfTextRun): GlyphFragment[] => {
  const axisLength = Math.hypot(run.matrix.a, run.matrix.b);
  if (axisLength === 0) return [];
  const endX = run.x + (run.matrix.a / axisLength) * run.width;
  const endY = run.y + (run.matrix.b / axisLength) * run.width;
  const pad = ACROSS_EM * run.fontSize + ALONG_SLACK;
  const near: GlyphFragment[] = [];
  for (
    let column = gridCellOf(Math.min(run.x, endX) - pad);
    column <= gridCellOf(Math.max(run.x, endX) + pad);
    column++
  ) {
    for (let row = gridCellOf(Math.min(run.y, endY) - pad); row <= gridCellOf(Math.max(run.y, endY) + pad); row++)
      near.push(...(grid.get(coordinateKeyOf(column, row)) ?? []));
  }
  return near;
};

/** The first glyph that is not blank at each origin, by its key: where a run of rotated glyphs starts. */
function indexByOrigin(rotated: readonly GlyphFragment[]): Map<string, GlyphFragment> {
  const byStart = new Map<string, GlyphFragment>();
  for (const glyph of rotated) {
    const key = coordinateKeyOf(glyph.x, glyph.y);
    if (glyph.text.trim() !== "" && !byStart.has(key)) byStart.set(key, glyph);
  }
  return byStart;
}

/** `glyphs` with every run of rotated glyphs replaced by one fragment of the word it spells; the same array when nothing is rotated. */
export function gatherRotatedWords(glyphs: readonly GlyphFragment[]): readonly GlyphFragment[] {
  const rotated = glyphs.filter((glyph) => isWritingDirectionTurned(glyph.matrix));
  if (rotated.length < 2 || rotated.some((glyph) => glyph.href !== undefined)) return glyphs;
  const byStart = indexByOrigin(rotated);
  const grid = bucketByGridCell(rotated);
  const words = new Map<GlyphFragment, GlyphFragment>();
  const swallowed = new Set<GlyphFragment>();
  for (const run of groupGlyphsIntoRuns(rotated, { rules: TURNED_WORD_RUN_RULES })) {
    const first = byStart.get(coordinateKeyOf(run.x, run.y));
    if (first === undefined || run.text.length <= first.text.length) continue;
    words.set(first, { ...first, text: run.text });
    for (const glyph of findGlyphsNearRun(grid, run))
      if (glyph !== first && liesOnRun(glyph, run)) swallowed.add(glyph);
  }
  if (words.size === 0) return glyphs;
  return glyphs.filter((glyph) => !swallowed.has(glyph)).map((glyph) => words.get(glyph) ?? glyph);
}
