/** The images a PDF page loses, by either path: dropped by the detector (`tables/detect/pdf-table-detector.ts`), or unreadable once
 *  placed (`pdf-page-figures.ts`). Their sum per page feeds the `pdf-image-unread` notice (`pdf.ts`). */
import type { LostPlace } from "../model/pdf-model";
import type { PdfPageSignals } from "../tables";

export type ImageLoss = { slow: number; unreadable: number; places: readonly LostPlace[] };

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
