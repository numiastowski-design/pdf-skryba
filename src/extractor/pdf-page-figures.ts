/** The block images of ONE page: whether they are read at all, and how their bytes are recovered. A QR code is published
 *  as the picture it is, like any image: QR codes are not decoded, and no shape or colour pre-filter tells a QR code
 *  from the many pictures that are black and white too. Nothing is added after the picture.
 *  Also walks the IR tree (every container block) to register the images placed inside containers.
 *  NOT here: where an image sits in the reading order (`extractor/pdf-image-anchors.ts`), nor which images are page
 *  furniture, which the caller decides. */

import { sha256Hex } from "doc-ir/internal";

import type { IRBlock } from "doc-ir";
import { count, type ExtractionCost } from "./extraction-cost";
import { imagePixelWidth } from "doc-ir/internal";
import type { EmbeddedImageReader } from "./pdf-embedded-images";
import { cropPixels, type PictureCrop } from "./pdf-image-window";
import type { PdfImageData } from "./pdf-images";
import type { RawImage } from "doc-ir/internal";
import type { ImageStore } from "./pdf-image-store";
import type { ImageCandidate, LostPlace } from "./pdf-model";
import type { PdfSourcePage } from "./pdf-source";
import type { BlockImage } from "./pdf-table-detector";
import { encodePng, encodePngDeflate } from "doc-ir/internal";

export interface PageFigures {
  /** The large images of the page, not read yet. */
  candidates: ImageCandidate[];
  /** Keeps for publication the images of the blocks retained. */
  place: (blocks: readonly IRBlock[]) => void;
  /** The placements lost so far on this page: read for good by neither reader, by cause — and NAMED, each by the PDF
   *  object it is (`id`) and by WHY it was refused (`why`), so a count can be checked by eye. */
  lost: () => { slow: number; unreadable: number; places: readonly LostPlace[] };
}

/** The block lists nested in a block that `placeDocumentImages` walks: every IR block kind that holds child blocks —
 *  the cells of a table and of columns, the items of a list, the blocks of a footnote, of a section and of each tab. */
function nestedBlockListsOf(block: IRBlock): readonly (readonly IRBlock[])[] {
  switch (block.kind) {
    case "table":
      return block.rows.flatMap((row) => row.cells.map((cell) => cell.blocks));
    case "columns":
      return block.cells;
    case "list":
      return block.items;
    case "footnote":
    case "section":
      return [block.blocks];
    case "tabs":
      return block.tabs.map((tab) => tab.blocks);
    case "heading":
    case "paragraph":
    case "image":
    case "chart":
    case "equation":
    case "toc":
    case "diagramText":
      return [];
    default: {
      block satisfies never;
      return [];
    }
  }
}

/** The PNG of a picture's pixels, by the pixel object itself (`encodeOurPixels`). Weak: it goes with the document's
 *  cache entry. */
const pngByPixels = new WeakMap<object, { png: { bytes: Uint8Array; mimeType: string } | undefined }>();

/** Our pixels as a PNG; `undefined` when the format is unwritable. */
function encodePixels(pixels: PdfImageData): { bytes: Uint8Array; mimeType: string } | undefined {
  const samples = pixels.data instanceof Uint8Array ? pixels.data : Uint8Array.from(pixels.data);
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  const encoded =
    pixels.format === "gray-1"
      ? encodePng(pixels.width, pixels.height, "gray-1", samples)
      : encodePngDeflate(pixels.width, pixels.height, channels, samples);
  return encoded === undefined ? undefined : { bytes: encoded, mimeType: "image/png" };
}

export const findPageFigures = (
  store: ImageStore,
  cost: ExtractionCost,
  page: {
    source: PdfSourcePage | undefined;
    blockImages: readonly BlockImage[];
    readEmbedded: EmbeddedImageReader | undefined;
  },
): PageFigures => {
  const { source: sourcePage, blockImages, readEmbedded } = page;
  // No `selfDescribed`: a screenshot or a diagram of the document, not a fill we made.
  // Registered only once PLACED — in the flow or in a table cell. Only referenced images become attachments, but the
  // publisher's application counts EVERY registered image, so an image kept out of every block must not be one.
  const documentImages = new Map<IRBlock, RawImage>();
  // THE WIDTH IS THE ONE THE PAGE DRAWS, per block and not per file: the same object painted twice at two sizes keeps
  // one attachment (sha256) and two widths. The file's pixel width is NOT it — shown at its pixel width, a wide footer
  // band drawn narrow would scroll the published page sideways.
  // The file's own pixel width travels with the drawn one: the page never publishes an image wider than its pixels.
  const readPixelWidth = (imageBytes: Uint8Array): { pixelWidth?: number } => {
    const pixelWidth = imagePixelWidth(imageBytes);
    return pixelWidth !== undefined ? { pixelWidth } : {};
  };
  const collectDocumentImage = (imageBytes: Uint8Array, mimeType: string, widthPt: number): IRBlock => {
    const sha256 = sha256Hex(imageBytes);
    const block: IRBlock = { kind: "image", ref: { sha256, mimeType, widthPt, ...readPixelWidth(imageBytes) } };
    documentImages.set(block, { sha256, bytes: imageBytes, mimeType });
    return block;
  };
  // Walks INTO containers: an image placed in a table cell is nested, and one left unregistered would be referenced but
  // never uploaded.
  const placeDocumentImages = (blocks: readonly IRBlock[]): void => {
    for (const block of blocks) {
      const raw = documentImages.get(block);
      if (raw !== undefined) store.keep(raw);
      for (const nested of nestedBlockListsOf(block)) placeDocumentImages(nested);
    }
  };

  /** 🔴 THE SECOND READING OF A PICTURE, AND IT IS NOT A COMFORT.
   *  `readEmbedded` gives the file's own stream, not re-encoded — the faithful path, tried first. But it abstains as
   *  soon as the bytes are not what the dictionary announces, and on every shape it cannot wrap: a JPEG that carries a
   *  soft mask, an UNCODED picture, CMYK, an indexed colour space, a `/Decode`, a TIFF predictor, a depth other than
   *  8 bits — and an ENCRYPTED PDF, whose stored bytes are unusable as such.
   *  Without this second reading, that abstention would cost a PUBLISHED picture: here the pixels our reader decodes
   *  (`pdf-source.ts#readImage`) are encoded as a PNG.
   *  `encodePngDeflate` and NOT `encodePng`: the second writes no filter and does not compress, several times larger.
   *  The pixels are re-encoded losslessly where the original was often a lossy JPEG, so the PNG stays larger than the
   *  original; compressing it lossily a second time would damage the picture.
   *  `gray-1` is the exception: PNG's bit order is already ours (MSB first, 1 = white, as DeviceGray) and a 1-bit
   *  picture is small, so it is copied without compression. An unwritable format publishes NOTHING, rather than
   *  channels read awry. */
  const encodeOurPixels = (name: string, crop?: PictureCrop): { bytes: Uint8Array; mimeType: string } | undefined => {
    const whole = sourcePage?.readImage(name);
    if (whole === undefined) return undefined;
    // The window the page shows (`pdf-image-window.ts`), memoised apart: the crop is the placement's, not the pixels'.
    const pixels = crop === undefined ? whole : (cropPixels(whole, crop) ?? whole);
    if (pixels !== whole) return encodePixels(pixels);
    // ONCE per pixel object: the document's cache hands back the SAME object for every placement of a picture, and
    // compressing it again at each placement would cost as much as the first time. The memo lives and dies with that
    // object, so it never outlives the cache entry.
    const memo = pngByPixels.get(pixels);
    if (memo !== undefined) return memo.png;
    const png = encodePixels(pixels);
    pngByPixels.set(pixels, { png });
    return png;
  };

  const lostPlacements: { slow: number; unreadable: number; places: LostPlace[] } = {
    slow: 0,
    unreadable: 0,
    places: [],
  };
  /** Called only for a placed image. */
  const readBlockImage = (blockImage: BlockImage, order: number): IRBlock[] | undefined => {
    // A picture its clip cuts is re-encoded from its pixels, its own bytes holding what the page hides (07/12/2026).
    const image =
      blockImage.crop === undefined
        ? (readEmbedded?.(blockImage.ref) ?? encodeOurPixels(blockImage.name))
        : encodeOurPixels(blockImage.name, blockImage.crop);
    if (image === undefined) {
      lostPlacements[sourcePage?.findImageFailure(blockImage.name) ?? "unreadable"] += 1;
      // The PDF object names the picture best: unique in the file, and what a probe takes. The fallback, for a picture
      // the detector kept without one, is its ORDER on the page, composed here: the resource name is written by the file,
      // so it is client content and never goes in a notice. `bytes` when the boundary has no reason to give: the shape
      // was ours to read and the reading failed, which is exactly what that word means.
      lostPlacements.places.push({
        id: blockImage.ref.length > 0 ? blockImage.ref : `#${String(order + 1)}`,
        why: sourcePage?.findImageRefusal(blockImage.name) ?? "bytes",
      });
      return undefined;
    }
    count(cost, "imagesRead");
    return [collectDocumentImage(image.bytes, image.mimeType, blockImage.drawnWidth)];
  };
  const imageCandidates: ImageCandidate[] = blockImages
    // Which images a rendered table takes is decided in `renderPageTables`: only it knows which tables render.
    .map((blockImage, order) => ({
      top: blockImage.yMax,
      bottom: blockImage.yMin,
      xMin: blockImage.xMin,
      xMax: blockImage.xMax,
      read: () => readBlockImage(blockImage, order),
    }));

  return {
    candidates: imageCandidates,
    place: placeDocumentImages,
    lost: () => ({ ...lostPlacements, places: [...lostPlacements.places] }),
  };
};
