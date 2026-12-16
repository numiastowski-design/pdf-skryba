/** THE IMAGES' VERDICTS ON A PAGE'S PICTURES, as the table detector's page walk found them: whether the page is a scan
 *  whose text is an invisible layer (`isOcrLayerPage`), and whether a picture is a marker in a text line, encoded here
 *  under the document's budget, or a block read later by its PDF object (`sortTextPageImages`, `sortBarePageImages`).
 *  Moved out of `tables/detect/pdf-table-detector.ts` on 11/12/2026 (lot 5 of the settings made data): the detector
 *  measures, the images decide, with their own thresholds (`./rules.ts`). Called at the same place, in the same order:
 *  pages ascending, pictures in the order of the walk, so the encoding budget is spent as before.
 *  NOT here: the walk over the operators (`tables/detect/page-walk.ts#walkPage`), the page's body size (the
 *  detector's measure), where a picture goes on the page (`./tagged-images.ts`, `page-plan/`).
 *  Written limit (16/12/2026): a picture painted, then hidden by an opaque fill painted over it, is published. 06-homes-
 *  england p1 paints its skyline strip (Image9, 92 pt high), then the cover's teal rectangle over the whole page, then
 *  the skyline again (Image17): the strip shows twice. The walk does not compare a picture with the fills painted after
 *  it (`extractor/glyph-covers.ts` does so for glyphs only). */
import type { PictureRefusal } from "doc-ir";
import { encodePng } from "doc-ir/internal";

import type { PdfSourcePage, PdfTextRun } from "../extractor/pdf-source";
import { computeLineMiddle } from "../layout";
import type { LostPlace } from "../model";
import { encodeWindow, type EncodeBudget, type PictureCrop, createEncodeBudget } from "./pdf-image-window";
import { FULL_PAGE_IMAGE_COVERAGE, INLINE_IMAGE_MAX_HEIGHT_RATIO } from "./rules";

/** A painted image, identified by its resource name and its footprint in page coordinates, as the page walk
 *  finds it (`tables/detect/page-walk.ts#walkPage`). */
export interface PlacedImage {
  name: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** The drawn length of the image's OWN horizontal edge, in points: the unit square's x axis through the CTM,
   *  `hypot(a, b)` (an image is painted in the unit square, ISO 32000-1 §8.9.4). Equals `xMax - xMin` for an upright
   *  image; for a quarter-turned one the box width is its drawn HEIGHT, while the published bytes are never rotated. */
  drawnWidth: number;
  /** Painted inside an `/Artifact` marked-content sequence — see `tables/detect/page-walk.ts#walkPage`. */
  isArtifact: boolean;
  /** The window its clip cuts in it, when it cuts one (`tables/detect/picture-crop.ts`): the box above is already that window. */
  crop?: PictureCrop;
  /** Its pixels' axes are not the page's, row 0 at the top (a turned or flipped matrix): its rows and columns do not map
   *  to the page's edges (`./cover-crop.ts`). */
  turned?: true;
}

/**
 * The PIXELS of a page image, encoded as PNG. Returns `undefined` as soon as anything is missing — absent object,
 * unhandled pixel format, inconsistent dimensions: a half-read image would be published as an image, hence "plausible and
 * wrong". The reading of the image XObject lives in `extractor/pdf-images.ts`; only the encoding is here.
 */
function encodeImageObject(
  page: PdfSourcePage,
  box: PlacedImage,
  budget: EncodeBudget,
): Uint8Array | "over-budget" | undefined {
  const whole = page.readImage(box.name);
  if (whole === undefined) return undefined;
  // ONCE per picture and window, under the document's budget (`pdf-image-window.ts#encodeWindow`): a marker drawn 10 pt
  // tall may hold 25 Mpx, re-encoded at every placement before 07/12/2026.
  return encodeWindow(
    whole,
    box.crop,
    "png",
    (image) => encodePng(image.width, image.height, image.format, image.data),
    budget,
  );
}

/** An image placed INSIDE a text line, ready to be published. */
export interface InlineImage {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  png: Uint8Array;
  /** Its order among the page's pictures, from 0: what names it when it is lost (`LostPlace.id`). */
  order: number;
}

/** A large image of the page: its footprint and the number of its PDF object. */
export interface BlockImage {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  ref: string;
  /** The resource name on ITS page, to re-read its pixels (`PdfSourcePage.readImage`) when the embedded-image reader
   *  cannot copy its stream. */
  name: string;
  /** See `PlacedImage.drawnWidth`. */
  drawnWidth: number;
  /** See `PlacedImage.isArtifact`. */
  isArtifact: boolean;
  /** See `PlacedImage.crop`. */
  crop?: PictureCrop;
  /** See `PlacedImage.turned`. */
  turned?: true;
}

/** The image signals of the document, filled page by page. */
export interface ImageSignals {
  /** The images the SIZE OF A CHARACTER, already encoded as PNG, with their footprint: the markers placed within a
   *  text line. */
  inlineImagesByPage: Map<number, InlineImage[]>;
  /** The large images of each page, read later by their PDF object. */
  blockImagesByPage: Map<number, BlockImage[]>;
  /** The large images with no object, counted by cause and named by their order on the page. */
  droppedImagesByPage: Map<number, { slow: number; unreadable: number; places: LostPlace[] }>;
  /** The budget of the markers we encode ourselves, for the whole document. Apart from the one of the large pictures
   *  (`pdf.ts`), read later: each phase is bounded by `MAX_DOCUMENT_BYTES`. */
  encodeBudget: EncodeBudget;
}

/** A large image of the page, without its object: counted as dropped, by cause, and named by its ORDER among the page's
 *  pictures — this is the very case where our reader gave no object (`findImageReference`), so there is no object number to give,
 *  and the resource name is written by the file (document content, never in a notice). The cause comes from the
 *  boundary, which read the dictionary. */
function recordDroppedImage(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  box: PlacedImage,
  order: number,
  why: PictureRefusal | undefined = undefined,
): void {
  const dropped = images.droppedImagesByPage.get(pageIndex) ?? { slow: 0, unreadable: 0, places: [] };
  dropped[page.findImageFailure(box.name) ?? "unreadable"] += 1;
  dropped.places.push({ id: `#${String(order + 1)}`, why: why ?? page.findImageRefusal(box.name) ?? "bytes" });
  images.droppedImagesByPage.set(pageIndex, dropped);
}

/** A large image with its PDF object: its footprint, its object and its resource name. */
function blockImageOf(box: PlacedImage, ref: string): BlockImage {
  return {
    xMin: box.xMin,
    xMax: box.xMax,
    yMin: box.yMin,
    yMax: box.yMax,
    ref,
    name: box.name,
    drawnWidth: box.drawnWidth,
    isArtifact: box.isArtifact,
    ...(box.crop === undefined ? {} : { crop: box.crop }),
    ...(box.turned === true ? { turned: true } : {}),
  };
}

/** The SAME image object painted again on the SAME box: one picture shows, one is published (`06-sshrcs` p34, Word paints
 *  its survey icon twice, 14/12/2026). Same resource name, and every edge within `REPAINT_TOLERANCE` points. */
const REPAINT_TOLERANCE = 0.01;
/** A picture's footprint on the page. */
type Footprint = Pick<InlineImage, "xMin" | "xMax" | "yMin" | "yMax">;
const isSameBox = (earlier: Footprint, box: Footprint): boolean =>
  Math.abs(earlier.xMin - box.xMin) <= REPAINT_TOLERANCE &&
  Math.abs(earlier.xMax - box.xMax) <= REPAINT_TOLERANCE &&
  Math.abs(earlier.yMin - box.yMin) <= REPAINT_TOLERANCE &&
  Math.abs(earlier.yMax - box.yMax) <= REPAINT_TOLERANCE;
const isRepaint = (earlier: PlacedImage, box: PlacedImage): boolean =>
  earlier.name === box.name && isSameBox(earlier, box);

/** The SAME PIXELS from two objects on the same box: one marker shows (`06-sshrcs` p59, Word paints its money bag from two
 *  objects, 16/12/2026). Without this, a table cell would count the copy it cannot place as a lost picture
 *  (`tables/render/cell-markers.ts`). Compared once the boxes coincide, on the encoded bytes. */
const isMarkerRepaint = (earlier: InlineImage, box: Footprint, png: Uint8Array): boolean =>
  isSameBox(earlier, box) && earlier.png.length === png.length && earlier.png.every((byte, at) => byte === png[at]);

/** Whether a word of the page stands to the picture's right on its line: the only place the marker rule
 *  (`extractor/pdf-page-markers.ts`) puts a marker, before the first such word. A picture of a marker's height that no
 *  word follows is placed nowhere: it is a block (16/12/2026, 14-policing p68's form strip, 375 x 17 pt; the footer logos
 *  of 16-exactitude p1; 02-jvmalin p1's logo under a cover title of 30 pt). */
const isFollowedByWord = (runs: readonly PdfTextRun[], box: Footprint): boolean =>
  runs.some((run) => {
    const middle = computeLineMiddle(run);
    return run.text.trim().length > 0 && run.x >= box.xMax && middle >= box.yMin && middle <= box.yMax;
  });

/** A RULE DRAWN AS A PICTURE: its pixel rows (or its columns) take at most `RULE_LINE_KINDS` values, a band and its
 *  margin. It carries nothing a rule drawn as a stroke does not, and such a rule is no picture of the page; so it stays
 *  unpublished when no word follows it (16/12/2026). Measured that day on the pictures of a marker's height that no word
 *  follows (pixels of the picture, its soft mask apart): the rules, 06-sshrcs' stripes under its headings, 2 kinds of
 *  rows (886 x 25 pixels: white, one band of three colours) or 2 kinds of columns (368 x 3); the pictures with content
 *  (14-policing p68's form strip, the logos of 16-exactitude p1, 02-jvmalin p1, 04-nserc p1, 55-PA p1 and p26, the
 *  footer of 47-GrandSoissons), 21 kinds of rows and 24 of columns at the fewest. Exact equality: a JPEG's noise makes no rule,
 *  and the picture is published (bias « we publish »). A 1-bit picture is read by its rows only. */
const RULE_LINE_KINDS = 2;

/** How many distinct lines among `count` lines of `length` samples each (`sample(line, index)`), counted up to one more
 *  than `RULE_LINE_KINDS`. */
function lineKinds(count: number, length: number, sample: (line: number, index: number) => number | undefined): number {
  const kinds: number[] = [];
  const same = (line: number, known: number): boolean => {
    for (let index = 0; index < length; index += 1) if (sample(line, index) !== sample(known, index)) return false;
    return true;
  };
  for (let line = 0; line < count && kinds.length <= RULE_LINE_KINDS; line += 1)
    if (!kinds.some((known) => same(line, known))) kinds.push(line);
  return kinds.length;
}

/** Is the page's picture a rule drawn as a picture (see `RULE_LINE_KINDS`)? `false` when its pixels cannot be read. */
function isRulePicture(page: PdfSourcePage, box: PlacedImage): boolean {
  const pixels = page.readImage(box.name);
  if (pixels === undefined || pixels.width === 0 || pixels.height === 0) return false;
  const { width, height, data } = pixels;
  if (pixels.format === "gray-1") {
    const bytes = Math.ceil(width / 8);
    return lineKinds(height, bytes, (line, index) => data[line * bytes + index]) <= RULE_LINE_KINDS;
  }
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  const row = width * channels;
  const byRow = (line: number, index: number): number | undefined => data[line * row + index];
  const byColumn = (column: number, index: number): number | undefined =>
    data[Math.floor(index / channels) * row + column * channels + (index % channels)];
  return (
    lineKinds(height, row, byRow) <= RULE_LINE_KINDS || lineKinds(width, height * channels, byColumn) <= RULE_LINE_KINDS
  );
}

/** The page's pictures, sorted by their drawn height: a marker in a line up to `maxInlineHeight` points with a word after it on its line (the images'
 *  `INLINE_IMAGE_MAX_HEIGHT_RATIO` times the body size, encoded here; 0: none), a block above it (read later by its PDF object, `pdf-embedded-images`; one with no object is counted as dropped, by cause). */
function classifyImages(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  imageBoxes: readonly PlacedImage[],
  maxInlineHeight: number,
): void {
  const inlineImages: InlineImage[] = [];
  const blockImages: BlockImage[] = [];
  for (const [order, box] of imageBoxes.entries()) {
    if (imageBoxes.slice(0, order).some((earlier) => isRepaint(earlier, box))) continue;
    const isMarkerHeight = box.yMax - box.yMin <= maxInlineHeight;
    const isAlone = isMarkerHeight && !isFollowedByWord(page.runs, box);
    // A rule drawn as a picture, alone on its line, is no picture of the page: unpublished, as before 16/12/2026.
    if (isAlone && isRulePicture(page, box)) continue;
    if (!isMarkerHeight || isAlone) {
      // A BLOCK, NOT A MARKER: read from the PDF structure by its object (`pdf-embedded-images`), never re-encoded here.
      const ref = page.findImageReference(box.name);
      if (ref === undefined) recordDroppedImage(images, pageIndex, page, box, order);
      else blockImages.push(blockImageOf(box, ref));
      continue;
    }
    const png = encodeImageObject(page, box, images.encodeBudget);
    if (png === "over-budget") recordDroppedImage(images, pageIndex, page, box, order, "too-large");
    else if (png !== undefined && !inlineImages.some((earlier) => isMarkerRepaint(earlier, box, png)))
      inlineImages.push({ xMin: box.xMin, xMax: box.xMax, yMin: box.yMin, yMax: box.yMax, png, order });
  }
  if (inlineImages.length > 0) images.inlineImagesByPage.set(pageIndex, inlineImages);
  if (blockImages.length > 0) images.blockImagesByPage.set(pageIndex, blockImages);
}

/** The image signals of a document, empty, with its own encoding budget. */
export const createImageSignals = (): ImageSignals => ({
  inlineImagesByPage: new Map(),
  blockImagesByPage: new Map(),
  droppedImagesByPage: new Map(),
  encodeBudget: createEncodeBudget(),
});

/** What the page walk counted that says « scan »: the text operators shown and not shown, and the largest share of the
 *  page one image covers. */
export interface PageScanMeasures {
  readonly visibleTextOps: number;
  readonly invisibleTextOps: number;
  readonly maxImageCoverage: number;
}

/** A scan whose text is an invisible OCR layer: text drawn, none of it shown, over one image covering the page. */
export const isOcrLayerPage = (scan: PageScanMeasures): boolean =>
  scan.invisibleTextOps > 0 && scan.visibleTextOps === 0 && scan.maxImageCoverage >= FULL_PAGE_IMAGE_COVERAGE;

/** The pictures of a page with text, against its body size: no body size, nothing is sorted. */
export function sortTextPageImages(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  imageBoxes: readonly PlacedImage[],
  bodySize: number | undefined,
): void {
  if (bodySize !== undefined && bodySize > 0)
    classifyImages(images, pageIndex, page, imageBoxes, INLINE_IMAGE_MAX_HEIGHT_RATIO * bodySize);
}

/** The pictures of a page with no text: EVERY picture is a block, however small — a marker is placed before a word of
 *  its line and this page has none. */
export function sortBarePageImages(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  imageBoxes: readonly PlacedImage[],
): void {
  classifyImages(images, pageIndex, page, imageBoxes, 0);
}
