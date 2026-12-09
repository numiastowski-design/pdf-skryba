/** The adapter of table detection to our reader: turns the decoded operators and text runs of a page into the segments
 *  and fragments the pure geometry accepts (`layout/geometry.ts`), combines the detection stages into page grids, and
 *  takes a few page-level decisions that need those operators: the OCR text layer (`FULL_PAGE_IMAGE_COVERAGE`), inline
 *  image or block (`INLINE_IMAGE_MAX_HEIGHT_RATIO`, PNG encoding of the inline ones), the bounded column cut above the
 *  grids (`boundedCutAboveGrids`), the boxes-in-voids rule, and the second opinion on a grid (`gridHoldsItsContent`).
 *  NOT here: the tolerances and what counts as a grid (`layout/geometry.ts`), nor how a grid becomes a table block
 *  (`extractor/pdf-table-render.ts`).
 *
 *  THIS IS THE COUPLED SIDE OF THE BOUNDARY, and it is deliberate: the pure geometry never sees an operator, only
 *  segments and fragments, so it stays testable without a PDF. The detection itself writes no page; the inline-image PNGs
 *  and the bounded column cut it computes are published by the stages that read its signals. */

import { computeMaximum, computeMinimum } from "../lib/extent";
import { type ExtractionCost } from "./extraction-cost";
import { NOT_PAINTED_MODES } from "./glyph-positions";
import { toFragment, type LostPlace } from "./pdf-model";
import {
  GRAPHICS_STATE_MAX_DEPTH,
  GraphicsStateStack,
  HiddenLayerStack,
  readFormBBox,
  readFormMatrix,
  type PdfOperator,
  type PdfPathOperand,
} from "./pdf-ops";
import { formWindow } from "./pdf-form-window";
import type { PictureRefusal } from "doc-ir";
import { createEncodeBudget, encodeWindow, pictureCrop, type EncodeBudget, type PictureCrop } from "./pdf-image-window";
import { readPdfSource, type PdfSource, type PdfSourcePage } from "./pdf-source";
import { encodePng } from "doc-ir/internal";

import type { PdfTableDetection } from "../layout/geometry";
import {
  assignFragmentsToCells,
  buildGridFromAlignedRows,
  buildGridsFromVectorLines,
  removeImageFrames,
  findCellsByIntersection,
  isBoxesInVoidsRegion,
  classifyLineSegment,
  detectAlignedColumns,
  findDominantTextSize,
  detectColumnGutter,
  groupFragmentsIntoVisualLines,
  hasRepeatedSecondRhythm,
  hasWeakTabularitySignal,
  identifyAlignedTableLines,
  looksLikeTextColumns,
  applyMatrix,
  positionKey,
  subpathsToSegments,
  composeMatrix,
  IDENTITY_MATRIX,
  type CellRect,
  type ClassifiedLine,
  type Matrix2D,
  type MergeMap,
  type PdfTableOrigin,
  type Fragment,
  type LineSegment,
  type TableGrid,
} from "../layout/geometry";
import { findHiddenRepaintFills, type PaintedBox } from "../layout/hidden-repaints";
import { detectMergedCells } from "../layout/merged-cells";
import {
  imageMark,
  MAX_VISIBLE_MARKS,
  cutToClip,
  narrowClip,
  paintedPathMarks,
  segmentInClip,
  shadingMark,
  type MarkBox,
  type VisibleMark,
} from "./pdf-visible-marks";
import { foldGridRowEdges, foldGridShadingEdges } from "../layout/shading-edges";
import { withoutUnderlines } from "../layout/underlines";
import { mergeDoubledBoundaries } from "../layout/straddled-boundaries";

export { GRAPHICS_STATE_MAX_DEPTH };

/**
 * Share of the page area that a SINGLE image must cover to count as "the page is a scan".
 *
 * **Starting value to calibrate, NOT a measurement.** The reasoning: an archive scan is drawn edge to edge or with a
 * margin of a few millimetres, so 90 to 100%; a logo, a stamp or a signature weigh a few percent; a generous decorative
 * illustration rarely exceeds 60%.
 *
 * This threshold is NOT the real protection against the false positive — the condition "no visible text on the page" is.
 * An invisible watermark (text rendering mode 3, ISO 32000-1 §9.3.6) laid over a perfectly readable contract satisfies
 * "invisible text exists"; it does not satisfy "all the text is invisible".
 *
 * Known limit: a scan emitted in STRIPS (several images per page) has no single image above the threshold, and is
 * therefore not detected. Handling the union of the areas would require handling overlaps — not done.
 */
const FULL_PAGE_IMAGE_COVERAGE = 0.8;

/** A painted image, identified by its resource name and its footprint in page coordinates. */
interface ImageBox {
  name: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** The drawn length of the image's OWN horizontal edge, in points: the unit square's x axis through the CTM,
   *  `hypot(a, b)` (an image is painted in the unit square, ISO 32000-1 §8.9.4). Equals `xMax - xMin` for an upright
   *  image; for a quarter-turned one the box width is its drawn HEIGHT, while the published bytes are never rotated. */
  drawnWidth: number;
  /** Painted inside an `/Artifact` marked-content sequence — see `walkPage`. */
  isArtifact: boolean;
  /** The window its clip cuts in it, when it cuts one (`pdf-image-window.ts`): the box above is already that window. */
  crop?: PictureCrop;
}

/** Beyond this height, expressed in multiples of the page's body text, an image is no longer a marker within a sentence
 *  but a block. Starting value to calibrate, from a single document: legend badges at 1.03 times the body, a signature
 *  image at 6.5. */
const INLINE_IMAGE_MAX_HEIGHT_RATIO = 2;

/** Two column boundaries of a vector grid at most this far apart (pt, inclusive), with no fragment centre between them,
 *  are the doubled edge of ONE thick rail and merge (`layout/straddled-boundaries.ts`). Starting value to calibrate,
 *  between doubled rails (up to 3.84 pt) and the narrowest real column with text (4.73 pt, kept by the fragment-centre
 *  guard anyway). The value is ALSO capped by geometry: an inner merge lands at the pair's midpoint, and
 *  `merged-cells.ts` only recognises a boundary within `SAME_POSITION_PT` of a painted stroke — past twice that, the
 *  midpoint belongs to no stroke and every row reads a colspan across it, collapsing the table. */
const DOUBLED_RAIL_MAX_GAP_PT = 4;

/** How far it is worth LOOKING at a pair of tight boundaries (the short-circuit below). It is not a decision threshold:
 *  beyond `DOUBLED_RAIL_MAX_GAP_PT`, only a pair that TEXT CROSSES collapses, and crossed slivers stay under this width.
 *  Starting value to calibrate. */
const MAX_NARROW_COLUMN_LOOK_PT = 12;

/** A filled rectangle inside a strictly larger one of the SAME colour, within this many pt on each edge, is an invisible
 *  repaint: its edges are not row boundaries (`layout/hidden-repaints.ts`). Starting value to calibrate, between the
 *  overshoot of a band past its container (0.12 pt) and the inset of a band in its frame (2.88 pt). */
const REPAINT_CONTAINMENT_LIMIT_PT = 0.3;

/** A hidden repaint SPANS its container: the container is at most twice this wider (left plus right insets). Starting
 *  value to calibrate, between the insets of real repaints (up to 5.4 pt per side) and a same-colour nested cell shading,
 *  far narrower than its frame, whose edges may be a form's only row structure. */
const REPAINT_MAX_INSET_PT = 8;

/** A hidden repaint is also at least this fraction of its container's width. Starting value to calibrate, in the middle
 *  of the gap between the tick mark of a small swatch (0.25) and the narrowest real repaint (0.83). */
const REPAINT_WIDTH_RATIO_LIMIT = 0.5;

/**
 * The PIXELS of a page image, encoded as PNG. Returns `undefined` as soon as anything is missing — absent object,
 * unhandled pixel format, inconsistent dimensions: a half-read image would be published as an image, hence "plausible and
 * wrong". The reading of the image XObject lives in `./pdf-images`; only the encoding is here.
 */
function encodeImageObject(
  page: PdfSourcePage,
  box: ImageBox,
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
  /** See `ImageBox.drawnWidth`. */
  drawnWidth: number;
  /** See `ImageBox.isArtifact`. */
  isArtifact: boolean;
  /** See `ImageBox.crop`. */
  crop?: PictureCrop;
}

/** A FILLED rectangle with its colour. Data bars are nothing but a run of these, and nothing in the text signals them.
 *  The colour arrives as a hex STRING (`"#f80a0a"`), never as three numbers. */
type FilledRect = PaintedBox;

/** What one walk over a page's operators returns. */
interface PageWalk {
  segments: LineSegment[];
  /** ALL the solid rectangles of the page, colour included.
   *
   *  ⚠️ **WHITE CANNOT BE DISCARDED**: a legend may name white "not assessed", so a white fill IS data. What distinguishes
   *  a cell background from a data fill is therefore not its colour but its GEOMETRY — a background hugs the boundaries
   *  of its cell, a data fill lives strictly inside. The sorting is done where the grid is known, never here. */
  filled: FilledRect[];
  /** The painted images of the page, with their footprint and object name.
   *  None is read yet: only their POSITION is known here. */
  imageBoxes: ImageBox[];
  /** The page carries text AND all that text is invisible AND an image
   *  covers the page. All three together, never one alone. */
  hasOcrLayer: boolean;
  /** What the eye sees painted, cut to its clip: fills, stroke sides, images, shadings (`./pdf-visible-marks`). Nothing
   *  of a switched-off layer. Only when asked (`collectVisible`): undefined otherwise, and undefined past
   *  `MAX_VISIBLE_MARKS` (then `visibleOverflow`), never a truncated list. */
  visible?: VisibleMark[];
  visibleOverflow: boolean;
}

/** What a caller asks of `walkPage` beyond what every caller gets. */
export interface WalkOptions {
  /** Collect the visible marks (the page columns need them; table detection does not). */
  collectVisible?: boolean;
}

/** The path-painting operators (ISO 32000-1 §8.5.3), BY the names our operator decoding gives them: `S`, `s`, `f`/`F`,
 *  `f*`, `B`, `B*`, `b`, `b*`. A path ended by `n` alone is not painted. */
const PAINT_OPS = new Set([
  "stroke",
  "closeStroke",
  "fill",
  "eoFill",
  "fillStroke",
  "eoFillStroke",
  "closeFillStroke",
  "closeEOFillStroke",
]);
const FILL_OPS = new Set(["fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke"]);
const STROKE_OPS = new Set([
  "stroke",
  "closeStroke",
  "fillStroke",
  "eoFillStroke",
  "closeFillStroke",
  "closeEOFillStroke",
]);

/** Bounding box of every point of the subpaths under `matrix`, by a loop (no argument-count limit, unlike
 *  `Math.max(...xs)`); `undefined` when there is no point. */
function boundingBox(
  subpaths: readonly (readonly { x: number; y: number }[])[],
  matrix: Matrix2D,
): { xMin: number; xMax: number; yMin: number; yMax: number } | undefined {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let hasPoint = false;
  for (const subpath of subpaths) {
    for (const point of subpath) {
      const mapped = applyMatrix(matrix, point.x, point.y);
      xMin = Math.min(xMin, mapped.x);
      xMax = Math.max(xMax, mapped.x);
      yMin = Math.min(yMin, mapped.y);
      yMax = Math.max(yMax, mapped.y);
      hasPoint = true;
    }
  }
  return hasPoint ? { xMin, xMax, yMin, yMax } : undefined;
}

/** The part of the graphics state `walkPage` reads. The line width AND THE FILL COLOUR are part of the graphics state
 *  just like the CTM (ISO 32000-1 §8.4.1, table 52): saved and restored with it by `q`/`Q`, never tracked on the side —
 *  a colour set inside a `q`…`Q` must not paint a later fill. So is the text rendering mode (§9.3.6). `fillAlpha` is the
 *  constant alpha `ca` an ExtGState sets (`gs`, §8.4.5), saved and restored with the rest. */
interface WalkState {
  matrix: Matrix2D;
  textMode: number;
  lineWidth: number;
  fillColor: string;
  fillAlpha: number;
  /** The stroke constant alpha `CA` (§8.4.5), and the clip in force (§8.5.4, as a box): both part of the graphics
   *  state, saved and restored with it. Read for the visible marks only (`./pdf-visible-marks`). */
  strokeAlpha: number;
  clip: MarkBox | undefined;
  /** The fill colour is in a space we do not convert (`setFillColourUnknown`). Read for the visible marks only: the fill
   *  colour of `filled` keeps its old meaning. */
  isFillUnknown: boolean;
}

/** What one walk over a page's operators carries from one operator to the next, and what it collects. */
interface PageWalker {
  stack: GraphicsStateStack<WalkState>;
  /** ⚠️ MARKED CONTENT HAS ITS OWN STACK, which is NOT the graphics state: `BDC`/`BMC`…`EMC` (ISO 32000-1 §14.6) nest
   *  independently of `q`/`Q`. So we push on the side, one boolean per level — "is this level an /Artifact?".
   *
   *  WHY WE TRACK IT (§14.8.2.2.2, table 330). Running headers and footers "shall be identified as Pagination
   *  artifacts": an artifact is not author content and leaves the reading order. The document itself declares it — no
   *  threshold, no geometry, no repetition. Nothing is removed on this basis: the images the document declares as
   *  artifacts are published like the others. */
  markedIsArtifact: boolean[];
  /** Number of open Artifact levels, kept beside the stack so an image test is O(1). */
  artifactDepth: number;
  /** Optional-content levels (§8.11), beside the artifact stack (same independence from `q`/`Q`). */
  layers: HiddenLayerStack;
  pageArea: number;
  pageWidth: number;
  pageHeight: number;
  segments: LineSegment[];
  filled: FilledRect[];
  /** For each pure fill (no stroke), the range of `segments` its four edges produced, so the edges of a hidden repaint can be
   *  dropped at the end of the page, once every fill is known. */
  fillEdges: { fill: FilledRect; from: number; to: number }[];
  imageBoxes: ImageBox[];
  /** Undefined when not collected or past the cap (`visibleOverflow`). */
  visible: VisibleMark[] | undefined;
  visibleOverflow: boolean;
  visibleTextOps: number;
  invisibleTextOps: number;
  maxImageCoverage: number;
}

/** An opacity an ExtGState sets (`ca` fill, `CA` stroke): it arrives as `[[key, value], …]`; the last one wins.
 *  `current` when it sets none. */
function alphaOf(args: unknown, current: number, key: "ca" | "CA"): number {
  let alpha = current;
  const entries = (args as unknown[] | null)?.[0];
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (Array.isArray(entry) && entry[0] === key && typeof entry[1] === "number") alpha = entry[1];
    }
  }
  return alpha;
}

/** The operators that change the graphics state: `q`/`Q`, form XObjects, `cm`, `w`, the fill colour, `gs`, `Tr`. */
function applyStateOp(op: string, args: unknown, walker: PageWalker): void {
  const { stack } = walker;
  const state = stack.current;
  switch (op) {
    case "save":
      stack.save();
      return;
    case "restore":
    case "paintFormXObjectEnd":
      stack.restore();
      return;
    case "paintFormXObjectBegin": {
      // A form XObject runs in its own graphics state, and its /Matrix is concatenated to the CTM before its content
      // (ISO 32000-1 §8.10.1). 🔴 Past the depth cap the form is not isolated; its End is paired the same way.
      // Its /BBox clips what it draws (same section): read through the new CTM, it narrows the clip in force.
      const formMatrix = readFormMatrix(args);
      stack.form((current) => {
        const matrix = formMatrix === undefined ? current.matrix : composeMatrix(formMatrix, current.matrix);
        return { ...current, matrix, clip: formWindow(readFormBBox(args), matrix, current.clip) };
      });
      return;
    }
    case "transform":
      // `cm` (§8.4.4): the operand matrix is concatenated to the CTM, already decoded into one shape.
      state.matrix = composeMatrix(args as Matrix2D, state.matrix);
      return;
    case "setLineWidth":
      state.lineWidth = (args as number[])[0] ?? state.lineWidth;
      return;
    case "setFillRGBColor":
      // The colour arrives as a hexadecimal STRING (`"#f80a0a"`), never as three numbers.
      state.fillColor = String((args as string[])[0] ?? state.fillColor);
      state.isFillUnknown = false;
      return;
    case "setFillColourUnknown":
      state.isFillUnknown = true;
      return;
    case "setGState":
      state.fillAlpha = alphaOf(args, state.fillAlpha, "ca");
      state.strokeAlpha = alphaOf(args, state.strokeAlpha, "CA");
      return;
    case "setTextRenderingMode":
      state.textMode = (args as number[])[0] ?? 0;
      return;
    default:
      // Any other operator leaves the part of the graphics state the walk reads unchanged.
      return;
  }
}

/** `BDC`/`BMC` and `EMC` (§14.6): the artifact stack and the optional-content stack move together. */
function applyMarkedContentOp(
  op: string,
  args: unknown,
  walker: PageWalker,
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): void {
  if (op === "endMarkedContent") {
    if (walker.markedIsArtifact.pop() === true) walker.artifactDepth -= 1;
    walker.layers.leave();
    return;
  }
  const isArtifact = Array.isArray(args) && args[0] === "Artifact";
  walker.markedIsArtifact.push(isArtifact);
  if (isArtifact) walker.artifactDepth += 1;
  walker.layers.enter(op, args, isLayerVisible);
}

/** A text-showing operator counts as visible or invisible text (by its text rendering mode), unless it sits in an
 *  optional-content group that is switched off. */
function countShownText(walker: PageWalker): void {
  if (walker.layers.isHidden) return;
  if (NOT_PAINTED_MODES.has(walker.stack.current.textMode)) walker.invisibleTextOps += 1;
  else walker.visibleTextOps += 1;
}

/** An image is painted in the unit square (ISO 32000-1 §8.9.4): the determinant of the CTM IS its area in points, and
 *  its box is the unit square's two opposite corners through the CTM, cut to the clip: the page shows that much of it
 *  (07/12/2026, `pdf-image-window.ts`; `31-Guide` p1, a transparent sheet 172.5 pt wide around a logo its clip keeps
 *  71.3 pt of, whose foot reached into the title). A clip that keeps nothing leaves the box whole. The resource name is
 *  what will later fetch its pixels — here we only note where it is, never what it is worth. */
function recordImage(walker: PageWalker, args: unknown): void {
  const state = walker.stack.current;
  const { a, b, c, d } = state.matrix;
  const area = Math.abs(a * d - b * c);
  if (walker.pageArea > 0) walker.maxImageCoverage = Math.max(walker.maxImageCoverage, area / walker.pageArea);

  if (walker.visible !== undefined && !walker.layers.isHidden) {
    const mark = imageMark(state);
    if (mark !== undefined) addMarks(walker, [mark]);
  }
  const name = (args as unknown[])[0];
  if (typeof name === "string") {
    const origin = applyMatrix(state.matrix, 0, 0);
    const corner = applyMatrix(state.matrix, 1, 1);
    const sheet = {
      xMin: Math.min(origin.x, corner.x),
      xMax: Math.max(origin.x, corner.x),
      yMin: Math.min(origin.y, corner.y),
      yMax: Math.max(origin.y, corner.y),
    };
    const shown = cutToClip(sheet, state.clip) ?? sheet;
    const crop = pictureCrop(state.matrix, shown);
    walker.imageBoxes.push({
      name,
      ...shown,
      drawnWidth: Math.hypot(a, b) * (crop === undefined ? 1 : crop.right - crop.left),
      isArtifact: walker.artifactDepth > 0,
      ...(crop === undefined ? {} : { crop }),
    });
  }
}

/** The thickness of a painted path. THE THICKNESS CANNOT BE READ ON THE SEGMENT, it only lives in the path it comes from:
 *  `subpathsToSegments` reduces a filled rectangle to its four edges, so a cell background reaches the detector as TWO
 *  thin horizontals, indistinguishable from a rule. It is here, and only here, that the distinction still exists.
 *
 *  A STROKED path carries the thickness of its stroke (the line width through the CTM), whatever its shape — the outline
 *  of a rectangle is made of four rules. A FILLED path carries the smallest dimension of its box: its flat-fill
 *  thickness, lying or standing. */
function pathThickness(strokes: boolean, subpaths: PdfPathOperand["subpaths"], state: WalkState): number {
  const { a, b, c, d } = state.matrix;
  const scale = Math.sqrt(Math.abs(a * d - b * c));
  const thickness = state.lineWidth * scale;
  if (strokes) return thickness;
  const box = boundingBox(subpaths, state.matrix);
  return box === undefined ? 0 : Math.min(box.xMax - box.xMin, box.yMax - box.yMin);
}

/** Adds marks under the cap: past `MAX_VISIBLE_MARKS` the page's marks are dropped and the page flagged, never kept
 *  truncated (a truncated list would show whites that are not there). */
function addMarks(walker: PageWalker, marks: readonly VisibleMark[]): void {
  if (walker.visible === undefined) return;
  if (walker.visible.length + marks.length > MAX_VISIBLE_MARKS) {
    walker.visible = undefined;
    walker.visibleOverflow = true;
    return;
  }
  for (const mark of marks) walker.visible.push(mark);
}

/** How far inside the sheet's edges a fill may stop and still be the page's background. Starting value to calibrate: the
 *  page backgrounds seen (Canva booklet, fixture 26) cover the sheet exactly; the closest real panel measured, a coloured
 *  cover page (NSERC plan p5), leaves margins of tens of points. */
const PAGE_EDGE_TOLERANCE_PT = 2;

/** Is this fill box the page's background — the whole sheet, edge to edge? Its sides are then no table lines (decided
 *  06/12/2026): a Canva booklet paints a white rectangle the size of each page, whose four sides made one table of the
 *  whole page and swallowed its titles and the column beside a picture. Only a FILL: a stroked page border is drawn,
 *  visible. Judged on size alone, so the page's origin does not matter. */
function isPageBackground(
  box: { xMin: number; xMax: number; yMin: number; yMax: number } | undefined,
  walker: PageWalker,
) {
  return (
    box !== undefined &&
    walker.pageWidth > 0 &&
    walker.pageHeight > 0 &&
    box.xMax - box.xMin >= walker.pageWidth - PAGE_EDGE_TOLERANCE_PT &&
    box.yMax - box.yMin >= walker.pageHeight - PAGE_EDGE_TOLERANCE_PT
  );
}

/** A painted path gives its segments, and, when it is filled, the fill itself. A path whose painting operator is not a
 *  known one (a clipping path ended by `n`) is not painted, so no segments come from it. */
function recordPath(walker: PageWalker, args: unknown): void {
  const path = args as PdfPathOperand;
  const { paint, subpaths } = path;
  const state = walker.stack.current;
  // The painting shows under the OLD clip; a `W` before it narrows the clip only after it (§8.5.4).
  if (walker.visible !== undefined && paint !== undefined && PAINT_OPS.has(paint) && !walker.layers.isHidden)
    addMarks(walker, paintedPathMarks(path, state, walker.pageArea, MAX_VISIBLE_MARKS - walker.visible.length + 1));
  const { clip } = state;
  if (path.clip === true) state.clip = narrowClip(path, state);
  if (paint === undefined || !PAINT_OPS.has(paint)) return;
  // NOTHING THE READER DOES NOT SEE REACHES THE GRID (decided 05/12/2026: clean everything invisible): a
  // stroke at stroke opacity 0 or a fill at fill opacity 0 leaves no ink (`=== 0` is an exact value, not a threshold; a
  // PARTIAL opacity is deliberately NOT decided: nothing to calibrate on), and only the part inside the clip in force (a
  // clipping path, a form's /BBox: §8.5.4, §8.10.1) shows. Real case: a datasheet places a whole CAD sheet and shows one
  // window of it (sd-4979761 p5): its hidden strokes drew a false table over the page.
  // Still counted, decided apart: colour on colour (a white fill on the bare paper took the shaded cells of real Word
  // tables, 22 x 2, report 16, and glued words, « approach.This », 05/12/2026).
  const strokes = STROKE_OPS.has(paint) && state.strokeAlpha !== 0;
  const fills = FILL_OPS.has(paint) && state.fillAlpha !== 0;
  if (!strokes && !fills) return;
  const edgesFrom = walker.segments.length;
  const whole = boundingBox(subpaths, state.matrix);
  // A loop, not a spread: a spread of a huge path overflows the argument limit.
  if (strokes || !isPageBackground(whole, walker))
    for (const segment of subpathsToSegments(subpaths, state.matrix, pathThickness(strokes, subpaths, state))) {
      const shown = segmentInClip(segment, clip);
      if (shown !== undefined) walker.segments.push(shown);
    }

  // THE FLAT FILL ITSELF, kept in addition to its edges. A flat fill carries a datum that the text does not carry — the
  // bars of a chart table, the legend dots — and its colour survives nowhere else. A fill at zero opacity is none: a
  // producer may end each page with invisible rectangles (`ca 0`, initial colour black) that would come out as black
  // panels.
  if (fills) {
    const box = whole === undefined ? undefined : cutToClip(whole, clip);
    // A DEGENERATE FILL CARRIES NO INK, and documents produce many: a bar encodes ALL its levels, including those whose
    // share is nil, and a curve read as one point leaves a dot of no area.
    if (box !== undefined && box.xMax - box.xMin > 0 && box.yMax - box.yMin > 0) {
      const fill = { color: state.fillColor, ...box };
      walker.filled.push(fill);
      if (!strokes) walker.fillEdges.push({ fill, from: edgesFrom, to: walker.segments.length });
    }
  }
}

/** The page's segments, less the HORIZONTAL edges of every fill hidden under a larger one of the same colour (invisible
 *  repaints). Done at the end of the page, because only then is the container known. The hidden repaint's verticals still
 *  OUTLINE the painted region (the container's own short sides are lying-fill ends, out of the vote); only its
 *  horizontals cut cells, and only their removal was checked against the declared rows of the source documents. The
 *  container and fills of another colour keep all their edges. */
function withoutHiddenRepaintHorizontals(walker: PageWalker): LineSegment[] {
  const hidden = findHiddenRepaintFills(
    walker.filled,
    REPAINT_CONTAINMENT_LIMIT_PT,
    REPAINT_MAX_INSET_PT,
    REPAINT_WIDTH_RATIO_LIMIT,
  );
  const dropped = new Set<number>();
  for (const { fill, from, to } of walker.fillEdges) {
    if (!hidden.has(fill)) continue;
    for (let index = from; index < to; index += 1)
      if (walker.segments[index]!.y1 === walker.segments[index]!.y2) dropped.add(index);
  }
  return dropped.size === 0 ? walker.segments : walker.segments.filter((_, index) => !dropped.has(index));
}

/** Walks ONE page's decoded operators, tracking the graphics state stack (`q`/`Q`/`cm`, ISO 32000-1 §8.4), and returns
 *  every straight segment from a path that was actually PAINTED (stroked or filled — a clipping path, never painted,
 *  leaves no visible mark and is excluded), already in default user space, the space of the text runs.
 *
 *  Our operator decoding fuses a path's construction and its painting operator into ONE `constructPath` entry that
 *  names the painting operator (`PdfPathOperand.paint`); a path whose operator is not a painting one is not painted.
 *
 *  One pass serves both needs, table geometry and OCR-layer detection, the second almost free. The text rendering mode
 *  (`Tr`) is part of the graphics state, so it is saved and restored with the CTM, not tracked aside.
 *
 *  `isLayerVisible` is the optional-content verdict of the document (`HidePolicy.isLayerVisible`): text inside a group
 *  that is switched off is invisible, so it counts as neither visible nor invisible text here. */
export function walkPage(
  ops: readonly PdfOperator[],
  pageWidth: number,
  pageHeight: number,
  isLayerVisible?: (group: unknown) => boolean,
  options: WalkOptions = {},
): PageWalk {
  const walker: PageWalker = {
    stack: new GraphicsStateStack<WalkState>({
      matrix: IDENTITY_MATRIX,
      textMode: 0,
      lineWidth: 1,
      fillColor: "#000000",
      fillAlpha: 1,
      strokeAlpha: 1,
      clip: undefined,
      isFillUnknown: false,
    }),
    markedIsArtifact: [],
    artifactDepth: 0,
    layers: new HiddenLayerStack(),
    pageArea: Math.abs(pageWidth * pageHeight),
    pageWidth: Math.abs(pageWidth),
    pageHeight: Math.abs(pageHeight),
    segments: [],
    filled: [],
    fillEdges: [],
    imageBoxes: [],
    visible: options.collectVisible === true ? [] : undefined,
    visibleOverflow: false,
    visibleTextOps: 0,
    invisibleTextOps: 0,
    maxImageCoverage: 0,
  };

  for (const { operator, operands } of ops) {
    switch (operator) {
      case "constructPath":
        recordPath(walker, operands);
        break;
      case "showText":
      case "showSpacedText":
        countShownText(walker);
        break;
      // A STENCIL MASK IS AN IMAGE TOO, for the box and for the count. `/ImageMask true` (ISO 32000-1 §8.9.6.2) is a
      // 1-bit picture painted with the fill colour — a monochrome logo, a stamp, a rule. Ignored, it would leave the page
      // with nothing counted; recorded here, it goes through the ordinary road and comes out counted and named.
      case "paintImageXObject":
      case "paintInlineImageXObject":
      case "paintImageMaskXObject":
        recordImage(walker, operands);
        break;
      case "beginMarkedContent":
      case "beginMarkedContentProps":
      case "endMarkedContent":
        applyMarkedContentOp(operator, operands, walker, isLayerVisible);
        break;
      case "paintShading":
        if (walker.visible !== undefined && !walker.layers.isHidden) {
          const mark = shadingMark(walker.stack.current, walker.pageArea);
          if (mark !== undefined) addMarks(walker, [mark]);
        }
        break;
      default:
        applyStateOp(operator, operands, walker);
    }
  }

  return {
    segments: withoutHiddenRepaintHorizontals(walker),
    filled: walker.filled,
    imageBoxes: walker.imageBoxes,
    ...(walker.visible === undefined ? {} : { visible: walker.visible }),
    visibleOverflow: walker.visibleOverflow,
    hasOcrLayer:
      walker.invisibleTextOps > 0 && walker.visibleTextOps === 0 && walker.maxImageCoverage >= FULL_PAGE_IMAGE_COVERAGE,
  };
}

/** The table candidate of one page. */
export interface PageTableGrid {
  pageIndex: number;
  origin: PdfTableOrigin;
  /** The FIRST region of the page, present only when a usable grid was built. Rendering goes through `regions` — a page
   *  can carry several. Callers still check that the content fits the grid (`assignFragmentsToCells`) before rendering:
   *  a grid here means "one was constructed", not "it is proven clean". */
  grid?: TableGrid;
  /** ALL the tabular regions of the page, in the order the vote finds them. Absent for alignment grids, which only
   *  produce one. */
  regions?: readonly { grid: TableGrid; merge?: MergeMap }[];
  /** The merge map, when a vector grid was read — a merged cell leaves a HOLE in the separators, and this is the only
   *  place where that hole is still visible (`layout/merged-cells`). Absent for alignment grids: with no border, there is
   *  no separator whose absence would mean anything. */
  merge?: MergeMap;
  /** `vector-borders`: absent — the grid's own row and column bounds already delimit the table.
   *  `alignment-no-borders`: which lines (indices into the caller's OWN `fragmentsByLine`, built from the SAME runs) are
   *  the table, against the surrounding prose. */
  lineRange?: { startLine: number; endLine: number };
}

/** What the detector reads off every page, beside the table candidates. */
export interface PdfPageSignals {
  /** The table candidates. */
  grids: PageTableGrid[];
  /**
   * Pages where an INVISIBLE text layer covers a full-page scan. Deliberately NOT a field of `PageTableGrid`: a scan page
   * is not a table candidate, and most of the pages concerned have no entry in `grids` (ordinary prose pushes nothing),
   * so the signal would be lost for the pages that need it most.
   */
  ocrLayerPages: number[];
  /** Pages whose text reads in bands, with the x coordinate where to cut, and the bound above which the cut holds when
   *  it is the edge of a painted cell. Separate from `grids`: it is not a table candidate. */
  columnCuts: { pageIndex: number; cut: number; above?: number }[];
  /** Per page, the positions of the runs drawn in BOLD — `positionKey` keys. Absent for a page without any bold, rather
   *  than an empty set. */
  boldByPage: Map<number, Set<string>>;
  /** The SOLID rectangles of each page, colour included. Absent for a page that carries none.
   *
   *  ⚠️ **NO RENDERING READS THEM**: colour bars are not published (`extractor/pdf-table-render.ts`). They remain
   *  measured, and this is a written choice rather than an oversight: the two guards of the fill branch of `walkPage` —
   *  zero opacity, degenerate path — are only observable through them. */
  filledByPage: Map<number, FilledRect[]>;
  /** The images the SIZE OF A CHARACTER, already encoded as PNG, with their footprint: the markers placed within a text
   *  line. Large images are NOT here — see `INLINE_IMAGE_MAX_HEIGHT_RATIO`. */
  inlineImagesByPage: Map<number, InlineImage[]>;
  /** The images taller than `INLINE_IMAGE_MAX_HEIGHT_RATIO` body sizes, per page: footprint and object number, not yet
   *  read. Absent for a page without any. */
  blockImagesByPage: Map<number, BlockImage[]>;
  /** Per page, the large images the detector left out because our reader gave no reference for them, counted by
   *  cause (`PdfSourcePage.findImageFailure`). Added to what `findPageFigures` loses at reading time (`extractPdf`). */
  droppedImagesByPage: Map<number, { slow: number; unreadable: number; places: LostPlace[] }>;
  /** Every closed rectangle drawn on a page (`findCellsByIntersection` over all its strokes). Absent for a page without
   *  any. */
  boxesByPage: Map<number, CellRect[]>;
  /** What the eye sees painted on each page with text (`walkPage(...).visible`), for the page columns
   *  (`./pdf-page-columns.ts`). Filled only when asked (`keepVisibleMarks`): production keeps nothing it does not read.
   *  Absent for a page without any. */
  visibleByPage: Map<number, VisibleMark[]>;
  /** The pages whose marks passed `MAX_VISIBLE_MARKS`: they have no column. */
  visibleOverflowPages: Set<number>;
}

/** Bound on the visible marks one document keeps at once (`detectPdfPageSignals`, `keepVisibleMarks`): ten pages at the
 *  per-page cap. Starting value: the densest real document seen keeps far less (d55, 36 pages). */
const MAX_DOCUMENT_VISIBLE_MARKS = 10 * MAX_VISIBLE_MARKS;

/** The cut of a page read as two columns of prose: a gutter, no repeated second line rhythm (a table's), and prose on both
 *  sides. `secondRhythm` is a thunk so the rhythm is only measured once a gutter exists. */
function proseColumnCut(
  fragmentsByLine: readonly Fragment[][],
  gutter: { cut: number } | undefined,
  secondRhythm: () => boolean,
): number | undefined {
  return gutter && !secondRhythm() && looksLikeTextColumns(fragmentsByLine, gutter.cut) ? gutter.cut : undefined;
}

/**
 * A COLUMN CUT IN THE BAND ABOVE THE TABLES, drawn from the INK.
 *
 * A page header made of two blocks side by side, above a table, would come out INTERLEAVED line by line, and two
 * neighbouring fragments could end up concatenated into a sentence that exists in neither block. `readingSegments` knows
 * how to re-read a page in bands, but stage 0 exits as soon as it finds a vector grid, so such a page would never receive
 * a cut.
 *
 * WHAT SERVES AS THE CUT HERE IS NOT AN INFERRED GUTTER. It is the edge of a cell that is REALLY PAINTED, found by
 * `findCellsByIntersection` — a box drawn in the document. No statistical threshold enters into it: we ask the ink where
 * the separation is.
 *
 * THREE GUARDS, because a wrong cut costs more than no cut:
 *   1. the cut is BOUNDED above the highest grid — below it, the lines of a table have text on both sides and the zone
 *      would swallow it;
 *   2. no fragment of the band may CROSS the cut;
 *   3. at least `MIN_STRADDLING_LINES` line of the band must carry text on BOTH sides, without which there is nothing to
 *      untangle.
 *
 * On a tie, the smallest x coordinate wins: arbitrary, but deterministic.
 */
function boundedCutAboveGrids(
  classified: readonly ClassifiedLine[],
  fragmentsByLine: readonly Fragment[][],
  grids: readonly TableGrid[],
): { cut: number; above: number } | undefined {
  const gridTop = computeMaximum(
    grids.flatMap((grid) => grid.rowBoundaries),
    (boundary) => boundary,
  );
  const band = fragmentsByLine.filter((line) => line.every((fragment) => fragment.y > gridTop));
  if (band.length === 0) return undefined;

  // THE FILTERING PRECEDES THE CALL, AND IT IS NOT COSMETIC. `findCellsByIntersection` sweeps the candidate x AND y
  // coordinates, then, for each corner, looks for the smallest closed cell: its cost grows as the square of the product of
  // the two, and fed with a whole page it is slow. A cell located above the grid only has edges located above it:
  // restricting the input gives the SAME result for a fraction of the work.
  const aboveGrid = classified.filter((line) =>
    line.orientation === "vertical" ? line.yMin > gridTop : line.y > gridTop,
  );
  const edges = [...new Set(findCellsByIntersection(aboveGrid).flatMap((cell) => [cell.xLeft, cell.xRight]))].sort(
    (a, b) => a - b,
  );

  let best: { cut: number; straddling: number } | undefined;
  for (const cut of edges) {
    const inked = (line: readonly Fragment[]): Fragment[] => line.filter((fragment) => fragment.text.trim().length > 0);
    if (band.some((line) => inked(line).some((fragment) => fragment.x < cut && fragment.x + fragment.width > cut)))
      continue;
    const straddling = band.filter(
      (line) =>
        inked(line).some((fragment) => fragment.x + fragment.width / 2 < cut) &&
        inked(line).some((fragment) => fragment.x + fragment.width / 2 >= cut),
    ).length;
    if (straddling < MIN_STRADDLING_LINES) continue;
    if (best === undefined || straddling > best.straddling) best = { cut, straddling };
  }
  return best === undefined ? undefined : { cut: best.cut, above: gridTop };
}

/** A single straddling line is ENOUGH, and this is not a low threshold out of optimism. What proves the separation here
 *  is the INK — a really painted cell edge —, not the number of lines. The count only answers "is there anything to
 *  untangle", and a single straddling line is already a wrong sentence published (a field label glued to the value of
 *  the neighbouring block). */
const MIN_STRADDLING_LINES = 1;

/**
 * A GRID WHOSE RUNS DO NOT FIT IS NOT A GRID.
 *
 * ⚠️ **THIS IS A SECOND OPINION, NOT A STRICTER THRESHOLD**, and that is what makes it a usable guard. The grid was
 * produced by grouping LEFT EDGES; this check counts RUNS against CELLS. The two readings are independent, and where they
 * diverge we abstain.
 *
 * `renderTableRegion` applies the same rule (`assignFragmentsToCells`) at rendering, but by then the grid's band already
 * exists, and the heading rule may abstain because the prose left outside the band no longer represents the document.
 * Deciding here costs no table — it would have been refused anyway — and the verdict is the same on runs as on glyphs,
 * whereas the detector already has the runs and would have to rebuild the glyphs.
 *
 * ZERO TOLERANCE, and it is not calibrated: a real grid leaves no run out, a false one leaves many. There is no grey zone
 * to arbitrate.
 */
function gridHoldsItsContent(grid: TableGrid, fragmentsByLine: readonly Fragment[][], merge?: MergeMap): boolean {
  const inRange = fragmentsInRowExtent(grid, fragmentsByLine.flat());
  if (inRange.length === 0) return false;
  const { ambiguous, outside } = assignFragmentsToCells(inRange, grid, merge);
  return ambiguous.length === 0 && outside.length === 0;
}

/** The non-blank fragments whose baseline sits inside the grid's row extent — the ONE scoping rule the second opinion
 *  and the doubled-rail guard share. */
function fragmentsInRowExtent(grid: TableGrid, fragments: readonly Fragment[]): Fragment[] {
  const bottom = computeMinimum(grid.rowBoundaries, (boundary) => boundary);
  const top = computeMaximum(grid.rowBoundaries, (boundary) => boundary);
  return fragments.filter((fragment) => fragment.y >= bottom && fragment.y <= top && fragment.text.trim().length > 0);
}

/** The image signals of the document, filled page by page. */
type ImageSignals = Pick<PdfPageSignals, "inlineImagesByPage" | "blockImagesByPage" | "droppedImagesByPage"> & {
  /** The budget of the markers we encode ourselves, for the whole document. Apart from the one of the large pictures
   *  (`pdf.ts`), read later: each phase is bounded by `MAX_DOCUMENT_BYTES`. */
  encodeBudget: EncodeBudget;
};

/** A large image of the page, without its object: counted as dropped, by cause, and named by its ORDER among the page's
 *  pictures — this is the very case where our reader gave no object (`findImageReference`), so there is no object number to give,
 *  and the resource name is written by the file (document content, never in a notice). The cause comes from the
 *  boundary, which read the dictionary. */
function recordDroppedImage(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  box: ImageBox,
  order: number,
  why: PictureRefusal | undefined = undefined,
): void {
  const dropped = images.droppedImagesByPage.get(pageIndex) ?? { slow: 0, unreadable: 0, places: [] };
  dropped[page.findImageFailure(box.name) ?? "unreadable"] += 1;
  dropped.places.push({ id: `#${String(order + 1)}`, why: why ?? page.findImageRefusal(box.name) ?? "bytes" });
  images.droppedImagesByPage.set(pageIndex, dropped);
}

/** A large image with its PDF object: its footprint, its object and its resource name. */
function blockImageOf(box: ImageBox, ref: string): BlockImage {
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
  };
}

/** The page's pictures, sorted by their drawn height: a marker in a line below `inlineMaxHeight` (encoded here), a block
 *  above it (read later by its PDF object, `pdf-embedded-images`; one with no object is counted as dropped, by cause). */
function classifyImages(
  images: ImageSignals,
  pageIndex: number,
  page: PdfSourcePage,
  imageBoxes: readonly ImageBox[],
  inlineMaxHeight: number,
): void {
  const inlineImages: InlineImage[] = [];
  const blockImages: BlockImage[] = [];
  for (const [order, box] of imageBoxes.entries()) {
    if (box.yMax - box.yMin > inlineMaxHeight) {
      // A BLOCK, NOT A MARKER: read from the PDF structure by its object (`pdf-embedded-images`), never re-encoded here.
      const ref = page.findImageReference(box.name);
      if (ref === undefined) recordDroppedImage(images, pageIndex, page, box, order);
      else blockImages.push(blockImageOf(box, ref));
      continue;
    }
    const png = encodeImageObject(page, box, images.encodeBudget);
    if (png === "over-budget") recordDroppedImage(images, pageIndex, page, box, order, "too-large");
    else if (png !== undefined)
      inlineImages.push({ xMin: box.xMin, xMax: box.xMax, yMin: box.yMin, yMax: box.yMax, png });
  }
  if (inlineImages.length > 0) images.inlineImagesByPage.set(pageIndex, inlineImages);
  if (blockImages.length > 0) images.blockImagesByPage.set(pageIndex, blockImages);
}

/** The vector grids with the doubled edge of each thick rail merged into ONE column boundary
 *  (`straddled-boundaries.ts`), then Word's shading edges folded onto their rule, rows and columns (`shading-edges.ts`). The guard reads what the geometry reads: rotated runs stay out of
 *  `fragmentsByLine` (their boxes are false), and only the fragments inside a grid's row extent can veto a merge — prose
 *  elsewhere on the page says nothing about the grid's rails (same scoping as `gridHoldsItsContent`). Centres are built
 *  per grid, only when one exists. */
function withMergedDoubledRails(
  grids: readonly TableGrid[],
  fragmentsByLine: readonly Fragment[][],
  lines: readonly ClassifiedLine[],
): TableGrid[] {
  const flatFragments = fragmentsByLine.flat();
  return grids.map((built) => {
    const grid = foldGridRowEdges(built, lines, flatFragments);
    const columns = grid.colBoundaries;
    // Short-circuit: no pair of consecutive boundaries within `MAX_NARROW_COLUMN_LOOK_PT` means nothing to merge and no
    // centres to build. The bound is that of the LOOK, not of the merge: a CROSSED pair collapses beyond
    // `DOUBLED_RAIL_MAX_GAP_PT`, so it still has to be looked at.
    const isNarrow = (boundary: number, at: number) =>
      at > 0 && Math.abs(boundary - columns[at - 1]!) <= MAX_NARROW_COLUMN_LOOK_PT;
    if (!columns.some(isNarrow)) return grid;
    const inExtent = fragmentsInRowExtent(grid, flatFragments);
    const fragmentCenters = inExtent.map((fragment) => fragment.x + fragment.width / 2);
    // The text PASSES OVER the pair: a fragment starts before its lower boundary and ends after the upper one.
    const crosses = (low: number, high: number) => inExtent.some((f) => f.x < low && f.x + f.width > high);
    const merged = mergeDoubledBoundaries(columns, fragmentCenters, DOUBLED_RAIL_MAX_GAP_PT, crosses);
    return { ...grid, colBoundaries: foldGridShadingEdges({ ...grid, colBoundaries: merged }, lines, fragmentCenters) };
  });
}

/** The two-stage detector, orchestrated per page: the vector-line prefilter first (reads the grid FROM the document when
 *  real borders are drawn, highest confidence), x/y clustering on text alignment as the fallback when no usable grid of
 *  lines exists. `detectPdfTableOrigins` below is a thin projection of this, so the two never drift apart. */
export async function detectPdfPageSignals(
  bytes: Uint8Array,
  /** The caller's single read of the boundary: document already opened, runs already read, so a PDF is not analysed
   *  twice. Optional on purpose: `detectPdfTableGrids` stays an entry for tools and tests with bytes only, and then opens
   *  the document itself. */
  sharedSource?: PdfSource,
  /** Work counter, fed at the call sites — see `extraction-cost`. */
  cost?: ExtractionCost,
  /** Keep each page's visible marks, for the page columns. Off by default: nothing in production reads them yet. */
  keepVisibleMarks = false,
): Promise<PdfPageSignals> {
  // THE BOUNDARY IS THE ONLY READING: runs that already carry their weight and their rotation, and operators that are
  // already decoded.
  const source =
    sharedSource ?? (await readPdfSource(bytes, { cost, shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 }));

  const grids: PageTableGrid[] = [];
  const ocrLayerPages: number[] = [];
  const columnCuts: { pageIndex: number; cut: number; above?: number }[] = [];
  const boldByPage = new Map<number, Set<string>>();
  const filledByPage = new Map<number, FilledRect[]>();
  const inlineImagesByPage = new Map<number, InlineImage[]>();
  const blockImagesByPage = new Map<number, BlockImage[]>();
  const droppedImagesByPage = new Map<number, { slow: number; unreadable: number; places: LostPlace[] }>();
  const boxesByPage = new Map<number, CellRect[]>();
  const visibleByPage = new Map<number, VisibleMark[]>();
  const visibleOverflowPages = new Set<number>();
  let keptMarks = 0;

  const images: ImageSignals = {
    inlineImagesByPage,
    blockImagesByPage,
    droppedImagesByPage,
    encodeBudget: createEncodeBudget(),
  };
  for (const [pageIndex, page] of source.pages.entries()) {
    const allFragments = page.runs.map(toFragment);
    if (!page.hasText) {
      // A page with no text: the SAME reading as the `scanned-page` stage and `PdfSourcePage.hasText` (a run of spaces
      // alone is no text). Nothing to build a table from, no OCR layer, no column. Its PICTURES are still sorted and
      // kept: a cover or a full-page diagram of a document with text is published like any picture. EVERY picture is a
      // block, however small: a marker is placed before a word of its line (`pdf-page-markers.ts#markerBefore`) and this
      // page has none, so a marker would be neither published nor counted. Tried then dropped: sorting against the
      // DOCUMENT's body size. Ugly and visible (a thin rule published as a picture) rather than wrong and invisible. A
      // scan's page has no decoded operator (`pdf-open.ts`): it walks nothing and pays nothing.
      if (page.operators.length > 0)
        classifyImages(
          images,
          pageIndex,
          page,
          walkPage(page.operators, page.width, page.height, page.isLayerVisible).imageBoxes,
          0,
        );
      continue;
    }

    // BOLD AND ROTATION ARE ATTRIBUTES OF THE RUN, carried by the boundary.
    const bold = new Set(
      page.runs
        .filter((run) => run.weight === "bold" && run.text.trim().length > 0)
        .map((run) => positionKey(run.x, run.y, run.text)),
    );
    if (bold.size > 0) boldByPage.set(pageIndex, bold);
    // Rotated runs come out BEFORE any geometric reading: their bounding box is wrong, and the gutter is the entry guard
    // of the column discriminant.
    const rotated = new Set(page.runs.filter((run) => run.isRotated).map((run) => positionKey(run.x, run.y, run.text)));
    const fragmentsByLine = groupFragmentsIntoVisualLines(
      rotated.size === 0
        ? allFragments
        : allFragments.filter((fragment) => !rotated.has(positionKey(fragment.x, fragment.y, fragment.text))),
    );
    if (fragmentsByLine.length === 0) continue;

    const {
      segments: rawSegments,
      filled,
      imageBoxes,
      hasOcrLayer,
      visible,
      visibleOverflow,
    } = walkPage(page.operators, page.width, page.height, page.isLayerVisible, { collectVisible: keepVisibleMarks });
    if (filled.length > 0) filledByPage.set(pageIndex, filled);
    // A document-wide cap on the marks kept: past it, the next pages have no column (memory stays bounded however
    // many vector pages a document holds).
    if (visible !== undefined && keptMarks + visible.length > MAX_DOCUMENT_VISIBLE_MARKS)
      visibleOverflowPages.add(pageIndex);
    else if (visible !== undefined && visible.length > 0) {
      keptMarks += visible.length;
      visibleByPage.set(pageIndex, visible);
    }
    if (visibleOverflow) visibleOverflowPages.add(pageIndex);

    // IMAGES THE SIZE OF A CHARACTER: badges on a legend line, right before their labels. They are neither paths nor
    // text: nothing but their PIXELS describes them, so we copy them. The threshold is relative to the page's body text
    // (`INLINE_IMAGE_MAX_HEIGHT_RATIO`). Large images do not go through this encoder: they are blocks, read from the PDF
    // structure.
    const body = findDominantTextSize(allFragments);
    if (body !== undefined && body > 0)
      classifyImages(images, pageIndex, page, imageBoxes, INLINE_IMAGE_MAX_HEIGHT_RATIO * body);
    if (hasOcrLayer) ocrLayerPages.push(pageIndex);
    const classified = rawSegments
      .map(classifyLineSegment)
      .filter((line): line is ClassifiedLine => line !== undefined);
    // Every CLOSED rectangle the page draws: the containers the centred-pair rule measures against
    // (`pdf-line-breaks.ts#createCentredContainerReader`).
    const boxes = findCellsByIntersection(classified);
    if (boxes.length > 0) boxesByPage.set(pageIndex, boxes);

    // STAGE 0 — the vector grid decides alone: it reads the grid IN the document, where everything else infers it.
    // An image frame is never a grid border (`removeImageFrames`).
    // BOXES IN VOIDS: a region whose painted cells are boxes separated by voids (at least two closed cells, none touching
    // another) is a diagram or a layout of cards, not a table — `isBoxesInVoidsRegion`. It is dropped and the page flows as
    // paragraphs and images in reading order, all words kept. A page left with no region records `no-grid` and must NOT
    // fall to the alignment path. Tried and set aside: a page-wide « non-axis edge of a few points » rule, whose populations
    // overlap real tables. Known leftover: a lone box (1x1) stays a one-cell table. A curve gives no edge at all.
    const gridLines = removeImageFrames(withoutUnderlines(classified, allFragments), imageBoxes);
    const allVectorGrids = withMergedDoubledRails(buildGridsFromVectorLines(gridLines), fragmentsByLine, gridLines);
    const vectorGrids = allVectorGrids.filter((grid) => !isBoxesInVoidsRegion(grid, boxes));
    if (allVectorGrids.length > 0 && vectorGrids.length === 0) {
      grids.push({ pageIndex, origin: "no-grid" });
      // Every region was rejected, so nothing on this page is a table — but the page may still be prose in two columns (a
      // diagram or a banner box beside two columns of text): the gutter stage runs, and ONLY it (the alignment path stays
      // closed). Same rule as stage 3, no new threshold. WRITTEN LIMIT: a page whose region is an edge frame is accepted
      // as a one-cell table; it does not get this cut.
      const rejectedCut = proseColumnCut(fragmentsByLine, detectColumnGutter(fragmentsByLine), () =>
        hasRepeatedSecondRhythm(fragmentsByLine),
      );
      if (rejectedCut !== undefined) columnCuts.push({ pageIndex, cut: rejectedCut });
      continue;
    }
    if (vectorGrids.length > 0) {
      const regions = vectorGrids.map((grid) => ({ grid, merge: detectMergedCells(gridLines, grid) }));
      grids.push({ pageIndex, origin: "vector-borders", grid: regions[0]!.grid, merge: regions[0]!.merge, regions });
      const bounded = boundedCutAboveGrids(gridLines, fragmentsByLine, vectorGrids);
      if (bounded !== undefined) columnCuts.push({ pageIndex, ...bounded });
      continue;
    }

    // STAGE 1 — is the page in bands?
    const gutter = detectColumnGutter(fragmentsByLine);
    // STAGE 2 — a repeated second line-spacing rhythm is POSITIVE proof of a table. Its absence is not proof of columns
    // (see `hasRepeatedSecondRhythm`), hence stage 3.
    const secondRhythm = hasRepeatedSecondRhythm(fragmentsByLine);

    // STAGE 3 — positive proof of columns. A page in bands, without a table rhythm, dense enough for a statistic to mean
    // something, and of which BOTH bands carry prose.
    const proseCut = proseColumnCut(fragmentsByLine, gutter, () => secondRhythm);
    if (proseCut !== undefined) {
      columnCuts.push({ pageIndex, cut: proseCut });
      continue;
    }

    const aligned = detectAlignedColumns(fragmentsByLine);
    if (aligned) {
      // The BORDERLESS TABLE path goes behind stage 2: without a second rhythm and without a vector grid, no grid is
      // built — this path has no real document that it reads right, and two columns of prose came within one ambiguous
      // fragment of being published as a table. The origin stays reported, only the grid is not built.
      // ⚠️ KNOWN DEFECT, NOT FIXED HERE: this path can build a band far too wide. On an invoice it took the header, the
      // title and the metadata into the band and left the last total out (contiguous interval at the top; grouping on
      // LEFT edges whereas amounts are aligned to the RIGHT at the bottom, both written in `layout/geometry.ts`). The grid
      // is then refused at rendering, but the prose fallback has lost its line structure: the line items come out as one
      // paragraph. A signal exists and is not read (the gaps inside a block and between blocks do not overlap). It is not
      // a threshold to widen: three families of error have been seen. The `vector-borders` path does not suffer from it.
      const lineRange = secondRhythm ? identifyAlignedTableLines(fragmentsByLine, aligned) : undefined;
      const candidate = lineRange
        ? buildGridFromAlignedRows(fragmentsByLine.slice(lineRange.startLine, lineRange.endLine + 1), aligned)
        : undefined;
      // The SECOND OPINION — see `gridHoldsItsContent`. A grid discarded here costs no table: it would have been refused
      // at rendering anyway.
      const grid = candidate && gridHoldsItsContent(candidate, fragmentsByLine) ? candidate : undefined;
      grids.push({
        pageIndex,
        origin: "alignment-no-borders",
        ...(grid && lineRange ? { grid, lineRange, regions: [{ grid }] } : {}),
      });
    } else if (hasWeakTabularitySignal(fragmentsByLine)) {
      // No clean grid or alignment, but real reason to suspect a table is here anyway: this case is never silently
      // skipped. Ordinary prose never reaches this branch — `hasWeakTabularitySignal` already filtered it out.
      grids.push({ pageIndex, origin: "no-grid" });
    }
    // Neither branch: ordinary prose, nothing worth reporting for this page.
  }
  return {
    grids,
    ocrLayerPages,
    columnCuts,
    boldByPage,
    filledByPage,
    inlineImagesByPage,
    blockImagesByPage,
    droppedImagesByPage,
    boxesByPage,
    visibleByPage,
    visibleOverflowPages,
  };
}

/** Table detection alone, from the bytes: for `detectPdfTableOrigins`, tools and tests that have no use for the other
 *  signals. */
export async function detectPdfTableGrids(bytes: Uint8Array): Promise<PageTableGrid[]> {
  return (await detectPdfPageSignals(bytes)).grids;
}

/** The table origin of each candidate page, without the render-time `grid`/`lineRange` data. */
export async function detectPdfTableOrigins(bytes: Uint8Array): Promise<PdfTableDetection[]> {
  const grids = await detectPdfTableGrids(bytes);
  return grids.map(({ pageIndex, origin }) => ({ pageIndex, origin }));
}
