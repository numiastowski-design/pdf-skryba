/** WHAT COVERS A GLYPH: text painted, then hidden by an opaque rectangle filled AFTER it on the same page. ISO 32000-2
 *  §8.2 (the painters model: each later object paints over the earlier ones, « completely obscuring » them when opaque)
 *  and §11.3.5 (with the blend mode `Normal`, no soft mask and an alpha of 1, the colour painted replaces the backdrop).
 *  Specimen: 03-toolkit p1, « Letter to Deputy Ministers » painted black at y 113, then the cover's navy rectangle
 *  `-15 93.687 626.65 261.75 re f*` over it; no viewer shows it, pdftotext lists it (owner's review, 15/12/2026).
 *  Decides: which fill is a cover, and which earlier glyph it hides (`GlyphFragment.hiddenReason` `"cover"`).
 *  Every doubt keeps the text (bias « we publish »), each written:
 *  - only a SOLID RECTANGLE: one subpath, its four corners, no curve; any other shape may have a hole or a curved edge;
 *  - only under the INITIAL transparency state: no graphics state dictionary (`gs`) in force since the page or the
 *    enclosing `q` began. A `gs` may set a blend mode (`BM`) or a soft mask (`SMask`), which our operators do not carry
 *    (§8.4.5, Table 57); the initial state is `Normal`, `None`, `ca` 1 (§8.4, Table 51);
 *  - a colour we read (a pattern or a space we do not convert may be transparent), a layer shown;
 *  - no TEXT in the clip in force: after a text shown in a clipping mode (4 to 7), what is filled until the `Q` paints
 *    only inside the letters' outlines (ISO 32000-1 §9.3.6, Table 106), so it covers nothing, least of all that text;
 *  - a clip in force that is exactly its box: a clipping path other than one axis-aligned rectangle (a circle, a turned
 *    form) is kept as its bounding box (`narrowClip`), which would hide a glyph its true shape lets through;
 *  - an IMAGE covers only when `ImageOpacityOf` calls it opaque (`./pdf-image-opacity.ts`: no `/SMask`, `/Mask`,
 *    `/SMaskInData`, stencil or layer), painted through an unturned matrix in its unit square (§8.9.4), and only on a page
 *    that keeps some ink glyph shown once every cover is applied: an OCR layer lies under its scan, nothing painted after
 *    it, and stays published (16/12/2026, 11-pmogo p1: a Word header « xxxx » painted, then the cover's full-page JPEG
 *    over it, then the cover's titles over the JPEG). Accepted limit, as for the mode 3 text (`./pdf-hidden-text.ts`): a
 *    scan whose OCR layer lies under it, and that also carries visible text painted after it, loses its OCR layer;
 *  - the glyph's WHOLE box inside the rectangle, cut to the clip in force, its box reaching `DESCENT_EM` below the
 *    baseline and `ASCENT_EM` above it.
 *  Written limit: a fill whose curves pass `pdf-ops.ts#MAX_OUTLINE_POINTS`, even cut by their flatness, keeps no outline
 *  (`pdf-paths-ours.ts`) and its subpaths stop at the first curve, so a rectangle followed by such a curve reads as a
 *  rectangle.
 *  The pictures a fill hides follow the same definition of a cover (`./picture-covers.ts`).
 *  NOT here: the walk (`./glyph-positions.ts#readGlyphs`, which calls these functions), the filter (`isGlyphDropped`). */
import { applyMatrix, composeMatrix, type Matrix2D } from "doc-ir/internal";
import { formWindow, type PageBox } from "./pdf-form-window";
import { isFormInLayer, readFormBBox, readFormMatrix } from "./pdf-ops";
import { cutToClip } from "./pdf-visible-marks";

/** HOW MANY COVERS A PAGE KEEPS. Each cover is tested against the glyphs painted before it: past the cap no cover is
 *  kept and no glyph of the page is covered (bias « we publish »). Starting value to calibrate. */
export const MAX_COVER_RECTANGLES_PER_PAGE = 5_000;
/** HOW MANY GLYPH TESTS A PAGE'S COVERS MAY SPEND; past it the remaining glyphs are kept. Starting value to calibrate. */
export const MAX_COVER_TESTS_PER_PAGE = 2_000_000;
/** How far below its baseline, in its size, a glyph's box reaches: descenders (« g », « y ») go about 0.2 em down.
 *  Starting value to calibrate, between the covers seen (03-toolkit p1: 1.6 em of navy below the baseline) and a cover
 *  stopping just under a line, whose descenders would show. */
export const DESCENT_EM = 0.3;
/** How far above its baseline a glyph's box reaches: an accented capital stands about 0.95 em high. Same calibration. */
export const ASCENT_EM = 1.2;

/** One cover: its box on the page, how many glyphs the page had painted when it was filled, and whether it is a picture
 *  (whose glyphs an OCR page keeps, `coveredGlyphs`). */
interface Cover {
  readonly box: PageBox;
  readonly glyphsBefore: number;
  readonly isPicture?: boolean;
}

export interface CoverList {
  readonly covers: Cover[];
  isFull: boolean;
}

/** The state of a cover inside a form (§8.10.1): its `/Matrix` joins the CTM, its `/BBox` the clip, and a form that belongs to
 *  a layer says so. */
export function enterForm<S extends CoverState>(top: S, args: unknown): S {
  const matrix = readFormMatrix(args);
  const ctm = matrix === undefined ? top.ctm : composeMatrix(matrix, top.ctm);
  return {
    ...top,
    ctm,
    window: formWindow(readFormBBox(args), ctm, top.window),
    isClipRectangular: top.isClipRectangular && isUnturned(ctm),
    isInLayeredForm: top.isInLayeredForm === true || isFormInLayer(args),
  };
}

export const createCoverList = (): CoverList => ({ covers: [], isFull: false });

/** What a cover reads of the graphics state. */
export interface CoverState {
  readonly ctm: Matrix2D;
  readonly fillColour: string | undefined;
  readonly fillAlpha: number;
  readonly window: PageBox | undefined;
  /** A `gs` was applied in this state: its blend mode or soft mask is unknown to us. */
  readonly hasGraphicsStateDictionary: boolean;
  /** A text shown in a clipping mode (`Tr` 4 to 7) has joined the clip in force (§9.3.6). */
  readonly hasTextClip: boolean;
  /** The clip in force is exactly `window`: every clipping path and form window was an unturned rectangle. */
  readonly isClipRectangular: boolean;
  /** Inside a form that belongs to a layer (`/OC`), not read: what it paints may not show. */
  readonly isInLayeredForm?: boolean;
}

const FILL_PAINTS = new Set(["fill", "eoFill", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke"]);
/** The unit square an image is drawn in (§8.9.4). */
export const UNIT_SQUARE: readonly { x: number; y: number }[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

interface PathLike {
  paint?: string;
  subpaths?: { x: number; y: number }[][];
  outlines?: unknown;
  hasCurve?: unknown;
}

/** Neither turned nor sheared: a rectangle stays a box on the page. */
export const isUnturned = (ctm: Matrix2D): boolean => (ctm.b === 0 && ctm.c === 0) || (ctm.a === 0 && ctm.d === 0);

/** The box, on the page, of points seen through a matrix. */
export function boxThrough(points: readonly { x: number; y: number }[], ctm: Matrix2D): PageBox {
  const placed = points.map((point) => applyMatrix(ctm, point.x, point.y));
  const xs = placed.map((point) => point.x);
  const ys = placed.map((point) => point.y);
  return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
}

/** The four corners of a path that is exactly one axis-aligned rectangle with sides; `undefined` otherwise. */
function rectangleCorners(path: PathLike): { x: number; y: number }[] | undefined {
  if (path.outlines !== undefined || path.hasCurve === true || path.subpaths?.length !== 1) return undefined;
  const points = path.subpaths[0]!;
  const first = points[0];
  const last = points[points.length - 1];
  const open = first !== undefined && last !== undefined && first.x === last.x && first.y === last.y;
  const corners = open ? points.slice(0, -1) : points;
  if (corners.length !== 4) return undefined;
  const xs = new Set(corners.map((point) => point.x));
  const ys = new Set(corners.map((point) => point.y));
  const keys = new Set(corners.map((point) => `${String(point.x)}|${String(point.y)}`));
  return xs.size === 2 && ys.size === 2 && keys.size === 4 ? corners : undefined;
}

/** The corners of what `op` paints that may cover, in its own space: a solid filled rectangle, or an opaque picture's
 *  unit square; `undefined` for anything else. */
function coverCorners(op: string, args: unknown, fillColour: string | undefined, isOpaquePicture: boolean) {
  if (op === "paintImageXObject") return isOpaquePicture ? UNIT_SQUARE : undefined;
  if (op !== "constructPath" || fillColour === undefined) return undefined;
  const path = args as PathLike | null;
  if (path === null || typeof path !== "object" || path.paint === undefined || !FILL_PAINTS.has(path.paint)) return;
  return rectangleCorners(path);
}

/** The box on the page, cut to the clip in force, of what `op` paints when it is a solid opaque rectangle or an opaque
 *  picture that a viewer shows; `undefined` for anything else, and on every doubt the header lists. Read by the covers and
 *  by the grounds (`./glyph-grounds.ts`). */
export function coverBox(
  op: string,
  args: unknown,
  state: CoverState,
  context: { isLayerHidden: boolean; isOpaquePicture?: boolean },
): PageBox | undefined {
  if (context.isLayerHidden || state.isInLayeredForm === true) return undefined;
  if (state.hasGraphicsStateDictionary || state.hasTextClip || !state.isClipRectangular || state.fillAlpha !== 1)
    return;
  // A turned or sheared rectangle is no box on the page.
  if (!isUnturned(state.ctm)) return undefined;
  const corners = coverCorners(op, args, state.fillColour, context.isOpaquePicture === true);
  return corners === undefined ? undefined : cutToClip(boxThrough(corners, state.ctm), state.window);
}

/** A path painting (`constructPath`) that fills a solid opaque rectangle, or an opaque picture, joins the page's covers,
 *  with the count of the glyphs painted before it. Anything else is ignored. */
export function rememberCover(
  list: CoverList,
  op: string,
  args: unknown,
  state: CoverState,
  context: { glyphsBefore: number; isLayerHidden: boolean; isOpaquePicture?: boolean },
): void {
  if (list.isFull || context.glyphsBefore === 0) return;
  const box = coverBox(op, args, state, context);
  if (box === undefined) return;
  if (list.covers.length >= MAX_COVER_RECTANGLES_PER_PAGE) {
    list.isFull = true;
    return;
  }
  const isPicture = op === "paintImageXObject";
  list.covers.push({ box, glyphsBefore: context.glyphsBefore, ...(isPicture ? { isPicture } : {}) });
}

/** Is a clipping path (`W`/`W*`) exactly its box on the page: one rectangle through an unturned matrix? */
export const isBoxClipPath = (path: unknown, ctm: Matrix2D): boolean =>
  path !== null && typeof path === "object" && isUnturned(ctm) && rectangleCorners(path) !== undefined;

/** What a cover reads of a glyph (`./glyph-positions.ts#GlyphFragment`). */
export interface CoverableGlyph {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly matrix: Matrix2D;
  readonly hiddenReason?: string | undefined;
  /** Its text: a blank shows nothing, and counts for nothing when an OCR page is told (`coveredGlyphs`). */
  readonly text?: string;
}

/** The box of a glyph from its origin, its advance and its rendering matrix: `DESCENT_EM` below the baseline to
 *  `ASCENT_EM` above it, along the text's own directions. */
export function glyphReach(glyph: CoverableGlyph): PageBox {
  const { a, b, c, d } = glyph.matrix;
  const along = Math.hypot(a, b);
  const dx = along === 0 ? 0 : (a / along) * glyph.width;
  const dy = along === 0 ? 0 : (b / along) * glyph.width;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const start of [0, 1])
    for (const up of [-DESCENT_EM, ASCENT_EM]) {
      xs.push(glyph.x + start * dx + up * c);
      ys.push(glyph.y + start * dy + up * d);
    }
  return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
}

export const isInside = (inner: PageBox, outer: PageBox): boolean =>
  inner.xMin >= outer.xMin && inner.xMax <= outer.xMax && inner.yMin >= outer.yMin && inner.yMax <= outer.yMax;

/** At the end of the walk: the indices of the glyphs not hidden yet that lie wholly inside a cover filled after them,
 *  which the walk marks `"cover"`. Every glyph visited counts against `MAX_COVER_TESTS_PER_PAGE`, one already covered
 *  or hidden included (review of 15/12/2026: skipped uncounted, one page cover then 4 999 others over 100 000 glyphs
 *  cost 23.8 s); the walk stops once no glyph is left to cover. */
export function coveredGlyphs(glyphs: readonly CoverableGlyph[], list: CoverList): Set<number> {
  const covered = new Set<number>();
  if (list.isFull || list.covers.length === 0) return covered;
  // The rectangles first: a glyph a rectangle covers is never one an OCR page gives back (`byPicture`).
  const byPicture = new Set<number>();
  const pictures = list.covers.filter((cover) => cover.isPicture === true);
  const ordered =
    pictures.length === 0 ? list.covers : [...list.covers.filter((cover) => !cover.isPicture), ...pictures];
  const coverable = glyphs.filter((glyph) => glyph.hiddenReason === undefined).length;
  let tests = 0;
  const reaches = new Map<number, PageBox>();
  for (const cover of ordered) {
    for (let index = 0; index < cover.glyphsBefore; index += 1) {
      tests += 1;
      if (tests > MAX_COVER_TESTS_PER_PAGE || covered.size === coverable)
        return withoutOcrLayer(glyphs, covered, byPicture);
      const glyph = glyphs[index];
      if (glyph === undefined || glyph.hiddenReason !== undefined || covered.has(index)) continue;
      let reach = reaches.get(index);
      if (reach === undefined) {
        reach = glyphReach(glyph);
        reaches.set(index, reach);
      }
      if (!isInside(reach, cover.box)) continue;
      covered.add(index);
      if (cover.isPicture === true) byPicture.add(index);
    }
  }
  return withoutOcrLayer(glyphs, covered, byPicture);
}

/** The covered glyphs, less those only a PICTURE covers when no ink glyph of the page stays shown: an OCR layer under its
 *  scan (see the header). `covered` is changed in place. */
function withoutOcrLayer(
  glyphs: readonly CoverableGlyph[],
  covered: Set<number>,
  byPicture: ReadonlySet<number>,
): Set<number> {
  if (byPicture.size === 0) return covered;
  const isInkShown = (glyph: CoverableGlyph, index: number): boolean =>
    glyph.hiddenReason === undefined && !covered.has(index) && (glyph.text ?? "x").trim() !== "";
  if (!glyphs.some(isInkShown)) for (const index of byPicture) covered.delete(index);
  return covered;
}
