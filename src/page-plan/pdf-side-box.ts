/** A ROW OF TWO BANDS WHOSE ZONE A COLUMN FAMILY DREW BESIDE A FRAMED BOX (`columns/families/framed-side-box.ts`):
 *  published as columns, the box alone framed (the owner, 16/12/2026, after a real page: the one-row table put the box
 *  and the text beside it in one bordered grid). The publisher renders a `columns` block at the top of a tab as a
 *  two-column layout, side by side, the box with its own border only.
 *  Only such a zone: every other band of columns stays one table of one row (`rows/pdf-row-zones.ts`, rule 1: on
 *  14/12/2026 every such zone as a layout moved nine pages).
 *  Accepted limits (owner, 16/12/2026): on a narrow screen the publisher stacks the columns; the tab becomes a legacy
 *  content in the publisher's editor, still editable.
 *  Decides: which band of a row is the framed box, and the block the row becomes. NOT here: the family and its line
 *  (`columns/families/`), the zone's mark (`columns/pdf-zone-tree.ts`), the band's zone (`images/pdf-zone-images.ts`).
 *  Called by: `./pdf-image-anchors.ts#readColumnsWithImages`. */
import type { IRBlock } from "doc-ir";

/** The zone cell of a band, as `images/pdf-zone-images.ts#cellOfLines` gives it: the fields read here. */
interface BandCell {
  readonly zone: number;
  readonly band: number;
  readonly framedBox?: "left" | "right";
}

/** Which of a row's bands is the framed box, by its rank in the row: the row is the two bands of one zone a family
 *  marked, left then right. Any other row: none. `cellOf` is asked only for a row of two bands. */
export function framedBand<Band>(
  bands: readonly Band[],
  cellOf: (band: Band) => BandCell | undefined,
): number | undefined {
  if (bands.length !== 2) return undefined;
  const [first, second] = bands.map(cellOf);
  const isBoxRow =
    first?.framedBox !== undefined && second?.zone === first.zone && first.band === 0 && second.band === 1;
  if (!isBoxRow) return undefined;
  return first.framedBox === "left" ? 0 : 1;
}

/** The row as columns in page order, the framed band's blocks in one framed one-cell table. */
export function sideBoxColumns(cells: readonly (readonly IRBlock[])[], framed: number): IRBlock {
  return {
    kind: "columns",
    cells: cells.map((blocks, index) =>
      index === framed ? [{ kind: "table", framed: true, rows: [{ cells: [{ blocks: [...blocks] }] }] }] : [...blocks],
    ),
  };
}
