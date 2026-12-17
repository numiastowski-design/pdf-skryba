/** How many of a table's first rows are published as its HEADER (`header: true` on their cells, a `<th>` row).
 *
 *  THE PAGE MARKS A HEADER, OR THERE IS NONE. Until 16/12/2026 the first row of every table was its header: a table
 *  continued from the previous page published its first DATA row as a grey header band (25-13-nsi p6 to p9, 14-policing
 *  p59), and so did a table of key-value pairs (06-sshrcs p22). The header BLOCK is the first row, or the first rows a
 *  merge ties together (`../detect/merged-cells.ts#countHeaderRows`); four readings of the page set it apart from the
 *  rows below, each a measured fact (`../detect/header-row.ts`):
 *  - THE FILL: a colour painted on a block row that no row below has. A banded table, whose first row shares the fill
 *    of a body row, is not marked by it.
 *  - THE WEIGHT: every word of the block reads bold — its font says so, or every glyph is drawn stroked, the fake bold
 *    of a font without one (10-lpc p45) — and the body does not.
 *  - THE COLOUR: every word of the block is in a colour no word below has (19-pmogo p12, a blue header).
 *  - THE CORNER: the first cell is empty, every other cell of the first row and the first cell of every other row hold
 *    words — the labels of a crosstab's columns, at least two, over the labels of its rows (14-policing p59). One
 *    written cell beside the empty corner is a row continued from the previous page (07-moj p12, p14, 17/12/2026).
 *  One reading that marks the block makes it a header: none is the rule of every producer. Taking the header away changes
 *  the reading of old, so it takes every reading agreeing that the block is unmarked, and the weight must be READABLE:
 *  - a block word whose font names no weight (`unknown`, `../../extractor/font-weight.ts`) might be bold;
 *  - a table bold through and through cannot set its header apart by weight (16-2024-12 p8, p12).
 *  Either way the decision abstains, and the reading of old holds: the block is the header.
 *  A table of ONE row has no header: a header heads rows below it. A first-row merge spanning every row (dashed rules
 *  read as holes, 38-SOP p8) ties no block: the block is the first row.
 *  Written limits (16/12/2026): a header repeated at the top of each page is read like any first row, by its own marks;
 *  the previous page is not read (tables are not joined across pages). A header told from its body only by a text
 *  colour we do not read (black and an unconverted colour space are one, `../../extractor/glyph-colours.ts`) reads
 *  unmarked: 10-lpc p43 publishes its header as a body row. A header alone at the foot of its page, its body on the next
 *  (16-2024-12 p7), is a table of one row and has none. No word is lost either way.
 *  No facts (a grid read without the page, in a unit test): the reading of old.
 *  Called by: `./pdf-table-render.ts`. */
import type { MergeMap } from "doc-ir/internal";
import { countHeaderRows } from "../detect/merged-cells";
import { BLACK_OR_MIXED, type HeaderFacts, type RowWeight } from "../detect/header-row";

/** A cell's glyphs; `isStroked` is the fake bold a word processor draws (`../../extractor/glyph-positions.ts`). */
type Cells = readonly (readonly (readonly { text: string; isStroked?: boolean }[])[])[];

const holdsWords = (cell: readonly { text: string }[] | undefined): boolean =>
  (cell ?? []).some((glyph) => glyph.text.trim().length > 0);

const sum = (weights: readonly RowWeight[]): RowWeight =>
  weights.reduce(
    (total, row) => ({
      bold: total.bold + row.bold,
      normal: total.normal + row.normal,
      unknown: total.unknown + row.unknown,
    }),
    { bold: 0, normal: 0, unknown: 0 },
  );

/** Every word of `rows` is drawn stroked, the fake bold of a font that has no bold (10-lpc p45, 16/12/2026). */
const isStrokedThroughout = (rows: Cells): boolean => {
  const ink = rows.flat(2).filter((glyph) => glyph.text.trim().length > 0);
  return ink.length > 0 && ink.every((glyph) => glyph.isStroked === true);
};

/** A crosstab labels at least two columns: with one, the empty corner reads as a continued row too, and abstains. */
const MIN_COLUMN_LABELS = 2;

const isMarkedByCorner = (cells: Cells): boolean => {
  const [first, ...rest] = cells;
  if (first === undefined || first.length < 1 + MIN_COLUMN_LABELS || holdsWords(first[0])) return false;
  return first.slice(1).every(holdsWords) && rest.every((row) => holdsWords(row[0]));
};

const isMarkedByColour = (block: readonly (readonly string[])[], body: readonly (readonly string[])[]): boolean => {
  const blockColours = new Set(block.flat());
  const bodyColours = new Set(body.flat());
  return (
    blockColours.size > 0 &&
    !blockColours.has(BLACK_OR_MIXED) &&
    [...blockColours].every((colour) => !bodyColours.has(colour))
  );
};

/** The header rows of a table of `cells` (`[row][col]`, a cell's glyphs): 0 when it has none. */
export function headerRowsOf(merge: MergeMap | undefined, facts: HeaderFacts | undefined, cells: Cells): number {
  const merged = countHeaderRows(merge);
  if (facts === undefined) return merged;
  if (cells.length < 2) return 0;
  const height = merged < cells.length ? merged : 1;
  const block = sum(facts.weights.slice(0, height));
  const body = sum(facts.weights.slice(height));
  const blockBold =
    (block.bold > 0 && block.normal + block.unknown === 0) || isStrokedThroughout(cells.slice(0, height));
  const bodyBold = (body.bold > 0 && body.normal + body.unknown === 0) || isStrokedThroughout(cells.slice(height));
  if ((block.unknown > 0 && !blockBold) || (blockBold && bodyBold)) return height;
  const bodyFills = new Set(facts.fills.slice(height));
  const marked =
    facts.fills.slice(0, height).some((fill) => !bodyFills.has(fill)) ||
    blockBold ||
    isMarkedByColour(facts.colours.slice(0, height), facts.colours.slice(height)) ||
    isMarkedByCorner(cells);
  return marked ? height : 0;
}
