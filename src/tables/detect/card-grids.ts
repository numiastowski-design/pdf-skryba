/** THE CARD GRIDS OF A DOCUMENT, made table regions (family « stat cards », `../families/stat-cards.ts`, 17/12/2026).
 *  A grid of panels the family holds becomes a region of its page, its panels kept on it (`cards`) for the cells'
 *  reading (`../render/card-grid.ts`). A one-column region around it (a frame drawn around the page's body, dgf p1) gives
 *  way to it, as a frame gives way to the grids drawn inside it (`./frame-contents.ts`): the rows of the frame that the
 *  cards stand in are cut at their box, and what stands above and below them stays in the frame.
 *  ABSTAINS, the page left as the detector read it: a page whose text reads in bands (a column cut: the cards would cut
 *  across its columns), a grid read by alignment, a region of two columns or more meeting the cards' box.
 *  Decides: where a card grid goes among a page's regions. NOT here: the panels and their facts (`./card-panels.ts`), the
 *  family's condition. Pure. Called by: `extractor/pdf-document-signals.ts`, before the regions are read by anyone. */
import type { Fragment, TableGrid } from "doc-ir/internal";
import { findDominantTextSize } from "../../layout";
import { SIZE_STEP_PT } from "../rules";
import { CARD_SIZE_TOLERANCE_PT, STAT_CARDS } from "../families/stat-cards";
import { cardGridsOf, tableGridOf, type PanelBox, type PanelFill } from "./card-panels";
import type { PageTableGrid, PdfPageSignals } from "./pdf-table-detector";
import { toFragment } from "../../model";
import type { PdfTextRun } from "../../extractor/pdf-source";

/** A region's box: its outer column and row boundaries. */
const boxOf = (grid: TableGrid): PanelBox => ({
  left: grid.colBoundaries[0]!,
  right: grid.colBoundaries.at(-1)!,
  top: grid.rowBoundaries[0]!,
  bottom: grid.rowBoundaries.at(-1)!,
});

const meets = (first: PanelBox, second: PanelBox): boolean =>
  first.left < second.right && second.left < first.right && first.bottom < second.top && second.bottom < first.top;

const contains = (outer: PanelBox, inner: PanelBox): boolean =>
  outer.left <= inner.left && outer.right >= inner.right && outer.bottom <= inner.bottom && outer.top >= inner.top;

type Region = NonNullable<PageTableGrid["regions"]>[number];

/** The one-column region around the cards, its rows cut at the cards' box: what stands above the cards and what stands
 *  below stay in the frame, each a region of its own (dgf p1: the header band and the title above, the notes and the
 *  sections below). Its merges, ruling and header facts were read on the whole grid and do not carry over: a part is
 *  read as a plain grid.
 *  TRIED THEN DROPPED (17/12/2026): the rows the cards meet left the frame whole, their text read as the page's prose.
 *  On dgf p1 that was the whole body: the title's size, out of every table band, entered the document's heading classes,
 *  and the page ranked it below the card numbers, a heading 2 (`../families/stat-cards.fixtures.test.ts`). */
const rowsAround = (region: Region, box: PanelBox): Region[] => {
  const { colBoundaries, rowBoundaries } = region.grid;
  const above = [...rowBoundaries.filter((edge) => edge > box.top), box.top];
  const below = [box.bottom, ...rowBoundaries.filter((edge) => edge < box.bottom)];
  return [above, below]
    .filter((part) => part.length > 1 && part[0]! > part.at(-1)!)
    .map((part) => ({ grid: { colBoundaries, rowBoundaries: part } }));
};

/** The page's entry with its card grids as regions, or `undefined` when nothing changes (no card, or an abstention). */
export function withCardRegions(
  entry: PageTableGrid | undefined,
  pageIndex: number,
  fills: readonly PanelFill[],
  fragments: readonly Fragment[],
): PageTableGrid | undefined {
  if (entry?.origin === "alignment-no-borders") return undefined;
  const cards = cardGridsOf(fills, fragments, findDominantTextSize(fragments, SIZE_STEP_PT), CARD_SIZE_TOLERANCE_PT)
    .filter((grid) => STAT_CARDS.applies(grid.facts))
    .map((grid) => ({ grid: tableGridOf(grid.panels), cards: grid.panels }));
  if (cards.length === 0) return undefined;
  let regions: Region[] = [...(entry?.regions ?? [])];
  for (const card of cards) {
    const box = boxOf(card.grid);
    const met = regions.filter((region) => meets(boxOf(region.grid), box));
    // A one-column region holding the cards is a frame around them; any other region in their way refuses them.
    if (met.some((region) => region.grid.colBoundaries.length !== 2 || !contains(boxOf(region.grid), box)))
      return undefined;
    regions = [...regions.flatMap((region) => (met.includes(region) ? rowsAround(region, box) : [region])), card];
  }
  const [first] = regions as [Region];
  return {
    pageIndex,
    origin: "vector-borders",
    grid: first.grid,
    ...(first.merge ? { merge: first.merge } : {}),
    regions,
  };
}

/** The document's page signals with every card grid a region of its page (`withCardRegions`), read on each page's
 *  visible fills and runs; a page whose text reads in bands is left alone. */
export function withCardGrids(
  signals: PdfPageSignals,
  pages: readonly { readonly runs: readonly PdfTextRun[] }[],
): PdfPageSignals {
  const banded = new Set(signals.columnCuts.map((cut) => cut.pageIndex));
  const grids = [...signals.grids];
  for (const [pageIndex, marks] of signals.visibleByPage) {
    if (banded.has(pageIndex)) continue;
    const fills = marks.filter((mark) => mark.kind === "fill");
    if (fills.length < 4) continue;
    const at = grids.findIndex((grid) => grid.pageIndex === pageIndex);
    const entry = withCardRegions(
      at < 0 ? undefined : grids[at],
      pageIndex,
      fills,
      (pages[pageIndex]?.runs ?? []).map(toFragment),
    );
    if (entry === undefined) continue;
    if (at < 0) grids.push(entry);
    else grids[at] = entry;
  }
  if (grids.length === signals.grids.length && grids.every((grid, at) => grid === signals.grids[at])) return signals;
  grids.sort((first, second) => first.pageIndex - second.pageIndex);
  return { ...signals, grids };
}
