/** What the small BITMAP markers of ONE page attach to: a character-sized picture the document puts in front of a label
 *  (the badges of a legend). They are the document's own pixels, copied as they are.
 *  NOT here: reading those pictures off the page (`tables/detect/page-walk.ts`) and encoding them (`images/pdf-page-images.ts`).
 *  No colour disc is published: a word on a coloured disc or panel is plain text like any other. Colour carries nothing a
 *  search can find, and turning a panel into a picture left its words only in the alt attribute. */

import type { ImageRef } from "doc-ir";
import { computeLineMiddle } from "../layout";
import type { ImageStore } from "./pdf-image-store";
import type { PdfTextRun } from "./pdf-source";
import type { InlineImage } from "../images";
import type { LostPlace, PositionedItem } from "../model";
import type { CellMarkers, MarkerBox } from "../tables";

/** The MIME type of the pictures taken as they are from the document. */
const PNG_MIME = "image/png";

/** Whether an inked item of the page stands between the marker `image` and `item`, on the marker's height: then `item`
 *  is not the first item to the marker's right. */
const hasTextBetween = (pageItems: readonly PdfTextRun[], image: InlineImage, item: PositionedItem): boolean =>
  pageItems.some(
    (other) =>
      other.text.trim().length > 0 &&
      other.x < item.x &&
      other.x >= image.xMax &&
      computeLineMiddle(other) >= image.yMin &&
      computeLineMiddle(other) <= image.yMax,
  );

/** What a page hands to the layout stages: the marker predicate, the same rule for the table cells, and the pictures a
 *  table cell could not place. */
export interface PageMarkers {
  markerBefore: (item: PositionedItem) => ImageRef | undefined;
  cellMarkers: CellMarkers;
  /** The pictures a table cell held and could not place (`tables/render/cell-markers.ts`), named by their order on the
   *  page: added to the page's lost images (`pdf-image-loss.ts`). */
  lostInCells: () => LostPlace[];
}

/** The marker predicate of one page: the bitmap marker placed before an item, collected into the store. */
export const pageMarkers = (
  store: ImageStore,
  page: {
    items: readonly PdfTextRun[];
    /** The character-sized pictures, already encoded. */
    inlineImages: readonly InlineImage[];
  },
): PageMarkers => {
  const { items: pageItems, inlineImages } = page;
  // A marker is placed in front of the FIRST item to its right on the same baseline. No distance, no tolerance: "first to
  // the right" is unambiguous, and a nearer item cannot exist by construction. A badge ends about a point before its
  // label starts. When no item follows on the line, the marker is not placed.
  const placedBefore = (item: PositionedItem): InlineImage | undefined => {
    if (inlineImages.length === 0 || item.text.trim().length === 0) return undefined;
    const middle = computeLineMiddle(item);
    return inlineImages.find((image) => {
      if (middle < image.yMin || middle > image.yMax || item.x < image.xMax) return false;
      return !hasTextBetween(pageItems, image, item);
    });
  };
  const markerBefore = (item: PositionedItem): ImageRef | undefined => {
    const marker = placedBefore(item);
    return marker === undefined ? undefined : store.collect(marker.png, PNG_MIME);
  };
  // A cell asks about its own pictures only, which are the page's: the lookup goes back from the box to the picture.
  const pictureOf = (box: MarkerBox): InlineImage => inlineImages.find((image) => image === box)!;
  const lost = new Set<InlineImage>();
  const cellMarkers: CellMarkers = {
    boxes: inlineImages,
    placedBefore,
    imageOf: (box) => store.collect(pictureOf(box).png, PNG_MIME),
    lose: (box) => lost.add(pictureOf(box)),
  };
  // `absent`: the picture is not in what the reading publishes, the cause doc-ir offers for a picture we do not place.
  const lostInCells = (): LostPlace[] =>
    [...lost].map((image) => ({ id: `#${String(image.order + 1)}`, why: "absent" as const }));

  return { markerBefore, cellMarkers, lostInCells };
};
