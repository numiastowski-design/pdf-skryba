/** The vertical extent of a detected grid, and the question « is this height inside a grid? ».
 *  One rule for every caller: the centre of the item (`y + height / 2`), the choice
 *  `tables/detect/fragment-cells.ts#assignFragmentsToCells` makes; the caller passes the centre, never the baseline.
 *  Not here: which grids exist (`tables/detect/vector-grid.ts`, `tables/detect/aligned-grid.ts`). */

/** The vertical extent of a detected grid (PDF y axis, `top` above `bottom`). */
export interface GridBand {
  top: number;
  bottom: number;
}

/** The band from a grid's first to its last row boundary (rows run from the top down). */
export const computeGridBand = (grid: { readonly rowBoundaries: readonly number[] }): GridBand => ({
  top: grid.rowBoundaries[0]!,
  bottom: grid.rowBoundaries[grid.rowBoundaries.length - 1]!,
});

/** Is the height `y` (an item's centre) inside any of the bands? Both edges count. */
export const isInBand = (y: number, bands: readonly GridBand[]): boolean =>
  bands.some((band) => y <= band.top && y >= band.bottom);

/** The height of a line's (or item's) vertical middle: its baseline plus half its font size. */
export const computeLineMiddle = (line: { readonly y: number; readonly fontSize: number }): number =>
  line.y + line.fontSize / 2;

/** Is the middle of this line inside any of the bands? */
export const isLineInBand = (
  line: { readonly y: number; readonly fontSize: number },
  bands: readonly GridBand[],
): boolean => isInBand(computeLineMiddle(line), bands);
