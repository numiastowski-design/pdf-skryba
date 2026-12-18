/** THE PAGE WALK: one pass over a page's decoded operators, through the graphics state, the forms and the hidden
 *  layers, that MEASURES what the table detector and the image verdicts read — the stroked and filled segments (hidden
 *  same-colour repaints already taken out), the filled rectangles with their colour, the painted images with their
 *  footprint and crop, what the eye sees painted (`extractor/pdf-visible-marks.ts`, on request), and the counts that
 *  say « scan ». It decides nothing of its own beyond what a segment, a fill or a page background is.
 *  Moved out of `./pdf-table-detector.ts` on 11/12/2026 (global split, finding 4): the detector keeps the cascade of
 *  table stages; this file only measures.
 *  NOT here: the scan and image verdicts (`images/pdf-page-images.ts`), the paper (its area handed in, `WalkRules.paperAreaOf`), any
 *  grid. Called by `./pdf-table-detector.ts#detectPdfPageSignals`, by the visible-marks tests and the first-party tools
 *  (`lib/pdf-first-party-reader.ts`). */

import { NOT_PAINTED_MODES } from "../../extractor/glyph-positions";
import {
  GraphicsStateStack,
  HiddenLayerStack,
  readFormBBox,
  readFormMatrix,
  type PdfOperator,
  type PdfPathOperand,
} from "../../extractor/pdf-ops";
import { formWindow } from "../../extractor/pdf-form-window";
import type { PageScanMeasures, PlacedImage } from "../../images";
import {
  applyMatrix,
  composeMatrix,
  IDENTITY_MATRIX,
  subpathsToSegments,
  type LineSegment,
  type Matrix2D,
} from "doc-ir/internal";
import { pictureWindow } from "./picture-crop";
import { withCellShadingStrokes } from "./stroke-areas";
import { MAX_SEPARATOR_THICKNESS } from "./vector-grid";
import { findHiddenRepaintFills, type PaintedBox } from "./hidden-repaints";
import {
  imageMark,
  cutToClip,
  narrowClip,
  paintedPathMarks,
  addMarks,
  whiteFillMark,
  marksLeft,
  shapePointsLeft,
  readAlpha,
  type MarkCollector,
  segmentInClip,
  shadingMark,
  type MarkBox,
  type MarkState,
  type VisibleMark,
} from "../../extractor/pdf-visible-marks";
import type { WalkRules } from "./page-signal-rules";

/** A filled rectangle inside a strictly larger one of the SAME colour, within this many pt on each edge, is an invisible
 *  repaint: its edges are not row boundaries (`./hidden-repaints.ts`). Starting value to calibrate, between the
 *  overshoot of a band past its container (0.12 pt) and the inset of a band in its frame (2.88 pt). */
const REPAINT_CONTAINMENT_LIMIT_PT = 0.3;

/** A hidden repaint SPANS its container: the container is at most twice this wider (left plus right insets). Starting
 *  value to calibrate, between the insets of real repaints (up to 5.4 pt per side) and a same-colour nested cell shading,
 *  far narrower than its frame, whose edges may be a form's only row structure. */
const REPAINT_MAX_INSET_PT = 8;

/** A hidden repaint is also at least this fraction of its container's width. Starting value to calibrate, in the middle
 *  of the gap between the tick mark of a small swatch (0.25) and the narrowest real repaint (0.83). */
const REPAINT_WIDTH_RATIO_LIMIT = 0.5;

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
  imageBoxes: PlacedImage[];
  /** What says « scan »: the text operators shown and not shown, the largest share of the page one image covers. The
   *  verdict is the images' (`images/pdf-page-images.ts#isOcrLayerPage`). */
  scan: PageScanMeasures;
  /** What the eye sees painted, cut to its clip: fills, stroke sides, images, shadings (`./pdf-visible-marks`). Nothing
   *  of a switched-off layer. Only when asked (`collectVisible`): undefined otherwise, and undefined past
   *  `MAX_VISIBLE_MARKS` (then `visibleOverflow`), never a truncated list. */
  visible?: VisibleMark[];
  /** The opaque white fills, with the visible marks only: for the figures' pictures (`whiteFillMark`). */
  whiteFills?: VisibleMark[];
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
  /** The stroke colour (§8.6.8, black at the start of a page), `undefined` in a space we do not convert. Read for the
   *  visible marks only. */
  strokeColor: string | undefined;
  /** The default space of the stream being walked, in page space: the page's, or a form's at its call. A pattern's space
   *  hangs from it, not from the CTM of the fill (ISO 32000-1 §8.7.3.1). */
  patternBase: Matrix2D;
  /** The gradient of the pattern fill in force (`setFillGradient`, `extractor/pdf-shading-ours.ts`), its matrix already
   *  mapped to the page. Read for the visible marks only. */
  fillGradient?: NonNullable<MarkState["fillGradient"]>;
}

/** What one walk over a page's operators carries from one operator to the next, and what it collects. */
interface PageWalker extends MarkCollector {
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
  /** The strokes wider than a rule, each with the clip in force when it was painted: a case family may read one as the
   *  area it paints, once every rule of the page is known (`./stroke-areas.ts`). */
  wideStrokes: Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>;
  imageBoxes: PlacedImage[];
  visibleTextOps: number;
  invisibleTextOps: number;
  maxImageCoverage: number;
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
        return { ...current, matrix, patternBase: matrix, clip: formWindow(readFormBBox(args), matrix, current.clip) };
      });
      return;
    }
    case "transform":
      // `cm` (§8.4.4): the operand matrix is concatenated to the CTM, already decoded into one shape.
      state.matrix = composeMatrix(args as Matrix2D, state.matrix);
      return;
    case "setLineWidth": {
      // A width is a number at least 0 (§8.4.3.2); anything else from the file leaves the width as it was.
      const width = (args as unknown[] | null)?.[0];
      if (typeof width === "number" && Number.isFinite(width) && width >= 0) state.lineWidth = width;
      return;
    }
    case "setStrokeRGBColor": {
      // The colour arrives as a hexadecimal STRING, like the fill's; anything else leaves the colour as it was.
      const colour = (args as unknown[] | null)?.[0];
      if (typeof colour === "string") state.strokeColor = colour;
      return;
    }
    case "setStrokeColourUnknown":
      state.strokeColor = undefined;
      return;
    case "setFillRGBColor":
      // The colour arrives as a hexadecimal STRING (`"#f80a0a"`), never as three numbers.
      state.fillColor = String((args as string[])[0] ?? state.fillColor);
      state.isFillUnknown = false;
      delete state.fillGradient;
      return;
    case "setFillColourUnknown":
      state.isFillUnknown = true;
      delete state.fillGradient;
      return;
    case "setFillGradient": {
      // The pattern's gradient (`extractor/pdf-shading-ours.ts`), after the unknown colour the operator reader sets.
      const gradient = args as NonNullable<MarkState["fillGradient"]>;
      state.fillGradient = { ...gradient, matrix: composeMatrix(gradient.matrix, state.patternBase) };
      return;
    }
    case "setGState":
      state.fillAlpha = readAlpha(args, state.fillAlpha, "ca");
      state.strokeAlpha = readAlpha(args, state.strokeAlpha, "CA");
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
 *  (07/12/2026, `./picture-crop.ts`; `31-Guide` p1, a transparent sheet 172.5 pt wide around a logo its clip keeps
 *  71.3 pt of, whose foot reached into the title). A clip that keeps nothing leaves the box whole. The resource name is
 *  what will later fetch its pixels — here we only note where it is, never what it is worth. */
function recordImage(walker: PageWalker, args: unknown): void {
  const state = walker.stack.current;
  const { a, b, c, d } = state.matrix;
  const area = Math.abs(a * d - b * c);
  if (walker.pageArea > 0) walker.maxImageCoverage = Math.max(walker.maxImageCoverage, area / walker.pageArea);

  // A picture of a switched-off layer shows nowhere: nothing of it is published (18/12/2026).
  if (walker.layers.isHidden) return;
  const name = (args as unknown[])[0];
  if (walker.visible !== undefined) {
    const mark = imageMark(state);
    // Its resource name and its placement: what a figure needs to draw the picture again (`figures/figure-svg.ts`).
    if (mark !== undefined)
      addMarks(walker, [{ ...mark, ...(typeof name === "string" ? { name } : {}), placement: state.matrix }]);
  }
  if (typeof name === "string") {
    const { shown, crop } = pictureWindow(state.matrix, state.clip);
    walker.imageBoxes.push({
      name,
      ...shown,
      drawnWidth: Math.hypot(a, b) * (crop === undefined ? 1 : crop.right - crop.left),
      isArtifact: walker.artifactDepth > 0,
      ...(crop === undefined ? {} : { crop }),
      ...(b === 0 && c === 0 && a > 0 && d > 0 ? {} : { turned: true as const }),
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
  if (walker.visible !== undefined && paint !== undefined && PAINT_OPS.has(paint) && !walker.layers.isHidden) {
    addMarks(
      walker,
      paintedPathMarks(path, state, walker.paperArea, marksLeft(walker.visible), shapePointsLeft(walker)),
    );
    const whites = walker.whiteFills;
    const white = whites === undefined ? undefined : whiteFillMark(path, state, walker.paperArea, whites.length);
    if (white !== undefined)
      whites?.push(walker.paintedAt === undefined ? white : { ...white, paintedAt: walker.paintedAt });
  }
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
      if (shown === undefined) continue;
      walker.segments.push(shown);
      if (strokes && (shown.thickness ?? 0) > MAX_SEPARATOR_THICKNESS)
        walker.wideStrokes.set(shown, (edge) => segmentInClip(edge, clip));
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
  { paperAreaOf }: WalkRules,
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
      strokeColor: "#000000",
      patternBase: IDENTITY_MATRIX,
    }),
    markedIsArtifact: [],
    artifactDepth: 0,
    layers: new HiddenLayerStack(),
    pageArea: Math.abs(pageWidth * pageHeight),
    paperArea: paperAreaOf(pageWidth, pageHeight),
    pageWidth: Math.abs(pageWidth),
    pageHeight: Math.abs(pageHeight),
    segments: [],
    filled: [],
    fillEdges: [],
    wideStrokes: new Map(),
    imageBoxes: [],
    visible: options.collectVisible === true ? [] : undefined,
    whiteFills: [],
    visibleOverflow: false,
    shapePoints: 0,
    visibleTextOps: 0,
    invisibleTextOps: 0,
    maxImageCoverage: 0,
  };

  for (const [index, { operator, operands }] of ops.entries()) {
    walker.paintedAt = index;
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
          const mark = shadingMark(walker.stack.current, walker.paperArea);
          if (mark !== undefined) addMarks(walker, [mark]);
        }
        break;
      default:
        applyStateOp(operator, operands, walker);
    }
  }

  return {
    segments: withCellShadingStrokes(withoutHiddenRepaintHorizontals(walker), walker.wideStrokes),
    filled: walker.filled,
    imageBoxes: walker.imageBoxes,
    ...(walker.visible === undefined ? {} : { visible: walker.visible, whiteFills: walker.whiteFills ?? [] }),
    visibleOverflow: walker.visibleOverflow,
    scan: {
      visibleTextOps: walker.visibleTextOps,
      invisibleTextOps: walker.invisibleTextOps,
      maxImageCoverage: walker.maxImageCoverage,
    },
  };
}
