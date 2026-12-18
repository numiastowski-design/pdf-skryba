/** The shapes the PDF path passes around: a positioned item, the line it joins, the runs inside that line, the regions a
 *  page lays out, and what an extraction returns.
 *  NOT here: every decision taken ON these shapes (`extractor/pdf-*.ts`), nor the document model they end up in
 *  (`doc-ir`). */

import type { ImageRef, IRBlock } from "doc-ir";
import type { DocumentNotice, PdfTextUnreadReason, PictureRefusal } from "doc-ir";
import type { PdfTableDetection } from "../layout";
import type { RawImage } from "doc-ir/internal";
import type { ExtractionCost } from "../extractor/extraction-cost";
import type { Fragment } from "../layout";
import type { PdfDocumentFacts } from "./pdf-facts";
import type { PdfReferenceTextRun, PdfTextRun } from "../extractor/pdf-source";

/** The geometry-only view of a text run: what the layout rules (grids, gutters) read. */
export const toFragment = (r: PdfTextRun): Fragment => ({
  text: r.text,
  x: r.x,
  y: r.y,
  width: r.width,
  height: r.height,
});

export type PositionedItem = {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  /** The parts of `text` a link covers (`pdf-links.ts`). Absent on an item without a link. */
  links?: readonly PdfLinkSpan[];
  /** Italic, from the font (`pdf-source.ts#PdfTextRun.isItalic`). Absent on an item whose font said nothing. */
  isItalic?: boolean;
  /** Written in a turned direction (`pdf-source.ts#PdfTextRun.isRotated`): a line of its own in the page flow, never part
   *  of a horizontal line (`pdf-lines.ts#groupItemsIntoLines`). Absent on an item that says nothing: horizontal. */
  isRotated?: boolean;
  /** A running header or footer of the document (`extractor/pdf-document-scale.ts`), set on the runs once the whole
   *  document is read. Absent everywhere else. */
  isFurniture?: true;
};

/** One placement lost on a page: the PDF object the picture is (or its resource name, when our reader gave no object)
 *  and WHY it was refused (`PictureRefusal`). The PAGE NUMBER is added by the caller, which alone knows it
 *  (`extractor/pdf.ts`). Declared here and not beside one of its writers, so that the figures (`pdf-page-figures.ts`) and
 *  the detector (`tables/detect/pdf-table-detector.ts`) do not have to import each other. */
export interface LostPlace {
  readonly id: string;
  readonly why: PictureRefusal;
}

/** `text.slice(start, end)` of an item carries `href`. */
export interface PdfLinkSpan {
  start: number;
  end: number;
  href: string;
}

export interface Line {
  y: number;
  fontSize: number;
  text: string;
  /** The pieces of the line, with their emphasis: one per change of emphasis. `text` stays their concatenation, so the
   *  predicates built on it read it without knowing about bold. */
  runs: TextRun[];
  /** Left and right edges, measured on the real text. */
  left: number;
  right: number;
  /** Exact width of the line's first word, the sum of its glyph advances. 0 when glyphs are not available: that
   *  value makes a rule abstain, never decide. */
  firstWordWidth: number;
  /** Exact width of the line's first NO-BREAK GROUP (`paragraphs/no-break-group.ts`: « 45 services », « « impliqué » »),
   *  set only when it is wider than the first word. What `paragraphs/pdf-line-breaks.ts#isDeliberateBreak` asks when a
   *  sentence goes on onto this line. */
  firstGroupWidth?: number;
  /**
   * ESTIMATED width of this line's first word, from the text run that
   * starts the line: `run.width × wordChars / runChars`. Absent when the line
   * has no real text.
   *
   * Read by ONE decision only — whether two centred lines are a wrap
   * (`paragraphs/pdf-line-breaks.ts#continuesCentredLine`). Everything else keeps
   * `firstWordWidth`, which abstains without glyphs. The estimate was added when
   * many pages had no glyph advances; whether it is still needed is not measured.
   */
  firstWordEstimate?: number;
  /** The widest gap inside the line, in body sizes: the signature of a table row, readable even when no grid was
   *  detected. A prose line only has word spaces. */
  maxInnerGap: number;
  /** Where the text resumes after that widest inner gap — the start of the
   *  VALUE on a label/value line (`paragraphs/pdf-line-breaks.ts#valueColumnStarts`).
   *  Absent when the line has no inner gap. */
  valueStart?: number;
  /** The line's first real item, and where the next real item starts. On
   *  « 1.<tab>text » it gives where an item's TEXT starts, one of the two
   *  readings of `lists/list.ts#findItemTextLeft`. Absent with fewer than two real
   *  items. */
  lead?: { text: string; nextLeft: number };
  /** A bullet the document PAINTS stands just before the line (`lists/pdf-drawn-bullets.ts`): the line opens a paragraph.
   *  Absent everywhere else. */
  opensWithDrawnBullet?: true;
  /** The line opens with a drop cap (`pdf-lines.ts#dropCapOf`): a drop cap is always the first letter of a paragraph
   *  (the owner, 06/12/2026). Absent everywhere else. */
  opensWithDropCap?: true;
  /** The size of the line's last inked item, rightmost: the size the line ENDS at (`lines/pdf-lines.ts`). Differs from
   *  `fontSize` on a line that opens with a run-in label set at another size. Absent when the line has no inked item. */
  endFontSize?: number;
  /** The size of the line's first inked item, leftmost: the size the line OPENS at. Absent when the line has no inked
   *  item. */
  startFontSize?: number;
  /** One of the line's items is written in a turned direction (`PositionedItem.isRotated`). Absent: horizontal. */
  isRotated?: true;
  /** Every item of the line is a running header or footer (`PositionedItem.isFurniture`): a block of such lines is never
   *  an item of a list (`paragraphs/pdf-paragraphs.ts#candidateOf`). Absent everywhere else. */
  isFurniture?: true;
}

/** A piece of a line. One that carries a bitmap `marker` is never merged with its neighbours. */
export interface TextRun {
  text: string;
  isBold: boolean;
  /** Italic (`em` at publication). Absent when upright. */
  isItalic?: boolean;
  marker?: ImageRef;
  /** The link this piece carries (`pdf-links.ts`). Two pieces merge only when they carry the same one. */
  href?: string;
  /** A note call or an ordinal suffix raised above its line (`pdf-lines.ts#isRaisedCall`): published as a `sup` inline,
   *  so it is a token of its own for a search. */
  isSuperscript?: boolean;
  /** An index lowered under its line (« CO₂ », `superscript/lowered.ts`): published as a `sub` inline. */
  isSubscript?: boolean;
}

/** An image ready to publish, and the ordinate where it starts. */
export interface ImageAnchor {
  top: number;
  /** The image's bottom edge; its centre against the tables is judged before, in `renderPageTables`. */
  bottom?: number;
  xMin: number;
  /** The right edge; absent, the region has no box and falls back on vertical order alone (`PageRegion.box`). */
  xMax?: number;
  blocks: IRBlock[];
}

/** A large image located, not read yet. */
export interface ImageCandidate {
  top: number;
  bottom: number;
  xMin: number;
  xMax: number;
  /** Reads the image and returns its blocks; `undefined` when unreadable. */
  read: () => IRBlock[] | undefined;
}

/** A block placed in the page: a rendered table or an image. */
export interface PageRegion {
  top: number;
  /** Bottom of the band consumed; equal to `top` for an image, which consumes none. */
  bottom: number;
  /** Orders two regions of the same `top`, left to right. */
  xMin: number;
  blocks: IRBlock[];
  /** True for a table: the lines of `[bottom ; top]` are already published in it. */
  consumesBand: boolean;
  /** The ordinate where the text switches sides: above it goes before the region, below it goes after. A table's top
   *  edge; an image's middle line. Absent, `top` is used. */
  orderAt?: number;
  /** The real box, which `top`/`bottom` do not give: for an image `bottom` equals `top` on purpose, so that no line
   *  laid over it is dropped. It tells which region a line is closest to and which regions sit side by side.
   *  Absent, the region never forms a band with another and attracts no line. */
  box?: { top: number; bottom: number; xMin: number; xMax: number };
}

export interface PdfExtractResult {
  /** One entry per PDF page, in order — its pictures alone for a page reported in
   *  `scannedPageIndices` (nothing on a scan). Kept per-page (not pre-flattened) so a caller
   *  merging in another reading of a mixed digital/scanned PDF can substitute
   *  the right pages without losing overall page order. */
  pages: IRBlock[][];
  scannedPageIndices: number[];
  /** ZERO-based pages where at least one one-column grid region was published FLAT
   *  (`tables/render/pdf-table-render.ts#flatOneColumnRegion`): sorted, without duplicates, empty when none. A trace for measurement,
   *  which tells a DECIDED flattening from a missed table: it changes nothing published, neither the page nor the
   *  notices. */
  flattenedGridPages: readonly number[];
  /** At most one `pdf-image-unread` notice (a placed image could not be obtained), one `pdf-text-unread` notice per reason
   *  (a page's text could not be read), one `pdf-part-unread` (an XObject could not be read), one `table-withheld`;
   *  absent when there is none. */
  notices?: DocumentNotice[];
  /** Per page, the placed images no reader could obtain, by cause: `composePdfReading` leaves out the pages whose
   *  text another reading replaced and composes the notice again (`pdfImageUnreadNotices`). */
  imageLossByPage: ReadonlyMap<number, { slow: number; unreadable: number; places: readonly LostPlace[] }>;
  /** 0-based page -> why its glyphs could not be built (`text-unread-reason.ts#classifyTextUnreadReason`): the page is published
   *  WITHOUT its text; or `font`, a page that shows glyphs of a font we could not read and lost those words only.
   *  `composePdfReading` leaves out the pages another reading replaced and composes the notice again
   *  (`pdfTextUnreadNotices`). Empty when every page was read. */
  textUnreadByPage: ReadonlyMap<number, PdfTextUnreadReason>;
  /** 0-based page -> how many of its XObjects could not be read. Their `/Subtype` (§8.8) is in the damaged bytes, so each
   *  may have been an image or a form carrying text: the page is published without them, and they are never counted as
   *  lost pictures: the `pdf-part-unread` notice says them. `composePdfReading` leaves out the pages another reading
   *  replaced and composes the notice again (`pdfPartUnreadNotices`). Empty when none. */
  unreadObjectsByPage: ReadonlyMap<number, number>;
  /** What the file says about itself, reduced (`pdf-facts.ts`): tool from our table, versions, tagging, page count. */
  documentFacts: PdfDocumentFacts;
  /** What this extraction cost in work: calls and volumes, never time, so that it is a deterministic regression
   *  detector (`extraction-cost.ts`). */
  cost: ExtractionCost;
  /** The images the extraction carries. Absent when the document has none. */
  images?: RawImage[];
  /** For each image of the document in `images` (by sha256), the pages that placed it; the markers we make are not
   *  in it. Present with `images`. `composePdfReading` reads it to leave out the images of the pages another
   *  reading replaced. */
  pagesOfImage?: ReadonlyMap<string, ReadonlySet<number>>;
  /** The pages whose text is an INVISIBLE layer under a full-page scan (an OCR layer). One of them makes the whole PDF a
   *  scan (`pdf-reading.ts`): the layer is never published. Never in `scannedPageIndices` (which holds the pages with no
   *  text at all). Absent when none. */
  ocrLayerPageIndices?: number[];
  /** One entry per page carrying a table candidate, whether or not it actually rendered as a table (a region whose
   *  content does not fit its grid falls back to flat text, never silently, without clearing this signal). */
  tableDetections?: PdfTableDetection[];
  /** The text runs as `readPdfSource` read them, one list per page. Handed on so a text-conservation check compares
   *  the render with the document without reading the PDF a second time.
   *  `deliberateRemovals`: the texts the extraction dropped ON PURPOSE — the
   *  collapsed paintings of a merged table header, the repeated header row of
   *  a continued table — one entry per removed copy, in memory only.
   *  `deliberateRemovalsByPage`: the removals made INSIDE a page (a table header painted several times, a table withheld), by
   *  the page that made them. A check made tab by tab reads it. */
  textSource: {
    runs: TextSourceRun[][];
    deliberateRemovals: string[];
    deliberateRemovalsByPage: string[][];
    /** The second reading of a letters control: the text cycles of every page (read from our glyphs), with the
     *  structure-tree order of the pages published in it and the pages that rest on the cycles alone. */
    reference: {
      pages: PdfReferenceTextRun[][];
      structureOrderByPage?: Map<number, string[]>;
      singleReadingPages?: Set<number>;
      /** 0-based page -> the bands (top/bottom, y up) of the tables the table stage rendered: a letters control judges
       *  the order of the prose outside them. */
      tableBandsByPage?: Map<number, { top: number; bottom: number }[]>;
    };
  };
}

/** A text run reduced to its text and geometry. Internal handles (a font resource name) are left behind: the
 *  extraction result must be the same from one opening of the same bytes to the next. */
export interface TextSourceRun {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  hasEOL: boolean;
}
