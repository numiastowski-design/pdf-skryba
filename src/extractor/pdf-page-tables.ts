/** A page carrying grids, laid out in full: every table it renders, the prose between them, and the images — in the flow,
 *  or in the cell holding their centre.
 *  NOT here: the rendering of one grid (`tables/render/pdf-table-render.ts`), the reading order of the regions
 *  (`images/pdf-region-order.ts`), which grid claims an image (`tables/render/image-claims.ts`, split from here on
 *  11/12/2026 with its read of `RECT_RULES["grid-claim"]`), nor the fallback when nothing renders
 *  (`extractor/pdf-page-stages.ts`).
 *  Stays outside the modules on purpose: pure page assembly. It hands each module what it decides (the tables, the
 *  reading in bands, the paragraphs, the images) and holds no threshold of its own. */

import type { ImageRef, IRBlock } from "doc-ir";
import type { Fragment } from "doc-ir/internal";
import { computeGridBand, type GridBand } from "../layout";
import type { HeadingLevelReader } from "../headings";
import type { GlyphFragment } from "./glyph-positions";
import { bandedSplit } from "../reading";
import { createImageRegion, placeImages } from "../images";
import { groupItemsIntoLines } from "../lines";
import type { ImageCandidate, Line, PositionedItem } from "../model";
import { asidePictureReader, paragraphsFromSegment } from "../paragraphs";
import { aboveFoot } from "./pdf-page-foot";
import { interleaveRegions } from "../images";
import { segmentsInDeclaredOrder } from "../reading";
import type { PdfTextRun } from "./pdf-source";
import { pictureZoneRegions, type PictureZoneReader } from "./pdf-picture-zones";
import {
  claimingRegions,
  renderCardGrid,
  renderTableRegion,
  withoutTurnedTextBeside,
  type CellMarkers,
  type PageTableGrid,
} from "../tables";

/** The top/bottom of the rendered regions that hold a table block (a region published flat carries no band). */
const tableBandsOf = (
  rendered: readonly { top: number; bottom: number; blocks: readonly IRBlock[] }[],
): { top: number; bottom: number }[] =>
  rendered
    .filter((region) => region.blocks.some((block) => block.kind === "table"))
    .map((region) => ({ top: region.top, bottom: region.bottom }));

/**
 * A page may carry several tables: the prose is rebuilt between the regions, going down the page.
 * Each region is judged on its own: one that does not explain itself falls back to flat text without taking the
 * others with it.
 */
export function renderPageTables(
  pageItems: readonly PdfTextRun[],
  regions: NonNullable<PageTableGrid["regions"]>,
  glyphs: readonly GlyphFragment[],
  isBold: (item: PositionedItem) => boolean,
  wordWidthAt: (y: number, left?: number, unit?: "group") => number,
  cut?: { cut: number; above: number },
  /** The bitmap marker placed before an item — see `linesFromGroups`. A page with a grid carries prose too, and that is
   *  where a legend lives. */
  markerBefore?: (item: PositionedItem) => ImageRef | undefined,
  /** The heading level of a size, decided on the whole document, hence passed by the caller. */
  headingLevelOf?: HeadingLevelReader,
  /** The page's large images, not read yet — see `placeImages`. */
  imageCandidates: readonly ImageCandidate[] = [],
  /** The container two lines share — see `paragraphs/pdf-line-breaks.ts#createCentredContainerReader`. */
  centredContainer?: (line: Line, next: Line, segment: readonly Line[]) => number | undefined,
  /** Receives what a rendered table removes on purpose — see `renderTableRegion`. */
  recordRemoval?: (text: string) => void,
  /** The vertical extent of each region's grid, when the caller already measured it (`PageContext.bands`). */
  gridBands: readonly GridBand[] = regions.map((region) => computeGridBand(region.grid)),
  /** Receives the top/bottom of each region published AS A TABLE, top to bottom (`tableBands` of the outcome): a region published
   *  flat is prose and carries no band — see where the array is built. */
  recordBands?: (bands: { top: number; bottom: number }[]) => void,
  /** The rank the document's structure tree gives a cycle (`./pdf-reading-order`), absent on an untagged page: the prose
   *  around the tables is read in that order too (a grid the table stage did not rebuild would otherwise come out line by
   *  line across its cells).
   *  Limit, written: a prose chunk the bounded cut splits into side-by-side blocks (`columns`) keeps its geometric order. */
  declaredRank?: (item: PdfTextRun) => number | undefined,
  /** Called once per region published FLAT by the one-column rule (`renderTableRegion`): the page carries a DECIDED
   *  flattening, listed in `PdfExtractResult.flattenedGridPages`. */
  recordFlattened?: () => void,
  /** Is this token written whole in the document? For the words a cell cut without a hyphen (`renderTableRegion`). */
  isDocumentWord?: (token: string) => boolean,
  /** The right edge of the document's body text area, for the prose around the tables (`paragraphs/body-text-area.ts`). */
  bodyTextRight?: number,
  /** The running foot, read apart by the caller (`./pdf-page-foot.ts`): out of the prose, kept in its margins. */
  foot?: ReadonlySet<PdfTextRun>,
  /** The page's character-sized pictures, for the cells (`tables/render/cell-markers.ts`). */
  cellMarkers?: CellMarkers,
  /** The page's declared column zones and how one holding a picture is read (`./pdf-picture-zones.ts`). */
  pictureZones?: PictureZoneReader,
): IRBlock[] | undefined {
  // AN IMAGE WHOSE CENTRE IS INSIDE A GRID'S BOX, ON BOTH AXES, goes into that grid's cell if the grid renders. An image
  // beside a table — in its height, not its width — stays in the page flow: a small grid would otherwise swallow the
  // pictures beside it. The first grid whose box holds the centre claims the image; if that grid does not render, the
  // image goes back to the flow — judged against RENDERED tables, never DETECTED grids (a never-rendered grid would
  // otherwise set aside the images it claimed).
  const boxes = regions.map(({ grid }, regionIndex) => ({
    ...gridBands[regionIndex]!,
    xMin: grid.colBoundaries[0]!,
    xMax: grid.colBoundaries[grid.colBoundaries.length - 1]!,
  }));
  const claimedBy = claimingRegions(imageCandidates, boxes);
  // A glyph inside ANOTHER region's box is that region's: two tables side by side share a band
  // (`tables/detect/side-by-side-grids.ts`), and each would otherwise refuse the other's text as outside its columns.
  // Stacked regions share no band, so this takes nothing from them.
  const isInside = (glyph: GlyphFragment, box: (typeof boxes)[number]): boolean => {
    const x = glyph.x + glyph.width / 2;
    const y = glyph.y + glyph.height / 2;
    return x >= box.xMin && x <= box.xMax && y >= box.bottom && y <= box.top;
  };
  // Turned text in the margin beside a grid is the prose's, not the grid's (`tables/render/turned-margin.ts`).
  const glyphsOf = (regionIndex: number): readonly GlyphFragment[] =>
    withoutTurnedTextBeside(
      boxes.length < 2
        ? glyphs
        : glyphs.filter((glyph) => !boxes.some((box, other) => other !== regionIndex && isInside(glyph, box))),
      regions[regionIndex]!.grid,
      boxes[regionIndex]!,
      pageItems,
    );
  // A region published flat is prose and keeps its bold (`tables/render/flat-region-prose.ts`): a glyph is bold when its
  // font is (the weight a run carries is its font's, `./pdf-source.ts#resolveRunWeights`) or when it is stroked.
  const boldFonts = new Set(pageItems.filter((run) => run.weight === "bold").map((run) => run.fontId));
  const boldGlyphs = new Set<Fragment>(
    glyphs.filter((glyph) => glyph.isStroked || (glyph.font !== undefined && boldFonts.has(glyph.font))),
  );
  const rendered = regions
    .map((region, regionIndex) => ({
      ...boxes[regionIndex]!,
      // A table block, or — one content column — the cells' blocks flat (`renderTableRegion`): either way the region's
      // band is consumed.
      blocks: region.cards
        ? renderCardGrid(
            region.cards,
            glyphsOf(regionIndex),
            claimedBy.filter((claimer) => claimer === regionIndex).length,
            (glyph) => boldGlyphs.has(glyph),
            isDocumentWord,
          )
        : renderTableRegion(
            region.grid,
            glyphsOf(regionIndex),
            region.merge,
            imageCandidates.flatMap((candidate, candidateIndex) =>
              claimedBy[candidateIndex] === regionIndex ? [candidate] : [],
            ),
            { removal: recordRemoval, flattened: recordFlattened, removedMarker: recordRemoval },
            isDocumentWord,
            region.ruling,
            cellMarkers,
            region.header,
            headingLevelOf === undefined ? undefined : { isBold: (glyph) => boldGlyphs.has(glyph), headingLevelOf },
          ),
      index: regionIndex,
    }))
    .filter((region): region is typeof region & { blocks: IRBlock[] } => region.blocks !== undefined)
    .sort((a, b) => b.top - a.top);
  if (rendered.length === 0) return undefined;
  // ONLY THE BANDS OF THE REGIONS PUBLISHED AS A TABLE. Their consumer is a letters control, which CUTS these bands out of
  // the prose it judges. A region published flat is prose: its text stays in the page's reading, so cutting its band would
  // drop that prose out of the order judgement, and a real swap of two paragraphs would pass unseen.
  recordBands?.(tableBandsOf(rendered));

  // The prose around the tables is read in bands here: a page with a grid never reaches the band reading of the main
  // loop, so the bounded cut must act in this function. Every prose chunk goes through it: a chunk below the bound
  // holds no eligible line and comes back as one segment.
  // A text column beside a picture is measured against its own lines, as on a page without a grid (07-gba p7, 15/12/2026:
  // the lines beside a screenshot came out one paragraph each, measured against the page's margin).
  const asidePicture = asidePictureReader(imageCandidates);
  const asBlocks = (segment: PdfTextRun[][], isClassified = true): IRBlock[] => {
    const { lines, containerRight } = aboveFoot(segment, foot);
    return paragraphsFromSegment(
      lines,
      // A page with a table is read as a table: no small block moves below its neighbours (`paragraphs/pdf-side-blocks.ts`).
      {
        containerRight,
        isBold,
        wordWidthAt,
        markerBefore,
        headingLevelOf,
        centredContainer,
        movesSideBlocks: false,
        bodyTextRight,
        asidePicture,
        recordRemoval,
      },
      isClassified,
    );
  };
  const prose = (items: readonly PdfTextRun[]): IRBlock[] => {
    const split = bandedSplit(items, cut?.cut, cut?.above);
    if (split === undefined) {
      const lines = groupItemsIntoLines(items);
      return declaredRank === undefined
        ? asBlocks(lines)
        : segmentsInDeclaredOrder([lines], declaredRank).flatMap((segment) => asBlocks(segment));
    }
    // Two blocks side by side, not two runs of prose: stacked they lose that they are side by side, and as a table
    // they would lie about what they are.
    // Size decides headings inside a side-by-side block too. Tried then dropped: no heading there, on the view that
    // two bands at the top of a page are a letterhead whose sizes mark fields.
    const side = [asBlocks(split.left), asBlocks(split.right)].filter((cell) => cell.length > 0);
    return [
      ...asBlocks(split.above),
      ...(side.length > 1 ? [{ kind: "columns" as const, cells: side }] : side.flat()),
      ...asBlocks(split.below),
    ];
  };

  const inRenderedTable = new Set(rendered.map((region) => region.index));
  const zoned = pictureZoneRegions(
    pictureZones,
    rendered,
    pageItems,
    placeImages(imageCandidates.filter((_, candidateIndex) => !inRenderedTable.has(claimedBy[candidateIndex]!))),
  );
  return interleaveRegions(
    pageItems,
    [
      ...rendered.map((region) => ({
        top: region.top,
        bottom: region.bottom,
        // A table is ordered by its real left edge, so that what shares its band reads left to right.
        xMin: region.xMin,
        blocks: region.blocks,
        consumesBand: true,
        // The box stays full width: without it the table would attract no line and a neighbouring image would take
        // them all. Where the table is ordered and which lines belong to it are two questions.
        // Limit, a chosen abstention: the order is right, the pairing is not. A frame of labels between two images
        // does not say which label goes with which image; pairing them would merge a 1×1 grid and two image regions
        // into one table, a new structure calibrated on one case.
        box: { top: region.top, bottom: region.bottom, xMin: Number.NEGATIVE_INFINITY, xMax: Number.POSITIVE_INFINITY },
      })),
      ...zoned.regions,
      ...zoned.rest.map(createImageRegion),
    ],
    prose,
  );
}
