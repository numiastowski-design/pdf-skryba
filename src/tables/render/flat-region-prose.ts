/** A ONE-COLUMN REGION PUBLISHED FLAT IS PROSE, AND KEEPS WHAT PROSE KEEPS: its bold, and its heading sizes.
 *  Until 17/12/2026 its paragraphs came from the cells as one plain inline (« a cell carries no bold »), so a page a frame
 *  or a rule turns into one region lost every bold word and every heading the same page reads without the frame. The
 *  owner's review of 17/12/2026: dgf p1 (a 25 pt bold title, a 15 pt bold section, published as body text) and p3, 55-PA
 *  p8-p9 (bold run-in sub-heads published plain).
 *  A plain bug fix, no decision: the page's own readings are applied, the same as on the page flow — the glyph's weight
 *  (its font's, `extractor/font-weight.ts`, or stroked, fake bold) and the page's heading scale
 *  (`headings/page-scale.ts`). A paragraph is a heading when all its inked glyphs share one size the scale ranks; a
 *  paragraph of mixed sizes stays a paragraph (abstention: no size names it).
 *  Not touched: a table block (a cell still carries no bold, a written limit of `./pdf-table-render.ts`) save the one cell
 *  of a framed box, which takes its bold and no heading level (38-SOP p3, 17/12/2026), a list, and a
 *  paragraph whose inlines a picture marker rebuilt (`./cell-markers.ts`): it is found by its inlines, and keeps them.
 *  Called by: `./pdf-table-render.ts#renderTableRegion`, on the flat exit only (a framed box's cell is read through it). */
import type { Inline, IRBlock } from "doc-ir";
import type { Fragment } from "doc-ir/internal";
import { roundToStep } from "../../util";
import { SIZE_STEP_PT } from "../rules";
import { cellInlines } from "./cell-inlines";
import type { CellParagraph } from "./pdf-cell-paragraphs";

type HeadingLevel = Extract<IRBlock, { kind: "heading" }>["level"];

/** What the page reads of its prose, handed to a flat region. */
export interface FlatProse {
  /** The glyph is bold: its font's weight, or stroked. */
  readonly isBold: (fragment: Fragment) => boolean;
  /** The heading level of a size on this page (`headings/page-scale.ts#scaleOfPage`). */
  readonly headingLevelOf: (size: number) => HeadingLevel | undefined;
}

/** The one size, rounded, of a paragraph's inked glyphs; `undefined` when they hold several or none. */
const oneSizeOf = (fragments: readonly Fragment[]): number | undefined => {
  const sizes = new Set(
    fragments
      .filter((fragment) => fragment.text.trim().length > 0 && fragment.height > 0)
      .map((fragment) => roundToStep(fragment.height, SIZE_STEP_PT)),
  );
  return sizes.size === 1 ? [...sizes][0] : undefined;
};

/** The flat region's blocks, each paragraph found among `sources` rebuilt with its bold, and made a heading when its one
 *  size is ranked. */
export const withFlatProse = (
  blocks: readonly IRBlock[],
  sources: ReadonlyMap<readonly Inline[], CellParagraph>,
  prose: FlatProse,
  hrefOf: ReadonlyMap<Fragment, string>,
): IRBlock[] =>
  blocks.map((block) => {
    if (block.kind !== "paragraph") return block;
    const source = sources.get(block.inlines);
    if (source?.fragments === undefined) return block;
    const inlines = cellInlines(source.text, source.fragments, hrefOf, source.raised, prose.isBold);
    const size = oneSizeOf(source.fragments);
    const level = size === undefined ? undefined : prose.headingLevelOf(size);
    return level === undefined ? { ...block, inlines } : { kind: "heading", level, inlines };
  });
