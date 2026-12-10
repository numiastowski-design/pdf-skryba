/** The text the coordinate table reads: a placed text, as the page reader hands it over.
 *  Decides nothing. It has the same shape as the columns' text (`columns/page-columns.ts#ColumnText`), written here so
 *  the table reading does not depend on the columns code.
 *  Called by: `./coordinate-table.ts`. */

/** A placed text: its box, its baseline and its size, in page space. */
export interface PlacedText {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  baseline: number;
  fontSize: number;
}
