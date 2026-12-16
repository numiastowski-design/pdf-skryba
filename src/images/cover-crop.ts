/** A COVER'S PLAIN BAND, CUT AWAY: a picture placed over the whole page, plain from one edge where the page writes its
 *  title, is published without that band (the owner's word, 16/12/2026: on `04-nserc` p1 the published title was
 *  followed by a large blank, the top half of the cover's picture).
 *  Decides: nothing of its own. Measures the facts of a cover (its placement, the text over it, the share of it plain
 *  from each edge) and turns the edges a family cuts into a window (`PictureCrop`).
 *  NOT here: the families' conditions (`./families/`), cutting and encoding the pixels (`./pdf-image-window.ts`), the
 *  reading of the picture (`extractor/pdf-page-figures.ts`, which calls this).
 *  Bounded: the pixels are read only for a placement a family considers (a picture over the page with text over it);
 *  each edge is scanned row by row (or column by column) up to its first non-plain line, ONCE per picture whatever its
 *  placements, and charged to the document's encoding budget. */

import type { PdfImageData } from "../extractor/pdf-images";
import type { PdfSourcePage } from "../extractor/pdf-source";
import {
  COVER_EDGES,
  coverEdgesOf,
  isCoverPlacement,
  type CoverEdge,
  type CoverPlacementFacts,
  type ShareBox,
} from "./families";
import type { BlockImage } from "./pdf-page-images";
import type { EncodeBudget, PictureCrop } from "./pdf-image-window";

/** A row (or column) is plain when at least this share of its pixels lies within `PLAIN_TOLERANCE` of the band's
 *  colour, on every channel. Starting values to calibrate (survey of 16/12/2026): NSERC p1's white band is plain; the
 *  faint watermark waves of 16-etude p1 are not. */
const PLAIN_SHARE = 0.995;
const PLAIN_TOLERANCE = 12;
/** The band's colour is the median of this many lines from the edge. */
const COLOUR_LINES = 4;

interface Box {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** A text run of the page as a box, in page space; `turned` when its box is not its extent. */
export interface CoverText extends Box {
  readonly turned: boolean;
}

/** A picture's placement on its page: its box, the page's area, the page's text runs. */
export interface CoverPlacement {
  readonly box: Box;
  readonly pageArea: number;
  readonly texts: readonly CoverText[];
}

/** The walk of the lines from one edge: how many lines, how many pixels each, and where the `line`-th row or column's
 *  `index`-th pixel starts in the data. */
function edgeWalk(
  pixels: PdfImageData,
  edge: CoverEdge,
): { lines: number; length: number; at: (line: number, index: number) => number } {
  const { width, height } = pixels;
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  switch (edge) {
    case "top":
      return { lines: height, length: width, at: (line, index) => (line * width + index) * channels };
    case "bottom":
      return { lines: height, length: width, at: (line, index) => ((height - 1 - line) * width + index) * channels };
    case "left":
      return { lines: width, length: height, at: (line, index) => (index * width + line) * channels };
    case "right":
      return { lines: width, length: height, at: (line, index) => (index * width + width - 1 - line) * channels };
    default: {
      edge satisfies never;
      return { lines: 0, length: 0, at: () => 0 };
    }
  }
}

/** The median of each channel over the first `COLOUR_LINES` lines from the edge, by histogram (linear). */
function bandColour(pixels: PdfImageData, walk: ReturnType<typeof edgeWalk>, channels: number): number[] {
  const histograms = Array.from({ length: channels }, () => new Uint32Array(256));
  const lines = Math.min(COLOUR_LINES, walk.lines);
  for (let line = 0; line < lines; line += 1)
    for (let index = 0; index < walk.length; index += 1) {
      const at = walk.at(line, index);
      for (let channel = 0; channel < channels; channel += 1)
        histograms[channel]![pixels.data[at + channel]! & 255]! += 1;
    }
  const half = (lines * walk.length) / 2;
  return histograms.map((histogram) => {
    let seen = 0;
    for (let value = 0; value < 256; value += 1) {
      seen += histogram[value]!;
      if (seen >= half) return value;
    }
    return 255;
  });
}

/** The share of the picture plain from `edge`: its rows (top, bottom) or columns (left, right) from that edge, each
 *  plain (`PLAIN_SHARE` of its pixels within `PLAIN_TOLERANCE` of the band's colour), up to the first that is not.
 *  0 for a 1-bit picture (its bits are packed by row: it is never cut) or pixels shorter than the picture. */
export function plainShareFrom(pixels: PdfImageData, edge: CoverEdge): number {
  if (pixels.format === "gray-1") return 0;
  const channels = pixels.format === "rgb-24" ? 3 : 4;
  if (pixels.width <= 0 || pixels.height <= 0 || pixels.data.length < pixels.width * pixels.height * channels) return 0;
  const walk = edgeWalk(pixels, edge);
  const colour = bandColour(pixels, walk, channels);
  const allowedOff = walk.length - Math.ceil(PLAIN_SHARE * walk.length);
  let line = 0;
  for (; line < walk.lines; line += 1) {
    let off = 0;
    for (let index = 0; index < walk.length && off <= allowedOff; index += 1) {
      const at = walk.at(line, index);
      for (let channel = 0; channel < channels; channel += 1)
        if (Math.abs((pixels.data[at + channel]! & 255) - colour[channel]!) > PLAIN_TOLERANCE) {
          off += 1;
          break;
        }
    }
    if (off > allowedOff) break;
  }
  return line / walk.lines;
}

const clampShare = (value: number): number => Math.min(1, Math.max(0, value));
const overlaps = (text: Box, box: Box): boolean =>
  text.xMin < box.xMax && text.xMax > box.xMin && text.yMin < box.yMax && text.yMax > box.yMin;

/** The placement's facts: its coverage, and the text runs over the picture as shares of it (row 0 at the top). */
function placementFactsOf(placement: CoverPlacement): CoverPlacementFacts {
  const { box } = placement;
  const widthPt = box.xMax - box.xMin;
  const heightPt = box.yMax - box.yMin;
  const whole: ShareBox = { left: 0, right: 1, top: 0, bottom: 1 };
  const texts = placement.texts
    .filter((text) => overlaps(text, box))
    .map((text): ShareBox =>
      text.turned
        ? whole
        : {
            left: clampShare((text.xMin - box.xMin) / widthPt),
            right: clampShare((text.xMax - box.xMin) / widthPt),
            top: clampShare((box.yMax - text.yMax) / heightPt),
            bottom: clampShare((box.yMax - text.yMin) / heightPt),
          },
    );
  const coverage = placement.pageArea > 0 ? (widthPt * heightPt) / placement.pageArea : 0;
  return { coverage, texts, widthPt, heightPt };
}

/** The plain shares of each picture's pixel data, measured once (review of 16/12/2026: a picture placed many times was
 *  scanned again at each placement). Keyed on the DATA: the reader hands a new wrapper on every read
 *  (`extractor/pdf-images.ts#readImageObject`), around the store's one array (counter-review of 16/12/2026). Weak: they go
 *  with the document's cache entry. `undefined`: over the budget, never scanned. */
const plainByPixels = new WeakMap<object, Readonly<Record<CoverEdge, number>> | undefined>();

/** The share plain from each edge, measured ONCE per pixel object and charged once to `budget` (its bytes, what the
 *  scans walk); a picture plain all over (an edge plain to the end) stops the scans there, the others counted 0. */
function plainSharesOf(pixels: PdfImageData, budget: EncodeBudget): Readonly<Record<CoverEdge, number>> | undefined {
  if (plainByPixels.has(pixels.data)) return plainByPixels.get(pixels.data);
  let shares: Record<CoverEdge, number> | undefined;
  if (pixels.data.length <= budget.left) {
    budget.left -= pixels.data.length;
    shares = { top: 0, bottom: 0, left: 0, right: 0 };
    for (const edge of COVER_EDGES) {
      shares[edge] = plainShareFrom(pixels, edge);
      if (shares[edge] >= 1) break;
    }
  }
  plainByPixels.set(pixels.data, shares);
  return shares;
}

/** The window of the picture a cover family keeps, or `undefined` when none holds. `readPixels` is called only for a
 *  placement a family considers; the scans are charged to `budget`, the document's budget of the pictures we encode. */
export function coverCropOf(
  placement: CoverPlacement,
  readPixels: () => PdfImageData | undefined,
  budget: EncodeBudget,
): PictureCrop | undefined {
  const facts = placementFactsOf(placement);
  if (!isCoverPlacement(facts)) return undefined;
  const pixels = readPixels();
  if (pixels === undefined) return undefined;
  const plain = plainSharesOf(pixels, budget);
  if (plain === undefined) return undefined;
  const edges = coverEdgesOf({ ...facts, plain });
  if (edges.length === 0) return undefined;
  const cut = (edge: CoverEdge): number => (edges.includes(edge) ? plain[edge] : 0);
  const window = { left: cut("left"), right: 1 - cut("right"), top: cut("top"), bottom: 1 - cut("bottom") };
  // Each edge measures against its own colour: two opposite bands may overlap (review of 16/12/2026), and an inverted
  // window has no pixel. Nothing is cut then.
  return window.left < window.right && window.top < window.bottom ? window : undefined;
}

/** The page's text runs as boxes, for `coverCrop`: read once per page by the caller. */
export const coverTextsOf = (page: PdfSourcePage): readonly CoverText[] =>
  page.runs
    .filter((run) => run.text.trim() !== "")
    .map((run) => ({
      xMin: run.x,
      xMax: run.x + run.width,
      yMin: run.y,
      yMax: run.y + run.height,
      turned: run.isRotated,
    }));

/** The window of a page's block picture a cover family keeps: never for a picture its clip already cuts, nor for a
 *  turned one (its pixels' rows are not the page's). `texts`: the page's runs (`coverTextsOf`). */
export function coverCrop(
  image: BlockImage,
  page: PdfSourcePage,
  texts: readonly CoverText[],
  budget: EncodeBudget,
): PictureCrop | undefined {
  if (image.crop !== undefined || image.turned === true) return undefined;
  return coverCropOf(
    { box: image, pageArea: page.width * page.height, texts },
    () => page.readImage(image.name),
    budget,
  );
}
