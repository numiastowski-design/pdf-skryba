/** The images a PDF page loses, by either path: dropped when a page's pictures are sorted (`images/pdf-page-images.ts`), or unreadable once
 *  placed (`pdf-page-figures.ts`). Their sum per page feeds the `pdf-image-unread` notice (`pdf.ts`). */
import type { LostPlace } from "../model";
import type { PdfPageSignals } from "../tables";

export type ImageLoss = { slow: number; unreadable: number; places: readonly LostPlace[] };

/** The placements lost on a page, with the character-sized pictures a table cell could not place
 *  (`tables/render/cell-markers.ts`), counted as unreadable: no reader published them. Read when asked, as `lost` is. */
export const withCellLosses =
  (lost: () => ImageLoss, lostInCells: () => readonly LostPlace[]): (() => ImageLoss) =>
  () => {
    const placements = lost();
    const cells = lostInCells();
    return {
      ...placements,
      unreadable: placements.unreadable + cells.length,
      places: [...placements.places, ...cells],
    };
  };

/** Per page, the images lost by either path (dropped by the detector, or unreadable once placed). */
export const imageLossOf = (
  signals: PdfPageSignals,
  lostImageCounts: ReadonlyMap<number, () => ImageLoss>,
): Map<number, ImageLoss> => {
  const imageLossByPage = new Map<number, ImageLoss>();
  for (const pageIndex of new Set([...signals.droppedImagesByPage.keys(), ...lostImageCounts.keys()])) {
    const dropped = signals.droppedImagesByPage.get(pageIndex) ?? { slow: 0, unreadable: 0, places: [] };
    const lost = lostImageCounts.get(pageIndex)?.() ?? { slow: 0, unreadable: 0, places: [] };
    imageLossByPage.set(pageIndex, {
      slow: dropped.slow + lost.slow,
      unreadable: dropped.unreadable + lost.unreadable,
      places: [...dropped.places, ...lost.places],
    });
  }
  return imageLossByPage;
};
