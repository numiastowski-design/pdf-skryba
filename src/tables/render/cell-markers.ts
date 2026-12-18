/** THE SMALL PICTURES OF A TABLE CELL: a character-sized picture (a pictogram before a label, `06-sshrcs` p22, 16/12/2026)
 *  standing before the cell's first word opens that cell's first paragraph, as an inline image; any other one inside the
 *  cell is counted as lost. Before this date a cell was built from glyphs alone and its pictures were dropped unseen.
 *  A picture lying ON the one that opens the cell is no loss (the owner, 18/12/2026): its place shows on the page. Seen:
 *  06-sshrcs p28, Word paints the calendar of « Duration: », then the same one squeezed to 6 pt over it; the page was
 *  whole and the publisher was told « Some parts could not be converted ». Written limit: a different small drawing laid
 *  on the icon (a badge) is dropped unsaid too; none in `fixtures/`.
 *  ONE THRESHOLD OF ITS OWN, `MIN_SHARE_ON_OPENER`: what is small is the page's marker size (`images/pdf-page-images.ts#classifyImages`), what
 *  stands before a word is the page's marker rule (`extractor/pdf-page-markers.ts`), handed in as `placedBefore`.
 *  A cell's picture: its centre in the cell's box (as a large image's, `./pdf-table-render.ts#imagesPerCell`), and its
 *  box crossing none of the grid's inner column boundaries. One that crosses them (a coloured band drawn across the table
 *  under a heading) is no cell's: neither placed nor counted, as in the page flow.
 *  Written limit: only before the cell's FIRST word. A picture before a later line of the cell is counted as lost.
 *  NOT here: the cell's text (`./cell-text.ts`), its large images (`./pdf-table-render.ts#placeCellImages`).
 *  Called by: `./pdf-table-render.ts#renderTableRegion`. */
import type { ImageRef, Inline, IRBlock } from "doc-ir";
import type { Fragment, TableGrid } from "doc-ir/internal";

import type { DrawnBulletLine } from "../../lists";
import type { PositionedItem } from "../../model";

/** A character-sized picture's footprint on the page. */
export interface MarkerBox {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** What the page hands a table about its character-sized pictures (`extractor/pdf-page-markers.ts#pageMarkers`). */
export interface CellMarkers {
  /** Every character-sized picture of the page. */
  readonly boxes: readonly MarkerBox[];
  /** The picture the page's marker rule places before `item`, if any. */
  readonly placedBefore: (item: PositionedItem) => MarkerBox | undefined;
  /** The picture, collected into the extraction's images. Asked only for a picture that is published. */
  readonly imageOf: (box: MarkerBox) => ImageRef;
  /** Counts the picture as lost on its page. */
  readonly lose: (box: MarkerBox) => void;
  /** A bullet the page PAINTS stands before this line (`lists/pdf-drawn-bullets.ts`): read by the cells' lists
   *  (`./cell-list-leads.ts`, 17/12/2026). Absent, no cell line has one. */
  readonly drawnBulletBefore?: (line: DrawnBulletLine) => boolean;
}

/** The space after a marker, the page flow's (`lines/pdf-lines.ts#leadingSeparator`). */
const AFTER_MARKER = " ";

/** The share of a picture's area lying on the one that opens its cell, from which it is no loss. Starting value to
 *  calibrate: one case in every PDF of `fixtures/` (18/12/2026), 0.986; no other population to set it against. */
const MIN_SHARE_ON_OPENER = 0.9;

/** Whether `box` lies on `opener`, save a margin (`MIN_SHARE_ON_OPENER`). */
const isOnOpener = (box: MarkerBox, opener: MarkerBox | undefined): boolean => {
  if (opener === undefined) return false;
  const width = Math.min(box.xMax, opener.xMax) - Math.max(box.xMin, opener.xMin);
  const height = Math.min(box.yMax, opener.yMax) - Math.max(box.yMin, opener.yMin);
  const area = (box.xMax - box.xMin) * (box.yMax - box.yMin);
  return width > 0 && height > 0 && width * height >= MIN_SHARE_ON_OPENER * area;
};

/** Whether the box's centre lies between `left` and `right`, `bottom` and `top`. */
const isInside = (box: MarkerBox, left: number, right: number, top: number, bottom: number): boolean => {
  const x = (box.xMin + box.xMax) / 2;
  const y = (box.yMin + box.yMax) / 2;
  return x >= left && x <= right && y <= top && y >= bottom;
};

/** The pictures whose centre is in the cell spanning rows `row`..`row + rowspan` and columns `col`..`col + colspan`, and
 *  whose box crosses no inner column boundary of the grid. */
const markersOfCell = (
  boxes: readonly MarkerBox[],
  grid: TableGrid,
  cell: { row: number; col: number; rowspan: number; colspan: number },
): MarkerBox[] => {
  const cols = grid.colBoundaries;
  const rows = grid.rowBoundaries;
  const [left, right] = [cols[cell.col]!, cols[cell.col + cell.colspan]!];
  const [top, bottom] = [rows[cell.row]!, rows[cell.row + cell.rowspan]!];
  const inner = cols.slice(1, -1);
  return boxes.filter(
    (box) =>
      isInside(box, left, right, top, bottom) && !inner.some((boundary) => box.xMin < boundary && box.xMax > boundary),
  );
};

/** Whether a picture of the page has its centre inside the grid: a comb (`./pdf-table-comb.ts#combText`) then abstains,
 *  as it does for a large image, so that the picture keeps a cell to live in. */
export const hasCellMarkers = (markers: CellMarkers | undefined, grid: TableGrid): boolean =>
  markers?.boxes.some((box) =>
    isInside(
      box,
      grid.colBoundaries[0]!,
      grid.colBoundaries.at(-1)!,
      grid.rowBoundaries[0]!,
      grid.rowBoundaries.at(-1)!,
    ),
  ) === true;

/** The cell's first word, as the page's marker rule reads an item: its first inked glyph. */
const firstWordOf = (first: Fragment | undefined): PositionedItem | undefined =>
  first === undefined
    ? undefined
    : { text: first.text, x: first.x, y: first.y, width: first.width, fontSize: first.height };

/** The inlines opened by the picture: the image, then the text, the first piece led by the marker's space. */
const openedBy = (image: ImageRef, inlines: readonly Inline[]): Inline[] => [
  { text: "", image },
  ...inlines.map((inline, index) => (index === 0 ? { ...inline, text: AFTER_MARKER + inline.text } : inline)),
];

/**
 * The cell's blocks, its first paragraph opened by the picture that stands before the cell's first word; every other
 * picture of the cell is counted as lost (`markers.lose`), save one lying on it. Called only once the table is sure to render: a refused table
 * goes back to the page flow, whose marker rule places the same pictures.
 */
export function placeCellMarkers(
  blocks: IRBlock[],
  firstInk: Fragment | undefined,
  grid: TableGrid,
  cell: { row: number; col: number; rowspan: number; colspan: number },
  markers: CellMarkers | undefined,
): IRBlock[] {
  if (markers === undefined || markers.boxes.length === 0) return blocks;
  const own = markersOfCell(markers.boxes, grid, cell);
  if (own.length === 0) return blocks;
  const word = firstWordOf(firstInk);
  const placed = word === undefined ? undefined : markers.placedBefore(word);
  const first = blocks[0];
  const opens = placed !== undefined && own.includes(placed) && first?.kind === "paragraph" ? placed : undefined;
  for (const box of own) if (box !== opens && !isOnOpener(box, opens)) markers.lose(box);
  if (opens === undefined || first?.kind !== "paragraph") return blocks;
  return [{ ...first, inlines: openedBy(markers.imageOf(opens), first.inlines) }, ...blocks.slice(1)];
}
