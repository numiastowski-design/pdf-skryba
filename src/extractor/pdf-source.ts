/** Frontier of the PDF reading: the document is opened and read by OUR reader only (`pdf-objects/`). It gives pages, text runs,
 *  glyph geometry, operators, images, links, the declared structure order, the outline and the document facts to everything
 *  else. Nothing here calls a third-party PDF library: a picture we do not decode is reported as unreadable, a page whose
 *  glyphs we cannot build keeps no text, and a file our reader refuses is refused.
 *  Decides: that the file is opened ONCE and that this open document travels on (`PdfSource.document`), so the readers that
 *  come after — the pictures first — never parse the same bytes again and share the one cache and the one stream budget this
 *  reading holds (`document-cache.ts`).
 *  NOT here: the picture decoders (`pdf-ccitt-images.ts`, `pdf-jpeg-images.ts`, `pdf-flate-images.ts`), the glyph and run builders
 *  (`glyph-positions.ts`, `glyph-runs.ts`), the structure and link readers. Each module of those is named where it is used. */

import { ReaderError } from "doc-ir";
import type { PdfTextUnreadReason, PictureRefusal } from "doc-ir";
import { findPictureRefusal } from "./pdf-image-refusal";
import { decodeStencilImageObject } from "./pdf-stencil-images";
import { readImagePart, readOptionalPart, PdfObjectsRefusal, IS_BOUND_REFUSAL } from "./pdf-objects/refusal";
import { count, type ExtractionCost } from "./extraction-cost";
import type { FontWeight } from "./font-weight";
import { readImageObject, readImageRef, type PdfImageData } from "./pdf-images";
import { decodeCcittImageObject, type DecodedImageObject } from "./pdf-ccitt-images";
import { formatReferenceKey, type PdfDictionary } from "./pdf-objects/objects";
import { resolveDocumentCache } from "./document-cache";
import { decodeFlateImageObject } from "./pdf-flate-images";
import { decodeJpegImageObject } from "./pdf-jpeg-images";
import { GLYPHS_CUT_OPERATOR, readPageOperators, UNREADABLE_XOBJECT_OPERATOR } from "./pdf-ops-ours";
import {
  filterGlyphs,
  GlyphBuilderAbstention,
  INVISIBLE_TEXT_MODES,
  readGlyphs,
  isUnreadFontKept,
  type FontScaleOf,
  type GlyphFragment,
  type HidePolicy,
  type SymbolFontOf,
} from "./glyph-positions";
import { groupGlyphsIntoRuns } from "./glyph-runs";
import { shouldDropModeHidden } from "./pdf-hidden-text";
import { hasReadableText, linesFromItems } from "./pdf-lines";
import { openGlyphSource, type GlyphMemo } from "./pdf-glyph-source";
import { readPageFontFacts } from "./pdf-symbol-page";
import { isDeclaredSymbolFont, type FontFacts } from "./pdf-symbol-verdict";
import { readOutline, type PdfOutlineEntry } from "./pdf-outline";
import { readDocumentInfo } from "./pdf-document-info";
import { readPageLinkAnnotations } from "./pdf-links-ours";
import { readDeclaredStructure } from "./pdf-structure";
import { buildLayerConfig, type LayerConfig } from "./pdf-layers";
import { buildReferenceTextRuns } from "./pdf-reference-ours";
import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import { GraphicsStateStack } from "./pdf-ops";
import type { PdfOperator } from "./pdf-ops";
import { joinCircularText } from "./pdf-circular-text";
import type { Matrix2D } from "../layout/geometry";

export { OUTLINE_READ_MAX_ENTRIES, OUTLINE_TITLE_MAX_CHARACTERS, type PdfOutlineEntry } from "./pdf-outline";

/** A text RUN, carrying in one object what the rest of the code reads of a piece of text: its text, its geometry, its font
 *  and its marked content. Assembled from our glyphs (`glyph-runs.ts`). */
export interface PdfTextRun {
  text: string;
  /** Origin of the run, in page space — `e`/`f` of its first glyph's text rendering matrix. */
  x: number;
  y: number;
  /** Width and height. ⚠️ The width is a HORIZONTAL box: for a rotated run it does not describe its extent.
   *  `matrix` carries the rotation, and `isRotated` flags it. */
  width: number;
  height: number;
  /** `Math.hypot(c, d)` of the text rendering matrix: the rendered height of the glyphs. */
  fontSize: number;
  matrix: Matrix2D;
  /** The INTERNAL name of the font: the key of our bridge (`pdf-font-bridge.ts`, scope + resource name). Opaque by
   *  construction: it only serves to find the font object, never to be
   *  read or compared with anything. */
  fontId: string | undefined;
  /** See `./font-weight` — three outcomes, one of them a named abstention. */
  weight: FontWeight;
  /** The run is not aligned on the axes. Today these runs are
   *  LEFT OUT of the geometry: their bounding box is wrong. */
  isRotated: boolean;
  /** Italic, from the font (`pdf-font-objects.ts#classifyItalic`) or the text matrix's shear (`glyph-runs.ts`), resolved by
   *  `resolveRunWeights`. Absent or false: upright, or unknown. */
  isItalic?: boolean;
  /** The run was written letter-spaced and was recomposed from its glyphs (`pdf-letter-spacing.ts`). Kept on
   *  purpose although no rule reads it. */
  isLetterSpaced?: true;
  hasEOL: boolean;
  /**
   * The MARKED-CONTENT identifier this cycle is painted under
   * (`p<page>_mc<n>`), `undefined` when it is painted outside any marked
   * content. It is the ONLY link between a text cycle and the document's
   * structure tree — see `PdfSourcePage.declaredOrder` — and it is opaque:
   * it is compared, never parsed.
   */
  markedContentId: string | undefined;
  /**
   * The cycle is painted inside an `/Artifact` marked-content sequence — the
   * document itself saying "this is not author content" (ISO 32000-1
   * §14.8.2.2.2, table 330). A DECLARATION, read as-is: no threshold, no
   * geometry, no repetition.
   *
   * It is the same reading `pdf-table-detector.ts#walkPage` does for IMAGES,
   * from the operator stream; here it comes from the marked-content boundaries
   * our glyphs already carry (`glyph-positions.ts`), so it costs nothing extra
   * and holds on every page, including the ones whose operators are never named.
   *
   * What is DONE with it: `./pdf-reading-order` counts a declared cycle as
   * covered, because the standard keeps artifacts OUT of the structure tree.
   * **Nothing removes text on it**: producers mark as artifacts a letterhead,
   * a page title, postal addresses — real content
   * (`pdf-artifact-furniture.fixtures.test.ts`).
   */
  isArtifact: boolean;
}

export interface PdfSourcePage {
  /** The page's view box (`PdfPageEntry.visibleBox`, `[x0, y0, x1, y1]`): its width and height. */
  width: number;
  height: number;
  /** The y of the view's bottom edge in user space (`view[1]`, the CropBox may start above 0): runs and bands are in user space. */
  bottom?: number;
  runs: PdfTextRun[];
  /** Whether `runs` hold one printable character (`hasReadableText(linesFromItems(runs))`), read once per page. */
  hasText: boolean;
  /** The page's operations, named. Empty when `shouldKeepOperators` did not keep the page: a cost choice the caller makes. */
  operators: PdfOperator[];
  /** The verdict of the document's optional-content layers, set when the page's hidden text was filtered: a layer switched off shows nothing. */
  isLayerVisible?: (group: unknown) => boolean;
  /**
   * The pixels of an image on the page, by its object name — `undefined` as
   * soon as anything is missing (see `./pdf-images`).
   *
   * ⚠️ **A FUNCTION INSIDE A DATA MODEL, the same deliberate deviation as
   * `shouldKeepGlyphs`.** Every image painted on a page whose operators are named is
   * decoded here, so its pixels are already in memory.
   * `readImage` only converts their format, on demand: a character-sized image
   * to copy it, a large PLACED image re-encoded when pdf-lib cannot copy its stream (`pdf-page-figures.ts`).
   * Which image name matters is only known after walking the operators. This is
   * not the final shape of a neutral interface.
   */
  readImage: (name: string) => PdfImageData | undefined;
  /** The number of the PDF object of the picture painted under this name. */
  findImageReference: (name: string) => string | undefined;
  /** Why our reader has no pixels under this object name: "unreadable" when the picture is painted but `readImage` gives
   *  nothing, `undefined` when `readImage` works. "slow" is never given any more; the value stays in the published type. */
  findImageFailure: (name: string) => "slow" | "unreadable" | undefined;
  /** WHY the picture `name` is not read, in the eight words of `pdf-image-refusal.ts`, or `undefined` when it IS read
   *  (and when the page's operators were not asked for, so nothing was looked at). Beside `findImageFailure`, which says
   *  only that it failed: a count with nowhere to look is not a report. */
  findImageRefusal: (name: string) => PictureRefusal | undefined;
  /** Empty when `shouldKeepGlyphs` did not keep the page (a choice of cost, not an absence of data: see the header). Empty
   *  ALSO when the rebuild failed — `glyphsUnavailableReason` then says why. */
  glyphs: GlyphFragment[];
  /**
   * Why the glyphs of THIS page are missing, when they are missing for a
   * reason — absent otherwise. A word of a closed list (`classifyTextUnreadReason`), never the error's text.
   *
   * `buildGlyphFragments` throws LOUDLY on a text operator it does not cover,
   * rather than returning made-up coordinates — the right decision. Letting it
   * propagate would fail the WHOLE document for one page.
   *
   * The boundary therefore degrades page by page — but WRITES it instead of
   * swallowing it. Such a page has NO text at all: there is no other reading to
   * fall back on, its words are not published. `pdf.ts` turns this reason into a
   * `pdf-text-unread` notice, so the loss is said to the person instead of looking
   * like a page without text.
   */
  glyphsUnavailableReason?: PdfTextUnreadReason;
  /** Set when the page's glyphs WERE built and at least one glyph in a font we could not read (`pdf-glyph-source.ts`,
   *  `DecodedGlyph.read === "not-ours"`) would have been PUBLISHED, its font readable: the filter of the published text decides
   *  (`glyph-positions.ts#isUnreadFontKept`), so an invisible one counts for nothing. That font's words are missing, the rest is read.
   *  `pdf.ts` turns it into a `pdf-text-unread` notice of reason `font`. Never set beside `glyphsUnavailableReason`. */
  hasUnreadFont?: true;
  /** Set when the page painted more glyphs than `MAX_FILTERED_GLYPHS`: its text is that of its first glyphs in paint
   *  order, the rest was never decoded (`pdf-glyph-source.ts#appendStringGlyphs`). `pdf.ts` turns it into a `pdf-text-unread`
   *  notice of reason `limit`. Never set beside `glyphsUnavailableReason`. */
  hasCutText?: true;
  /** How many XObjects of the page could not be read (their `/Subtype` with them, so a picture or a form): published
   *  without them. Absent when none. */
  unreadObjects?: number;
  /**
   * The marked-content identifiers this page's STRUCTURE TREE holds, in the
   * tree's reading order corrected by `hoistAgainstTree` where the content
   * stream and the geometry agree against it (`hoistAgainstTree` ignores roles; the notes are put last afterwards, where `placeNotesAfterText` does not abstain).
   * `undefined` when the page carries no tree, and never an empty array made
   * up to stand in for one.
   *
   * ⚠️ **ORDER ONLY, AND THE BOUNDARY DELIBERATELY DROPS THE REST.** The tree
   * also carries a ROLE per node (`/H1`, `/TH`, `/L`, `/Artifact`…); none of it
   * crosses. A document can pass a PDF/UA validator with column headers that are
   * WRONG, and our geometry read them right: a valid tagging is not a truthful tagging. What the order is
   * used for lives in `./pdf-reading-order`.
   *
   * KNOWN LIMIT: a document can call itself tagged (`/MarkInfo`) and carry
   * structure elements with marked content, yet lack `/ParentTree` (ISO 32000-1
   * Table 322: "Required if any structure element contains content items") and
   * `/StructParents` on its pages. Such a document is NON-CONFORMING, and its
   * `declaredOrder` is `undefined`: `pdf-structure.ts` walks nothing without them.
   * A caller asking "is this page tagged" must look for a content leaf, not for
   * the presence of a structure tree.
   */
  declaredOrder?: readonly string[];
  /** The marked-content ids under a `Note` node of the page's tree (a footnote, ISO 32000-1 §14.8.4.3); absent when there is none. Read by
   *  `./pdf-reading-order.ts#declaredRanks` (`placeNotesAfterText`) on the page side and by `notesLast` on the control side, which put the notes
   *  last where the geometry agrees (each abstains otherwise); neither writes into `declaredOrder`, and `hoistAgainstTree` ignores roles. */
  noteIds?: ReadonlySet<string>;
  /** The page's text cycles in content-stream order, hidden text left out (built from our glyphs, `pdf-reference-ours.ts`): the reference of the letters control, independent of `runs`
   *  (which our glyphs build). Absent on a page without text. */
  reference?: PdfReferenceTextRun[];
  /** The page's link annotations whose target our reader resolved to an absolute URL, in the file's order — see
   *  `PdfLinkAnnotation`. Empty on a page without text: nothing there can carry a link. */
  links: PdfLinkAnnotation[];
}

/**
 * A `/Link` annotation (ISO 32000-1 §12.5.6.5) whose action became an absolute URL (`pdf-links-ours.ts` says which
 * actions): its `url` and its `/Rect`, normalised to `[x0, y0, x1, y1]` with x0 ≤ x1 and y0 ≤ y1, in the same default
 * user space as the text runs and glyphs. Raw: which schemes are published and which words carry it is `pdf-links.ts`'s
 * decision.
 */
export interface PdfLinkAnnotation {
  url: string;
  rect: readonly [number, number, number, number];
}

/** What the file says about itself (its `/Info` and catalog, read by `pdf-document-info.ts`), raw: the strings stay inside the extractor and are
 *  classified by `pdf-facts.ts`, never carried. Only what the facts card needs — no title, author, keywords,
 *  dates or XMP, which are never read. */
export interface PdfDocumentInfo {
  producer?: string;
  creator?: string;
  pdfVersion?: string;
  isLinearized?: boolean;
  hasForm?: boolean;
  /** The files attached to the document (its /Names /EmbeddedFiles tree), counted, never read. Absent at zero. */
  attachedFiles?: number;
  /** The digital signatures the file carries (the /FT /Sig form fields holding a signature dictionary),
   *  counted, never verified. Absent at zero. */
  signatures?: number;
}

/** One text cycle built from our glyphs (`pdf-reference-ours.ts`), reduced to what the letters control needs: the
 *  second reading of a page, kept beside the runs our own glyphs build. Hidden text is already left out. */
export interface PdfReferenceTextRun {
  text: string;
  /** `y + height / 2`: the vertical centre, the table stage's own rule to give a line to a table band. */
  verticalCentre: number;
  isArtifact?: true;
  markedContentId?: string;
  isRotated?: true;
  /** Marked content under a `Note` node of the structure tree (a footnote), set when the page's tree is read. */
  isInNote?: true;
}

export interface PdfSource {
  pages: PdfSourcePage[];
  /** Our reader's view of the document, opened ONCE: the readers that come after (the pictures) take it instead of parsing the file again. */
  document: PdfObjectsDocument;
  /** The outline, absent when the file has none, holds too many entries, or our reader could not follow it. */
  outline?: PdfOutlineEntry[];
  /** Absent when our reader could not give the metadata: the facts are then partial, the read goes on. */
  info?: PdfDocumentInfo;
}

/** The declared order with the page's NOTE content moved after the rest, in its relative order, when every note run sits below every other
 *  run that carries text (y goes up: a smaller middle is lower): the role and the geometry must agree, else the order is unchanged. A
 *  word processor may declare each footnote right after the line that calls it; read as declared, its body was published in
 *  mid-sentence. The same rule as the reference of the letters control of the publisher's application (`notesLast`), so both read
 *  the note at the end of the page. Rotated runs (wrong box) and artifacts take no part in the geometry. O(runs + order).
 *  Limit, written: a producer that tags its page footer as content (not `/Artifact`) puts that footer below the notes; the guard then
 *  refuses and the note stays where the tree declares it. */
export const placeNotesAfterText = (
  declaredOrder: readonly string[],
  runs: readonly PdfTextRun[],
  noteIds: ReadonlySet<string>,
): readonly string[] => {
  if (noteIds.size === 0) return declaredOrder;
  let highestNote = -Infinity;
  let lowestOther = Infinity;
  for (const run of runs) {
    if (run.isRotated || run.isArtifact || run.text.trim().length === 0) continue;
    const middle = run.y + run.height / 2;
    if (run.markedContentId !== undefined && noteIds.has(run.markedContentId))
      highestNote = Math.max(highestNote, middle);
    else lowestOther = Math.min(lowestOther, middle);
  }
  if (highestNote === -Infinity || highestNote >= lowestOther) return declaredOrder;
  return [...declaredOrder.filter((id) => !noteIds.has(id)), ...declaredOrder.filter((id) => noteIds.has(id))];
};

/** Where an id (or a cluster of ids) is read and drawn: the stream positions of its runs and the union box of their glyph boxes. */
interface IdGeometry {
  firstIndex: number;
  lastIndex: number;
  left: number;
  right: number;
  bottom: number;
  top: number;
  smallestHeight: number;
}

/** The geometry of each marked-content id from its runs, rotated, artifact and blank runs left out (the exclusions of `placeNotesAfterText`). */
const measureIdGeometry = (runs: readonly PdfTextRun[]): Map<string, IdGeometry> => {
  const geometry = new Map<string, IdGeometry>();
  runs.forEach((run, index) => {
    if (run.markedContentId === undefined || run.isRotated || run.isArtifact || run.text.trim().length === 0) return;
    const box: IdGeometry = {
      firstIndex: index,
      lastIndex: index,
      left: run.x,
      right: run.x + run.width,
      bottom: run.y,
      top: run.y + run.height,
      smallestHeight: run.height,
    };
    const known = geometry.get(run.markedContentId);
    geometry.set(run.markedContentId, known === undefined ? box : uniteGeometry(known, box));
  });
  return geometry;
};

/** The geometry of two ids read as one: the outer stream positions, the union box, the smaller height. */
const uniteGeometry = (a: IdGeometry, b: IdGeometry): IdGeometry => ({
  firstIndex: Math.min(a.firstIndex, b.firstIndex),
  lastIndex: Math.max(a.lastIndex, b.lastIndex),
  left: Math.min(a.left, b.left),
  right: Math.max(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
  top: Math.max(a.top, b.top),
  smallestHeight: Math.min(a.smallestHeight, b.smallestHeight),
});

/** `m` may move before `p`: painted before it, and drawn above it with a disjoint box that overlaps it horizontally. */
const mayMoveBefore = (p: IdGeometry, m: IdGeometry): boolean =>
  p.firstIndex > m.lastIndex && p.top < m.bottom - 0.5 * m.smallestHeight && p.left < m.right && m.left < p.right;

/** The vertical intervals of the two boxes meet: they share a line. */
const sharesLine = (a: IdGeometry, b: IdGeometry): boolean => a.bottom <= b.top && b.bottom <= a.top;

/** A unit that moves whole: ids that follow each other in the tree and share a line, plus the ids without geometry glued to them. */
interface Cluster {
  ids: string[];
  box: IdGeometry | undefined;
}

/** Clusters over the tree order: ids without geometry are skipped for the line test and glued to the cluster of the id before them. */
const buildLineClusters = (order: readonly string[], geometry: ReadonlyMap<string, IdGeometry>): Cluster[] => {
  const clusters: Cluster[] = [];
  let previous: IdGeometry | undefined;
  for (const id of order) {
    const own = geometry.get(id);
    const last = clusters[clusters.length - 1];
    if (own === undefined) {
      if (last === undefined) clusters.push({ ids: [id], box: undefined });
      else last.ids.push(id);
      continue;
    }
    if (last !== undefined && last.box === undefined) {
      last.ids.push(id);
      last.box = own;
    } else if (last?.box !== undefined && previous !== undefined && sharesLine(previous, own)) {
      last.ids.push(id);
      last.box = uniteGeometry(last.box, own);
    } else clusters.push({ ids: [id], box: own });
    previous = own;
  }
  return clusters;
};

/** The most `mayMoveBefore` comparisons one page may spend. Starting value to calibrate: a real page spends a few thousand, a hostile
 *  page of tens of thousands of ids declared in the reverse of the stream and the geometry spends billions unbounded. Spent: the
 *  page abstains and keeps the tree order (`hoistAgainstTree`). Nothing interrupts a synchronous function. */
export const HOIST_MAX_COMPARISONS = 2_000_000;

/** Where a cluster lands among the already placed ones: it climbs past those it may pass, stays put unless it passed at least one, and
 *  lands after the first cluster that blocks it. `undefined` once the shared comparison budget is spent. A placed cluster without
 *  a box is a guard only: `buildLineClusters` grafts the first geometric id onto a leading geometry-less cluster, so one exists only on a page
 *  with no geometry at all, where nothing moves. */
const findLandingIndex = (
  placed: readonly Cluster[],
  box: IdGeometry | undefined,
  budget: { left: number },
): number | undefined => {
  if (box === undefined) return placed.length;
  let cursor = placed.length;
  while (cursor > 0) {
    const theirs = placed[cursor - 1]!.box;
    if (theirs === undefined || !mayMoveBefore(theirs, box)) break;
    if (--budget.left < 0) return undefined;
    cursor--;
  }
  return cursor;
};

/** The declared order corrected where the content stream and the geometry BOTH put an id before the one the tree declares first.
 *  Why: a word processor may group a numbered list in the tree across a heading and a table: items « 2.1. » and « 2.2. » (the latter
 *  drawn under the table) are declared BEFORE the `H1` above them, which is the first marked content of the stream and the
 *  highest line of the page; read as declared, the heading was published after « 2.1. » and lost its rank. Two independent readings agree
 *  against the tree, so they win.
 *  Rule: an id named twice is read at its first place. Walking that order, an id `m` moves left past a predecessor `p` iff every run of `p`
 *  is painted after every run of `m` AND `p` lies entirely under `m` (its top below `m`'s bottom by half `m`'s smallest run height, so a
 *  title and smaller text on one baseline are not one under the other) with the boxes overlapping horizontally (columns never cross). An id
 *  with no geometry (no run, or only blank, rotated or artifact runs: the same exclusions as `placeNotesAfterText`) is transparent: passed by
 *  the move, never blocking, and glued to the unit of the id before it in the tree (Word tags apart the tab between a bullet and its text).
 *  The unit that moves is a LINE CLUSTER, not an id: ids that follow each other in the tree (ids without geometry skipped) and whose vertical
 *  intervals meet share a line and form one cluster (union box, min/max stream index over all its runs, smallest run height). Word tags apart
 *  the number « 2.1. » (x 72-90, its text at 108) and the end of a line (« ) in the », x 472-523): narrow fragments that would block the move
 *  alone. A move stopped by a blocking cluster lands after it and after the ids without geometry glued to it. The first geometric
 *  predecessor cluster that fails the test stops the move. Roles are ignored here, only positions (a text id can come before a `Note` id;
 *  `placeNotesAfterText` never writes into the order, the notes are put last afterwards where it does not abstain). O(ids²) comparisons at worst, bounded by
 *  `HOIST_MAX_COMPARISONS` per page: past it the tree order comes back as declared (abstention). With no duplicate and no move, the SAME array
 *  comes back; an id named twice yields a new, deduplicated array.
 *  Limits, written: a page whose tree AND stream read line by line across two columns forms a cluster astride the gutter (the document's own
 *  order, accepted). A box « In short » at the top of a page, painted first but tagged LAST by an accessibility-minded author, comes back to
 *  the top (a geometric reading, defensible for search). A table page that is not rebuilt can come out in partial order (a cell column that
 *  does not overlap stays behind). With a tagged footer under a note, the paragraphs after a note call come back before the note even where
 *  `placeNotesAfterText` abstains. */
export const hoistAgainstTree = (declaredOrder: readonly string[], runs: readonly PdfTextRun[]): readonly string[] => {
  const order = [...new Set(declaredOrder)];
  const placed: Cluster[] = [];
  const budget = { left: HOIST_MAX_COMPARISONS };
  for (const cluster of buildLineClusters(order, measureIdGeometry(runs))) {
    const landing = findLandingIndex(placed, cluster.box, budget);
    if (landing === undefined) return declaredOrder;
    placed.splice(landing, 0, cluster);
  }
  const hoisted = placed.flatMap((cluster) => cluster.ids);
  return hoisted.length === declaredOrder.length && hoisted.every((id, index) => id === declaredOrder[index])
    ? declaredOrder
    : hoisted;
};

interface ReadPdfSourceOptions {
  /** Called as soon as the page count is known, before any page is read. The caller may throw from it to give up the
   *  document without paying for its extraction. It is a moment, not a rule: the caller decides why. */
  onOpen?: ((pageCount: number) => void) | undefined;
  /** Read only this many pages from the first one (the rest of the document is neither opened nor counted in `pages`). Only benchmark
   *  probes set it. */
  firstPages?: number | undefined;
  /**
   * Which pages pay for the naming of their operations. By default: none.
   *
   * The predicate receives the page's runs because the caller decides on them (the detector skips the pages with no
   * visible line). The policy is the caller's, not this boundary's.
   *
   * It also receives the runs of EVERY page: whether a page with no text pays for its
   * operators depends on the whole document (a scan pays nothing, a document with text publishes the
   * pictures of its pages without text, `pdf-open.ts`). The text of all pages is therefore read before
   * any operator list is built. `allHasText` is `PdfSourcePage.hasText` of every page, computed once here.
   */
  shouldKeepOperators?:
    | ((
        pageIndex: number,
        runs: readonly PdfTextRun[],
        allRuns: readonly (readonly PdfTextRun[])[],
        allHasText: readonly boolean[],
      ) => boolean)
    | undefined;
  /** Which pages pay for the rebuilding of their glyphs. Implies `shouldKeepOperators`. */
  shouldKeepGlyphs?:
    | ((
        pageIndex: number,
        runs: readonly PdfTextRun[],
        allRuns: readonly (readonly PdfTextRun[])[],
        allHasText: readonly boolean[],
      ) => boolean)
    | undefined;
  cost?: ExtractionCost | undefined;
}

/** The most operators one page may carry. A content stream can inflate to hundreds of millions of operators, which
 *  exhausts the memory or the time of a hosted function, and a retry replays the same bomb; real pages are far below.
 *  🔴 ARBITRARY THRESHOLD: a clear refusal rather than a memory risk.
 *  It is DELIBERATELY the same number as `pdf-objects/bounds.ts#MAX_CONTENT_OPERATORS`, so that both readers
 *  refuse the same page; the two go down together or not at all. */
export const PDF_MAX_OPERATORS_PER_PAGE = 1_000_000;

/** The image kinds the picture readers take: fixed here, the values the image reader's format table expects (grey 1 bit,
 *  RGB 24 bits, RGBA 32 bits). */
const IMAGE_KIND = { GRAYSCALE_1BPP: 1, RGB_24BPP: 3, RGBA_32BPP: 4 } as const;

/** What every page read shares: our document, the work counter, the optional-content layers, and the file's bytes (a CCITT
 *  picture is read from them, as the file holds it). */
interface ReadContext {
  file: Uint8Array;
  cost: ExtractionCost | undefined;
  ourDoc: PdfObjectsDocument;
  /** The glyph memo of the document, shared by every page (the font-table budget is the document's). */
  memo: GlyphMemo;
  readLayerConfig: () => LayerConfig | undefined;
  /** The caller gave a `shouldKeepOperators` or `shouldKeepGlyphs` predicate. */
  keepOps: boolean;
  keepGlyphs: boolean;
}

/** One page after the first pass: its operators and glyphs are built once here, and reused by the second pass. */
interface PageText {
  /** The page's index in the document. */
  index: number;
  /** Our operators of the page, named, with its fonts' keys (`pdf-ops-ours.ts`). Released after the second pass. */
  ops: PdfOperator[];
  /** The font objects of the page, by our font key (`setFont`'s name). */
  fonts: ReadonlyMap<string, FontFacts>;
  /** Set when the page holds hidden text: how its glyphs are filtered (table cells read them too). */
  hide?: HidePolicy;
  /** The page's glyphs. Released after the second pass unless the caller asked for them. */
  glyphs: GlyphFragment[];
  /** Why building the glyphs failed, when it did (`PdfSourcePage.glyphsUnavailableReason`). */
  glyphsUnavailable?: PdfTextUnreadReason;
  /** A glyph in a font we could not read would have been published (`PdfSourcePage.hasUnreadFont`). */
  fontUnread?: true;
  /** The page's glyphs past the bound were cut (`PdfSourcePage.hasCutText`). */
  textCut?: true;
  /** The XObjects of the page that could not be read (`PdfSourcePage.unreadObjects`). */
  unreadObjects?: number;
  /** The text runs of the page, built from its glyphs. */
  runs: PdfTextRun[];
  /** The second reading of the page's text (`pdf-reference-ours.ts`), hidden text left out. */
  reference: PdfReferenceTextRun[];
}

/** What the second pass asks the caller about a page. `allRuns` and `allHasText` span the whole document. */
interface PageWants {
  shouldKeepOperators: ReadPdfSourceOptions["shouldKeepOperators"];
  shouldKeepGlyphs: ReadPdfSourceOptions["shouldKeepGlyphs"];
  allRuns: readonly (readonly PdfTextRun[])[];
  allHasText: readonly boolean[];
}

/** The kind of the decoded pictures in the document's cache. */
const PICTURE = Symbol("decoded picture");

/** The bytes a cache entry can hold, never less: the size is asked once, on entry, and a ceiling is held by excess.
 *  A reader that holds more than its pixels declares it (`heldBytes`). Otherwise by kind: one packed bit per pixel
 *  for CCITT, three bytes for RGB, four for RGBA. Never `.data`, which would trigger the lazy decode.
 *  Tried then dropped: charging a JPEG its compressed bytes alone. The cache keeps the closure for the life of the
 *  document, and a later path that decodes materialises the pixels above the ceiling. */
function countCachedPictureBytes(image: DecodedImageObject): number {
  if (image.heldBytes !== undefined) return image.heldBytes;
  if (image.kind === IMAGE_KIND.GRAYSCALE_1BPP) return Math.ceil(image.width / 8) * image.height;
  return image.width * image.height * (image.kind === IMAGE_KIND.RGB_24BPP ? 3 : 4);
}

/** What an operator does to the fill colour and to the stack that restores it.
 *  A form boundary counts as a `q` (ISO 32000-1 §8.10.1: a `Do` on a form saves and restores the graphics state
 *  implicitly): otherwise a form that sets a colour without its own `q`/`Q` leaks it onto the page, and a stencil
 *  painted afterwards comes out in that colour. */
function trackFillColour(state: GraphicsStateStack<{ colour: string | undefined }>, op: PdfOperator): void {
  switch (op.operator) {
    case "save":
      state.save();
      return;
    case "restore":
    case "paintFormXObjectEnd":
      state.restore();
      return;
    case "paintFormXObjectBegin":
      state.form((top) => ({ ...top }));
      return;
    case "setFillRGBColor":
      if (Array.isArray(op.operands))
        state.current.colour = typeof op.operands[0] === "string" ? op.operands[0] : state.current.colour;
      return;
    case "setFillColourUnknown":
      state.current.colour = undefined;
      return;
    default:
      return;
  }
}

/** Adds `value` to the set of `key`, creating the set. */
function addToSetOf<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const values = map.get(key);
  if (values === undefined) map.set(key, new Set([value]));
  else values.add(value);
}

/** Separates a resource name from the colour a stencil of that name is painted in (`splitStencilsByColour`). */
const STENCIL_COLOUR_SEPARATOR = "\u0000";

/** The resource name under a stencil's per-colour name. */
const resourceNameOf = (name: string): string => name.split(STENCIL_COLOUR_SEPARATOR)[0]!;

/** A STENCIL PAINTED IN TWO COLOURS IS TWO PICTURES. The decoded pictures are held by name, and the
 *  consumers ask for a picture by the name in the painting operator, so the operator itself carries the colour: every
 *  stencil painting of a name that is painted in more than one colour gets the name `name<NUL>colour`. A name painted in a
 *  single colour keeps its name, and the operators are returned as they came. */
function splitStencilsByColour(ops: PdfOperator[]): PdfOperator[] {
  const state = new GraphicsStateStack<{ colour: string | undefined }>({ colour: "#000000" });
  const colourAt = new Map<number, string | undefined>();
  const coloursOf = new Map<string, Set<string | undefined>>();
  ops.forEach((op, i) => {
    trackFillColour(state, op);
    if (op.operator !== "paintImageMaskXObject" || !Array.isArray(op.operands) || typeof op.operands[0] !== "string")
      return;
    colourAt.set(i, state.current.colour);
    addToSetOf(coloursOf, op.operands[0], state.current.colour);
  });
  if (![...coloursOf.values()].some((colours) => colours.size > 1)) return ops;
  return ops.map((op, i) => {
    if (!colourAt.has(i)) return op;
    const args = op.operands as unknown[];
    const name = args[0] as string;
    if (coloursOf.get(name)!.size < 2) return op;
    return { ...op, operands: [`${name}${STENCIL_COLOUR_SEPARATOR}${colourAt.get(i) ?? "unknown"}`, ...args.slice(1)] };
  });
}

/** Where each picture of the page was painted and in what state: its resource scope, whether it is a STENCIL
 *  (`/ImageMask true`) and, if it is, the fill colour of the moment — a stencil has no colour of its own. The colour
 *  is tracked with a `q`/`Q` stack and the form boundary, because that is what restores it (§8.4.2, §8.10.1): reading
 *  the last `setFillRGBColor` of the stream would publish a red stamp in black.
 *  The map is held by NAME, so a stencil painted in two colours is first given one name per colour
 *  (`splitStencilsByColour`). */
function readPaintedPictures(ops: readonly PdfOperator[]): {
  scopesByName: ReadonlyMap<string, ReadonlySet<PdfDictionary | undefined>>;
  paintedByName: ReadonlyMap<string, PaintedPicture>;
} {
  const scopesByName = new Map<string, Set<PdfDictionary | undefined>>();
  const paintedByName = new Map<string, PaintedPicture>();
  // §8.6.8: the fill colour of a fresh page is BLACK, not « unknown » — a stencil painted without any colour
  // operator is black, and refusing it would lose a legitimate picture. `setFillColourUnknown` is what makes it
  // unknown: a colour set in a space we do not convert (`pdf-ops-ours.ts`).
  const state = new GraphicsStateStack<{ colour: string | undefined }>({ colour: "#000000" });
  for (const op of ops) {
    trackFillColour(state, op);
    const stencil = op.operator === "paintImageMaskXObject";
    if ((op.operator !== "paintImageXObject" && !stencil) || !Array.isArray(op.operands)) continue;
    const [name, resources] = op.operands as [unknown, PdfDictionary | undefined];
    if (typeof name !== "string") continue;
    addToSetOf(scopesByName, name, resources);
    paintedByName.set(name, { resources, stencil, colour: state.current.colour });
  }
  return { scopesByName, paintedByName };
}

/** The pixels of a DCT, Flate, CCITT or STENCIL picture of the page, by its object name, once decoded here. A name
 *  painted with two different resource scopes (the same name in a page and in a form) is NOT decoded: the picture
 *  would be a guess. */
function decodePagePictures(
  ctx: ReadContext,
  ops: readonly PdfOperator[],
): { decoded: ReadonlyMap<string, unknown>; refusals: ReadonlyMap<string, PictureRefusal> } {
  const { scopesByName, paintedByName } = readPaintedPictures(ops);
  const decoded = new Map<string, unknown>();
  // Beside each picture we do NOT decode, the reason, read from what it declares (`pdf-image-refusal.ts`): a count
  // with nowhere to look is not a report. Two causes are only knowable here, and this is why
  // they live here: a name painted in two scopes, and a name the resources do not declare at all.
  const refusals = new Map<string, PictureRefusal>();
  for (const [name, painted] of paintedByName) {
    if (scopesByName.get(name)!.size > 1) {
      refusals.set(name, "ambiguous");
      continue;
    }
    // §8.9.5: a picture carries no text. One we cannot read fails alone: it is counted as
    // unread, `shape` (a declaration we cannot read), and the page goes on — even when it trips a bound on its own
    // objects (decision of 29/11/2026, `readImagePart`).
    const read = readImagePart(() => decodePicture(ctx, name, painted));
    if (read === undefined) refusals.set(name, "shape");
    else if ("image" in read) decoded.set(name, read.image);
    else refusals.set(name, read.refusal);
  }
  return { decoded, refusals };
}

/** Where a picture was painted: its resource scope, whether it is a stencil, and the fill colour of the moment. */
interface PaintedPicture {
  readonly resources: PdfDictionary | undefined;
  readonly stencil: boolean;
  readonly colour: string | undefined;
}

/** One painted picture: its pixels once decoded here, or why not (`pdf-image-refusal.ts`). */
function decodePicture(
  ctx: ReadContext,
  name: string,
  painted: PaintedPicture,
): { image: DecodedImageObject } | { refusal: PictureRefusal } {
  const scope = { resources: painted.resources };
  const rawName = painted.stencil ? resourceNameOf(name) : name;
  const stream = ctx.ourDoc.resolve(ctx.ourDoc.resolveDictionary(painted.resources?.get("XObject"))?.get(rawName));
  if (stream?.kind !== "stream") return { refusal: "absent" };
  // 🔴 A STENCIL IS NOT CACHED: its pixels depend on the FILL COLOUR, which is not in the stream. Cached by its stream,
  // the same stamp painted red then blue would come back red.
  const image = painted.stencil
    ? decodeStencilImageObject(ctx.ourDoc, scope, rawName, { rgba: IMAGE_KIND.RGBA_32BPP }, painted.colour)
    : decodeCachedPicture(ctx, scope, name, stream);
  return image === undefined ? { refusal: findPictureRefusal(ctx.ourDoc, stream.dictionary) } : { image };
}

/** A picture that is not a stencil, decoded by the first decoder that reads it.
 *  A picture painted on three hundred pages is decoded and charged ONCE, in the document's cache. Keyed by the stream:
 *  the decoders read the stream alone (the resources of the scope only NAME it; none resolves a colour space through
 *  them), so every scope gets the same result. */
function decodeCachedPicture(
  ctx: ReadContext,
  scope: { resources: PdfDictionary | undefined },
  name: string,
  stream: object,
): DecodedImageObject | undefined {
  const decode = (): DecodedImageObject | undefined =>
    decodeCcittImageObject(ctx.ourDoc, scope, name, IMAGE_KIND.GRAYSCALE_1BPP) ??
    decodeJpegImageObject(ctx.ourDoc, scope, name, { rgb: IMAGE_KIND.RGB_24BPP, rgba: IMAGE_KIND.RGBA_32BPP }) ??
    decodeFlateImageObject(ctx.ourDoc, scope, name, { rgb: IMAGE_KIND.RGB_24BPP, rgba: IMAGE_KIND.RGBA_32BPP });
  return resolveDocumentCache(ctx.ourDoc).getOrCompute<DecodedImageObject | undefined>(
    PICTURE,
    stream,
    // Never read `.data` here: on a JPEG it is a lazy accessor that decodes on first read, and the cache asks the
    // size on every insertion. The size follows the kind, not an average: four bytes per pixel would charge a
    // 1-bit CCITT page thirty-two times its size, past the cache ceiling, so it would never be kept.
    (decodedImage) => (decodedImage === undefined ? 0 : countCachedPictureBytes(decodedImage)),
    decode,
  );
}

/** Scans the operators for what makes a page a hidden-text candidate: an invisible text mode (`candidate`), a WHITE fill
 *  colour (text drawn in the page's colour, `glyph-positions.ts` « paint »), and an optional-content section
 *  named by `/OC` (`namesLayer`, which implies `candidate`). */
function scanHiddenCandidates(ops: readonly PdfOperator[]): { candidate: boolean; namesLayer: boolean } {
  let candidate = false;
  let namesLayer = false;
  for (const op of ops) {
    if (setsInvisibleTextMode(op) || setsWhiteFill(op)) candidate = true;
    if (namesOptionalContent(op)) {
      namesLayer = true;
      candidate = true;
    }
  }
  return { candidate, namesLayer };
}

/** `Tr` with an invisible text rendering mode (`INVISIBLE_TEXT_MODES`). */
function setsInvisibleTextMode(op: PdfOperator): boolean {
  if (op.operator !== "setTextRenderingMode") return false;
  const mode = Array.isArray(op.operands) ? ((op.operands[0] as number | undefined) ?? 0) : 0;
  return INVISIBLE_TEXT_MODES.has(mode);
}

/** A non-stroking colour set to white. */
const setsWhiteFill = (op: PdfOperator): boolean =>
  op.operator === "setFillRGBColor" &&
  Array.isArray(op.operands) &&
  typeof op.operands[0] === "string" &&
  op.operands[0].toLowerCase() === "#ffffff";

/** A `BDC /OC` that names an optional-content group (§8.11.3.2). */
const namesOptionalContent = (op: PdfOperator): boolean =>
  op.operator === "beginMarkedContentProps" &&
  Array.isArray(op.operands) &&
  op.operands[0] === "OC" &&
  op.operands[1] != null;

/** The document's optional-content configuration, read the first time a page asks for it, then kept. */
function createLayerConfigReader(document: PdfObjectsDocument): () => LayerConfig | undefined {
  let layerConfig: LayerConfig | undefined;
  let layersRead = false;
  return () => {
    if (!layersRead) {
      layerConfig = buildLayerConfig(document);
      layersRead = true;
    }
    return layerConfig;
  };
}

/** The glyph-space scale of a Type 3 font (`FontMatrix[0]`, read from our font object), `undefined` for any other
 *  font. */
const createFontScaleReader =
  (fontObjectOf: (name: string) => FontFacts | undefined): FontScaleOf =>
  (name) => {
    const font = fontObjectOf(name);
    if (font?.isType3Font !== true) return undefined;
    const scale = font.fontMatrix?.[0];
    return typeof scale === "number" && Number.isFinite(scale) && scale !== 0 ? scale : undefined;
  };

/** Is the font under this key the Symbol font? A font that cannot be read is not Symbol (ignorance, never a verdict). */
const createSymbolFontReader =
  (symbolVerdict: (name: string) => boolean): SymbolFontOf =>
  (name) =>
    symbolVerdict(name);

/** The layers' visibility for a page: every layer shows unless the page names an optional-content section. */
function createLayerVisibility(ctx: ReadContext, namesLayer: boolean): (group: unknown) => boolean {
  const config = namesLayer ? ctx.readLayerConfig() : undefined;
  return (group) => config?.isVisible(group) ?? true;
}

/** The weight of each run's font, read once per font. A font without an object has no known weight. */
function resolveRunWeights(fontObjectOf: (name: string) => FontFacts | undefined, runs: readonly PdfTextRun[]): void {
  const styleByFont = new Map<string, { weight: FontWeight; italic: boolean }>();
  for (const run of runs) {
    if (run.fontId === undefined) continue;
    const known = styleByFont.get(run.fontId);
    const font = known === undefined ? fontObjectOf(run.fontId) : undefined;
    const style = known ?? { weight: font?.weight ?? "unknown", italic: font?.italic === true };
    styleByFont.set(run.fontId, style);
    run.weight = style.weight;
    // The font's italic, or the matrix's (`glyph-runs.ts#shearedItalic`): the PDF says it one way or the other.
    run.isItalic = style.italic || run.isItalic === true;
  }
}

/** The pdf object number of a page, the prefix of its marked-content ids (`p<num>R[<gen>]`). */
const pageObjectIdOf = (entry: PdfPageEntry): string => `p${formatReferenceKey(entry.reference)}`;

/** The normalisation of the published text: NFKC, which folds the compatibility characters (ligatures, widths). */
const normalizeUnicode = (text: string): string => text.normalize("NFKC");

/** The first pass over one page: its operators, its fonts, its glyphs and its runs, all read from our document. */
export function readPageText(ctx: ReadContext, pageIndex: number): PageText {
  const entry = ctx.ourDoc.readPages()[pageIndex]!;
  const ops = readPageOperators(ctx.ourDoc, entry, ctx.memo);
  if (ops.length > PDF_MAX_OPERATORS_PER_PAGE)
    throw new ReaderError("FILE_UNSAFE", "the PDF has a page with too many drawing operations to be read");
  count(ctx.cost, "operatorsWalked", ops.length);
  const unreadObjects = ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR).length;

  const fonts = readPageFontFacts(ctx.ourDoc, entry);
  const fontObjectOf = (name: string): FontFacts | undefined => fonts.get(name);
  const symbolVerdict = (name: string): boolean => {
    const font = fonts.get(name);
    return font !== undefined && isDeclaredSymbolFont(font);
  };
  const fontScaleOf = createFontScaleReader(fontObjectOf);
  const symbolFontOf = createSymbolFontReader(symbolVerdict);
  const pageObjectId = pageObjectIdOf(entry);
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = entry.visibleBox;

  const { glyphs, hide, fontUnread, glyphsUnavailable } = readPageGlyphs(ops, ctx, fontScaleOf, symbolFontOf);
  // The operator reader closes a cut page with its marker: the operators past the cut already carry no glyph.
  const cut = glyphsUnavailable === undefined && ops.at(-1)?.operator === GLYPHS_CUT_OPERATOR;
  const sameFont = createSameFontTest(fonts);
  // A ring of letters set on a circle becomes the one line it spells (`pdf-circular-text.ts`), before any reading.
  const runs =
    glyphsUnavailable === undefined
      ? joinCircularText(
          groupGlyphsIntoRuns(glyphs, {
            pageObjectId,
            view: [x0, y0, x1, y1],
            normalize: normalizeUnicode,
            sameFont,
          }),
        )
      : [];
  resolveRunWeights(fontObjectOf, runs);
  const reference = glyphsUnavailable === undefined ? buildReferenceTextRuns(glyphs, pageObjectId) : [];
  // What the caller will never ask for is not kept: the runs and the reference are built, and the second pass reads `ops` and `glyphs` only for a
  // page its predicates select. Held for every page until the end, they were a few hundred megabytes on a long text document.
  return {
    index: pageIndex,
    ops: ctx.keepOps ? ops : [],
    fonts,
    ...(hide !== undefined ? { hide } : {}),
    glyphs: ctx.keepGlyphs ? glyphs : [],
    ...(glyphsUnavailable !== undefined ? { glyphsUnavailable } : {}),
    ...(fontUnread ? { fontUnread: true as const } : {}),
    ...(cut ? { textCut: true as const } : {}),
    ...(unreadObjects > 0 ? { unreadObjects } : {}),
    runs,
    reference,
  };
}

/** The glyphs of a page, or why they could not be built. A glyph of a font we could not read, which the filter of the
 *  published text would have KEPT (`fontUnread`), is only computed when the glyphs were built: a page whose whole text
 *  is unread keeps that reason. */
function readPageGlyphs(
  ops: PdfOperator[],
  ctx: ReadContext,
  fontScaleOf: FontScaleOf,
  symbolFontOf: SymbolFontOf,
): {
  glyphs: GlyphFragment[];
  hide: HidePolicy | undefined;
  fontUnread: boolean;
  glyphsUnavailable: PdfTextUnreadReason | undefined;
} {
  try {
    return { ...buildPageGlyphs(ops, ctx, fontScaleOf, symbolFontOf), glyphsUnavailable: undefined };
  } catch (error) {
    // NOT narrowed: the page is published without its text rather than failing the document, and the loss
    // is SAID — the error is classified into a closed word, then dropped (a native error can carry what the file chose).
    return {
      glyphs: [],
      hide: undefined,
      fontUnread: false,
      glyphsUnavailable: classifyTextUnreadReason(error),
    };
  }
}

/** Do two resource names name one font? Two names of one font object are one font (`readPageFontFacts` shares the
 *  object between them). */
function createSameFontTest(
  fonts: ReadonlyMap<string, FontFacts>,
): (a: string | undefined, b: string | undefined) => boolean {
  return (a, b) => {
    if (a === b) return true;
    const fontObjectA = a === undefined ? undefined : fonts.get(a);
    return fontObjectA !== undefined && fontObjectA === (b === undefined ? undefined : fonts.get(b));
  };
}

/** Why a page's glyphs could not be built, CLASSIFIED from the error by its class, code or closed tag — never by its
 *  message, which is dropped. An abstention of the glyph builder is `unsupported`; a bound of ours that bit is `limit`
 *  (`FILE_UNSAFE`, or a bound of the object reader); any other refusal of ours is `damaged`; anything else `unexpected`. */
export function classifyTextUnreadReason(error: unknown): PdfTextUnreadReason {
  if (error instanceof GlyphBuilderAbstention) return "unsupported";
  if (error instanceof PdfObjectsRefusal) return IS_BOUND_REFUSAL[error.reason] ? "limit" : "damaged";
  if (error instanceof ReaderError) {
    if (error.code === "FILE_UNSAFE") return "limit";
    if (error.code === "EXTRACT_FAILED") return "damaged";
  }
  return "unexpected";
}

/** The glyphs of a page's operators, and the hide policy when the page holds hidden-text candidates. The operators are walked ONCE: the policy is
 *  decided from the glyphs read, then the same glyphs are filtered by it (a second walk doubled the cost of every page of an OCR'd scan). */
function buildPageGlyphs(
  ops: PdfOperator[],
  ctx: ReadContext,
  fontScaleOf: FontScaleOf,
  symbolFontOf: SymbolFontOf,
): { glyphs: GlyphFragment[]; hide: HidePolicy | undefined; fontUnread: boolean } {
  const { candidate, namesLayer } = scanHiddenCandidates(ops);
  const isLayerVisible = candidate ? createLayerVisibility(ctx, namesLayer) : undefined;
  const all = readGlyphs(ops, isLayerVisible, fontScaleOf, symbolFontOf);
  const hide: HidePolicy | undefined =
    isLayerVisible === undefined ? undefined : { isLayerVisible, shouldDropModeHidden: shouldDropModeHidden(all) };
  return { glyphs: filterGlyphs(all, hide), hide, fontUnread: isUnreadFontKept(all, hide) };
}

/** The pictures of a page the caller asked for: those we decode, and the names painted (an unpainted name is not a failure). */
function readPagePictures(
  text: PageText,
  ctx: ReadContext,
  wantsOps: boolean,
): {
  ops: PdfOperator[];
  decoded: ReadonlyMap<string, unknown>;
  painted: ReadonlySet<string>;
  refusals: ReadonlyMap<string, PictureRefusal>;
} {
  if (!wantsOps) return { ops: [], decoded: new Map(), painted: new Set(), refusals: new Map() };
  const ops = splitStencilsByColour(text.ops);
  // A stencil (`paintImageMaskXObject`) counts as painted: a picture that leaves the page must be able to SAY why
  // (`findImageRefusal`).
  const painted = new Set(
    ops
      .filter((op) => op.operator === "paintImageXObject" || op.operator === "paintImageMaskXObject")
      .map((op) => String((op.operands as unknown[])[0])),
  );
  return { ...decodePagePictures(ctx, ops), painted, ops };
}

/** The declared reading order and the notes of the page's structure tree, and the reference cycles with their notes marked. */
function readPageStructure(
  text: PageText,
  ctx: ReadContext,
  entry: PdfPageEntry,
): { declaredOrder: string[]; noteIds: Set<string>; reference: PdfReferenceTextRun[] } {
  const declared = readDeclaredStructure(ctx.ourDoc, entry);
  const declaredOrder: string[] = [...(declared?.declaredOrder ?? [])];
  const noteIds = new Set<string>(declared?.noteIds ?? []);
  const reference = noteIds.size === 0 ? text.reference : text.reference.map((cycle) => markNoteCycle(cycle, noteIds));
  return { declaredOrder, noteIds, reference };
}

const markNoteCycle = (cycle: PdfReferenceTextRun, noteIds: ReadonlySet<string>): PdfReferenceTextRun =>
  cycle.markedContentId !== undefined && noteIds.has(cycle.markedContentId)
    ? { ...cycle, isInNote: true as const }
    : cycle;

/** What the caller asked for this page: its glyphs (which imply its operators), or its operators. */
function readPageWants(
  text: PageText,
  pageIndex: number,
  wants: PageWants,
): { wantsGlyphs: boolean; wantsOps: boolean } {
  const wantsGlyphs = wants.shouldKeepGlyphs?.(pageIndex, text.runs, wants.allRuns, wants.allHasText) === true;
  const wantsOps =
    wantsGlyphs || wants.shouldKeepOperators?.(pageIndex, text.runs, wants.allRuns, wants.allHasText) === true;
  return { wantsGlyphs, wantsOps };
}

/** The page box of the view, as the page's `width`, `height` and `bottom`. */
function readPageBox(entry: PdfPageEntry): { width: number; height: number; bottom: number } {
  const [vx0 = 0, vy0 = 0, vx1 = 0, vy1 = 0] = entry.visibleBox;
  return { width: Math.abs(vx1 - vx0), height: Math.abs(vy1 - vy0), bottom: Math.min(vy0, vy1) };
}

/** Second pass over one page: what the caller's predicates ask for (operators, images, glyphs), the declared reading
 *  order and the notes of the structure tree, and the links. */
export function readPageSource(text: PageText, pageIndex: number, wants: PageWants, ctx: ReadContext): PdfSourcePage {
  const { runs, hide } = text;
  const { wantsGlyphs, wantsOps } = readPageWants(text, pageIndex, wants);
  const { ops, decoded, painted, refusals } = readPagePictures(text, ctx, wantsOps);
  const entry = ctx.ourDoc.readPages()[pageIndex]!;
  const { declaredOrder, noteIds, reference } = readPageStructure(text, ctx, entry);
  const links = runs.length === 0 ? [] : readPageLinkAnnotations(ctx.ourDoc, entry);
  const glyphs = wantsGlyphs ? text.glyphs : [];
  if (wantsGlyphs) count(ctx.cost, "glyphFragments", glyphs.length);

  const store = { get: (name: string) => decoded.get(name) };
  return {
    ...readPageBox(entry),
    runs,
    hasText: hasReadableText(linesFromItems(runs)),
    operators: wantsOps ? ops : [],
    ...(hide !== undefined ? { isLayerVisible: hide.isLayerVisible } : {}),
    readImage: (name: string) => readImageObject(store, name, IMAGE_KIND),
    findImageFailure: (name: string) =>
      painted.has(name) && readImageObject(store, name, IMAGE_KIND) === undefined ? "unreadable" : undefined,
    findImageRefusal: (name: string) => (painted.has(name) ? refusals.get(name) : undefined),
    findImageReference: (name: string) => readImageRef(store, name),
    glyphs,
    ...(text.glyphsUnavailable !== undefined ? { glyphsUnavailableReason: text.glyphsUnavailable } : {}),
    ...(text.fontUnread === true ? { hasUnreadFont: true as const } : {}),
    ...(text.textCut === true ? { hasCutText: true as const } : {}),
    ...(text.unreadObjects !== undefined ? { unreadObjects: text.unreadObjects } : {}),
    ...(declaredOrder.length > 0 ? { declaredOrder: hoistAgainstTree(declaredOrder, runs) } : {}),
    ...(noteIds.size > 0 ? { noteIds } : {}),
    reference,
    links,
  };
}

/** The document, read ONCE by our reader. A file our reader refuses is refused here: there is no second reader.
 *  An encrypted file that needs a password we do not have is named as such (the reader refuses it with the reason
 *  "encrypted"). Any other refusal keeps the message we compose for a damaged file, and carries OUR reason on `cause`
 *  for a tool to read. */
function openDocumentOrRefuse(bytes: Uint8Array): ReturnType<typeof openGlyphSource> {
  try {
    return openGlyphSource(bytes);
  } catch (error) {
    if (error instanceof PdfObjectsRefusal && error.reason === "encrypted") {
      throw new ReaderError("DOCUMENT_PASSWORD_PROTECTED", "this PDF is protected by a password");
    }
    // Every refusal arrives here as this one message, so without its reason `xref-syntax`, `startxref-missing` and
    // `stream-decode` would be indistinguishable. The reason is OUR OWN word, from a closed vocabulary
    // (`pdf-objects/refusal.ts`), so it may travel: it rides on `cause`, which never reaches the message. The displayed
    // text stays the one we compose, and its test pins it.
    throw new ReaderError(
      "EXTRACT_FAILED",
      "the file is damaged or is not a valid PDF",
      undefined,
      error instanceof PdfObjectsRefusal ? { cause: error } : undefined,
    );
  }
}

/** The pages of a document, with what the caller's predicates ask of each, its outline and its facts. */
export async function readPdfSource(bytes: Uint8Array, options: ReadPdfSourceOptions = {}): Promise<PdfSource> {
  const { onOpen, shouldKeepOperators, shouldKeepGlyphs, cost, firstPages } = options;
  count(cost, "documentOpens");
  const opened = openDocumentOrRefuse(bytes);
  const pageCount = opened.document.readPages().length;
  // Before any page is read — see `onOpen`.
  onOpen?.(pageCount);

  // §14.3.3: the document information carries no text. A refusal of ours while reading it leaves `info` absent, and the
  // read goes on. The outline absorbs its own nodes (`pdf-outline.ts`).
  const info = readOptionalPart(() => readDocumentInfo(opened.document, bytes));
  const outline = readOutline(opened.document);
  const ctx: ReadContext = {
    file: bytes,
    cost,
    ourDoc: opened.document,
    memo: opened.memo,
    readLayerConfig: createLayerConfigReader(opened.document),
    keepOps: shouldKeepOperators !== undefined || shouldKeepGlyphs !== undefined,
    keepGlyphs: shouldKeepGlyphs !== undefined,
  };

  const texts: PageText[] = [];
  for (let pageIndex = 0; pageIndex < Math.min(pageCount, firstPages ?? pageCount); pageIndex++)
    texts.push(readPageText(ctx, pageIndex));

  const allRuns = texts.map((text) => text.runs);
  const allHasText = allRuns.map((runs) => hasReadableText(linesFromItems(runs)));
  const wants: PageWants = { shouldKeepOperators, shouldKeepGlyphs, allRuns, allHasText };
  const pages: PdfSourcePage[] = texts.map((text, pageIndex) => {
    const page = readPageSource(text, pageIndex, wants, ctx);
    // The page holds what it was given; the first pass's copy goes, so a page the caller dropped is freed before the next is read.
    text.ops = [];
    text.glyphs = [];
    return page;
  });
  return {
    pages,
    document: opened.document,
    ...(info !== undefined ? { info } : {}),
    ...(outline !== undefined ? { outline } : {}),
  };
}
