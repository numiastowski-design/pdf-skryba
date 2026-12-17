/** The shapes of a page's zones: a reading segment, a declared column zone, its cut steps, and the form of a zone's rows.
 *  Shapes only, shared by the columns that declare the zones, the reading that reads them, and the rows and images that
 *  place themselves in them, so that none of these families depends on another for a type.
 *  NOT here: how zones are found (`columns/`), read (`reading/`) or formed (`rows/`). */

/** A reading segment, and whether it is a column of the page or full-width text above or below the columns. The
 *  distinction does not change the order: it lets the caller emit a `columns` block rather than a run of paragraphs. */
export interface ReadSegment<T> {
  lines: T[][];
  isColumn: boolean;
  /** Full-width lines of a band that open the columns right after them (the article's title and kicker over its
   *  columns, `readingTree`): published as the first row of their table, across all its cells. */
  capsColumns?: true;
  /** A block set beside the columns that follow or precede it (a sidebar left of an article, `readingTree`): published
   *  as a cell of their table on that side, down all its rows. */
  besideColumns?: "left" | "right";
}

/** How the rows of a table without rules are published (`rows/pdf-row-forms.ts`): paragraphs in order, or layouts. */
export type RowForm = "paragraphs" | "layouts";

/** A column zone the page columns declared (`columns/page-columns.ts`): its height, and the column lines across it. */
export interface DeclaredZone {
  top: number;
  bottom: number;
  cuts: readonly number[];
  /** Per cut, its pieces top to bottom when it steps (`columns/pdf-zone-tree.ts`); absent: every cut is straight. */
  steps?: readonly (readonly CutStep[] | undefined)[];
  /** Per band, the zones inside it (`columns/pdf-zone-tree.ts`); absent: no band holds zones. */
  inner?: readonly (readonly DeclaredZone[] | undefined)[];
  /** The zone is one row of a zone of rows (`rows/pdf-row-zones.ts`): the group its rows share. */
  rows?: number;
  /** How the rows of a table without rules are published (`rows/pdf-row-forms.ts`); absent: as a table. */
  form?: RowForm;
  /** The zone's one cut is a line a column family drew beside a framed box (`columns/families/index.ts`), the box on
   *  this side: published as columns, the box alone framed (`page-plan/pdf-side-box.ts`). Absent: any other zone. */
  framedBox?: "left" | "right";
  /** The zone is blocks side by side (`rows/families/side-by-side-blocks.ts`): one row of cells, read as on a page
   *  without a table even on a page with tables (`extractor/pdf-picture-zones.ts`). Absent: any other zone. */
  blocks?: true;
}

/** A row of a zone of rows: its group, the columns of the zone, and the column each of its bands stands in. */
export interface RowPlace {
  group: number;
  width: number;
  columns: readonly number[];
  /** The form of the zone's rows (`DeclaredZone.form`); absent: a table. */
  form?: RowForm;
}

/** One piece of a cut that steps. */
export interface CutStep {
  x: number;
  top: number;
  bottom: number;
}
