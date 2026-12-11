/** What the small BITMAP markers of ONE page attach to: a character-sized picture the document puts in front of a label
 *  (the badges of a legend). They are the document's own pixels, copied as they are.
 *  NOT here: reading those pictures off the page (`tables/detect/page-walk.ts`) and encoding them (`images/pdf-page-images.ts`).
 *  No colour disc is published: a word on a coloured disc or panel is plain text like any other. Colour carries nothing a
 *  search can find, and turning a panel into a picture left its words only in the alt attribute. */

import type { ImageRef } from "doc-ir";
import { computeLineMiddle } from "../layout";
import type { ImageStore } from "./pdf-image-store";
import type { PositionedItem } from "../model";
import type { PdfTextRun } from "./pdf-source";
import type { InlineImage } from "../images";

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

/** What a page hands to the layout stages: the marker predicate. */
export interface PageMarkers {
  markerBefore: (item: PositionedItem) => ImageRef | undefined;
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
  const markerBefore = (item: PositionedItem): ImageRef | undefined => {
    if (inlineImages.length === 0 || item.text.trim().length === 0) return undefined;
    const middle = computeLineMiddle(item);
    const marker = inlineImages.find((image) => {
      if (middle < image.yMin || middle > image.yMax || item.x < image.xMax) return false;
      return !hasTextBetween(pageItems, image, item);
    });
    return marker === undefined ? undefined : store.collect(marker.png, PNG_MIME);
  };

  return { markerBefore };
};
