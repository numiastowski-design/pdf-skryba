/** TURNED TEXT IN THE MARGIN BESIDE A GRID IS NOT THE GRID'S. A contract's reference may run up the margin, turned a
 *  quarter, beside a ruled table and across its rows (`47-GrandSoissons` pp. 29-40, 17/12/2026: « Offre Contractuelle
 *  n° 138624 Emprunteur n° 000202293 », 17 pt left of the table). The render takes every glyph whose centre lies in the
 *  table's band (`./pdf-table-render.ts#renderTableRegion`): those glyphs fell in no cell, and the whole table was
 *  refused. Left out here, they stay in the page's prose, where the turned line is read whole.
 *  The condition, measured, no threshold: the glyph is turned (`isWritingDirectionTurned`) and its box lies wholly
 *  left of the grid's first column boundary or right of its last. Upright text beside a grid is not decided here: it
 *  still refuses the table.
 *  THE GUARD AGAINST A LOSS: the prose drops every run whose centre lies in a table's band
 *  (`images/pdf-region-order.ts#interleaveRegions`), and a turned run is placed by its origin. When a turned run of the
 *  page has its centre in this band, nothing is left out: the table is refused as before, and no word is lost.
 *  Called by: `extractor/pdf-page-tables.ts`. */
import type { TableGrid } from "doc-ir/internal";
import type { GlyphFragment } from "../../extractor/glyph-positions";
import { isWritingDirectionTurned } from "../../extractor/text-writing-direction";

/** `glyphs` without the turned glyphs wholly beside `grid`; the same array when there is none, or when a turned run of
 *  `runs` has its centre inside `band` (its words would be swallowed with the band). */
export function withoutTurnedTextBeside(
  glyphs: readonly GlyphFragment[],
  grid: TableGrid,
  band: { readonly top: number; readonly bottom: number },
  runs: readonly { readonly y: number; readonly height: number; readonly isRotated: boolean }[],
): readonly GlyphFragment[] {
  const left = grid.colBoundaries[0]!;
  const right = grid.colBoundaries[grid.colBoundaries.length - 1]!;
  const isBeside = (glyph: GlyphFragment): boolean =>
    isWritingDirectionTurned(glyph.matrix) && (glyph.x + glyph.width <= left || glyph.x >= right);
  if (!glyphs.some(isBeside)) return glyphs;
  const swallowed = runs.some((run) => {
    const centre = run.y + run.height / 2;
    return run.isRotated && centre <= band.top && centre >= band.bottom;
  });
  return swallowed ? glyphs : glyphs.filter((glyph) => !isBeside(glyph));
}
