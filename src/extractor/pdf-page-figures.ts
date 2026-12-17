/** The block images of ONE page: whether they are read at all, and how their bytes are recovered. A QR code is published
 *  as the picture it is, like any image: QR codes are not decoded, and no shape or colour pre-filter tells a QR code
 *  from the many pictures that are black and white too. Nothing is added after the picture.
 *  Also walks the IR tree (every container block) to register the images placed inside containers.
 *  NOT here: where an image sits in the reading order (`page-plan/pdf-image-anchors.ts`), nor which images are page
 *  furniture, which the caller decides. */

import { sha256Hex } from "doc-ir/internal";

import type { IRBlock } from "doc-ir";
import { count, type ExtractionCost } from "./extraction-cost";
import { imagePixelWidth } from "doc-ir/internal";
import type { EmbeddedImageReader } from "./pdf-embedded-images";
import { coverCrop, coverTextsOf, encodeWindow, type EncodeBudget, type PictureCrop } from "../images";
import type { PdfImageData } from "./pdf-images";
import type { RawImage } from "doc-ir/internal";
import type { ImageStore } from "./pdf-image-store";
import type { ImageCandidate, LostPlace } from "../model";
import type { PdfSourcePage } from "./pdf-source";
import type { PageVectorFigure } from "../figures";
import type { BlockImage } from "../images";
import { pictureAlignment } from "../paragraphs";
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

/** Our pixels as a PNG; `undefined` when the format is unwritable. */
export function encodePixels(pixels: PdfImageData): Uint8Array | undefined {
  const samples = pixels.data instanceof Uint8Array ? pixels.data : Uint8Array.from(pixels.data);
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  return pixels.format === "gray-1"
    ? encodePng(pixels.width, pixels.height, "gray-1", samples)
    : encodePngDeflate(pixels.width, pixels.height, channels, samples);
}

export const findPageFigures = (
  store: ImageStore,
  cost: ExtractionCost,
  page: {
    source: PdfSourcePage | undefined;
    blockImages: readonly BlockImage[];
    readEmbedded: EmbeddedImageReader | undefined;
    /** The document's budget for the pictures we encode ourselves (`pdf-image-window.ts#encodeWindow`). */
    encodeBudget: EncodeBudget;
    /** The page's vector figures (`pdf-vector-figures.ts`): each a picture, its words as alternative text. */
    vectorFigures?: readonly PageVectorFigure[] | undefined;
    /** The document's body text area (`paragraphs/body-text-area.ts`): what a picture alone on its line is aligned in
     *  (`paragraphs/picture-alignment.ts`). Absent, no picture is aligned. */
    bodyTextArea?: { left: number; right: number } | undefined;
  },
): PageFigures => {
  const { source: sourcePage, blockImages, readEmbedded, encodeBudget, bodyTextArea } = page;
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
  const collectDocumentImage = (
    imageBytes: Uint8Array,
    mimeType: string,
    widthPt: number,
    { alt = "", align }: { alt?: string; align?: Extract<IRBlock, { kind: "image" }>["align"] } = {},
  ): IRBlock => {
    const sha256 = sha256Hex(imageBytes);
    const ref = { sha256, mimeType, widthPt, ...readPixelWidth(imageBytes) };
    const block: IRBlock = {
      kind: "image",
      ref,
      ...(alt === "" ? {} : { alt }),
      ...(align === undefined ? {} : { align }),
    };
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
  const encodeOurPixels = (
    name: string,
    crop?: PictureCrop,
  ): { bytes: Uint8Array; mimeType: string } | "over-budget" | undefined => {
    const whole = sourcePage?.readImage(name);
    if (whole === undefined) return undefined;
    // The window the page shows, ONCE per picture and window, under the document's budget (`pdf-image-window.ts`).
    const png = encodeWindow(whole, crop, "png-deflate", encodePixels, encodeBudget);
    if (png === undefined || png === "over-budget") return png;
    return { bytes: png, mimeType: "image/png" };
  };

  const lostPlacements: { slow: number; unreadable: number; places: LostPlace[] } = {
    slow: 0,
    unreadable: 0,
    places: [],
  };
  // The page's text runs as the cover families read them, once per page (`images/cover-crop.ts`).
  let pageTexts: ReturnType<typeof coverTextsOf> | undefined;
  const coverTexts = (): ReturnType<typeof coverTextsOf> =>
    (pageTexts ??= sourcePage === undefined ? [] : coverTextsOf(sourcePage));
  /** Called only for a placed image. */
  const readBlockImage = (blockImage: BlockImage, order: number): IRBlock[] | undefined => {
    // A picture its clip cuts is re-encoded from its pixels, its own bytes holding what the page hides (07/12/2026); so
    // is a cover whose plain band under the title a family cuts away (16/12/2026, `images/cover-crop.ts`).
    const coverWindow =
      sourcePage === undefined ? undefined : coverCrop(blockImage, sourcePage, coverTexts(), encodeBudget);
    const crop = blockImage.crop ?? coverWindow;
    const image =
      crop === undefined
        ? (readEmbedded?.(blockImage.ref) ?? encodeOurPixels(blockImage.name))
        : encodeOurPixels(blockImage.name, crop);
    if (image === undefined || image === "over-budget") {
      lostPlacements[sourcePage?.findImageFailure(blockImage.name) ?? "unreadable"] += 1;
      // The PDF object names the picture best: unique in the file, and what a probe takes. The fallback, for a picture
      // the detector kept without one, is its ORDER on the page, composed here: the resource name is written by the file,
      // so it is client content and never goes in a notice. `bytes` when the boundary has no reason to give: the shape
      // was ours to read and the reading failed, which is exactly what that word means.
      lostPlacements.places.push({
        id: blockImage.ref.length > 0 ? blockImage.ref : `#${String(order + 1)}`,
        why: image === "over-budget" ? "too-large" : (sourcePage?.findImageRefusal(blockImage.name) ?? "bytes"),
      });
      return undefined;
    }
    count(cost, "imagesRead");
    // Where a picture alone on its line stands (`paragraphs/picture-alignment.ts`); a cut or turned one is not measured.
    const align =
      sourcePage === undefined || crop !== undefined || blockImage.turned === true
        ? undefined
        : pictureAlignment(blockImage, {
            texts: coverTexts(),
            pictures: [...blockImages, ...(page.vectorFigures ?? []).map(({ box }) => box)],
            area: bodyTextArea,
            width: sourcePage.width,
          });
    // The drawn width of the window a cover keeps (a clip's window is already in `drawnWidth`).
    const drawnWidth = blockImage.drawnWidth * (coverWindow === undefined ? 1 : coverWindow.right - coverWindow.left);
    return [collectDocumentImage(image.bytes, image.mimeType, drawnWidth, { align })];
  };
  // A picture a vector figure draws with its pixels is published inside that figure, not beside it.
  const isDrawnByFigure = (blockImage: BlockImage): boolean =>
    (page.vectorFigures ?? []).some(({ box, drawnPictures }) => {
      const x = (blockImage.xMin + blockImage.xMax) / 2;
      const y = (blockImage.yMin + blockImage.yMax) / 2;
      return drawnPictures.has(blockImage.name) && x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax;
    });
  // Which images a rendered table takes is decided in `renderPageTables`: only it knows which tables render.
  const imageCandidates: ImageCandidate[] = blockImages.flatMap((blockImage, order) =>
    isDrawnByFigure(blockImage)
      ? []
      : [
          {
            top: blockImage.yMax,
            bottom: blockImage.yMin,
            xMin: blockImage.xMin,
            xMax: blockImage.xMax,
            read: () => readBlockImage(blockImage, order),
          },
        ],
  );

  // A vector figure is drawn by us: its SVG cannot fail to read, and its words travel as its alternative text.
  const figureCandidates: ImageCandidate[] = (page.vectorFigures ?? []).map((figure) => ({
    top: figure.box.yMax,
    bottom: figure.box.yMin,
    xMin: figure.box.xMin,
    xMax: figure.box.xMax,
    read: () => [
      collectDocumentImage(new TextEncoder().encode(figure.svg), "image/svg+xml", figure.box.xMax - figure.box.xMin, {
        alt: figure.words,
      }),
    ],
  }));

  return {
    candidates: [...imageCandidates, ...figureCandidates],
    place: placeDocumentImages,
    lost: () => ({ ...lostPlacements, places: [...lostPlacements.places] }),
  };
};
