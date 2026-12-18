/** WHICH PICTURE IS HIDDEN BY A FILL: a picture painted, then under a solid opaque rectangle filled after it on
 *  the same page. No reader sees it (save a sliver, `MIN_HIDDEN_SHARE`), so it is not published (decision of the owner, 18/12/2026). Specimen:
 *  06-homes-england p1 paints the footer's skyline strip, then the cover's teal rectangle over the sheet, then a larger
 *  skyline: the strip came out beside it.
 *  Decides: which painting of a picture is covered, by the index of its operator (the same picture painted again over the
 *  fill is another painting, kept). What a cover is, and every doubt that keeps the picture (a `gs` in force, a clip that
 *  is not a rectangle, a colour we do not read, a hidden layer), is `./glyph-covers.ts#rememberCover`, as for a glyph.
 *  Only a RECTANGLE covers here, never another picture: a page built of stacked pictures keeps them all.
 *  The picture's box is cut to the clip's box: never smaller than what shows, so a doubt keeps it.
 *  NOT here: the text a fill hides (`./glyph-covers.ts#coveredGlyphs`), where a picture goes (`images/`).
 *  Called by: `./pdf-source.ts`, before the pictures of a page are decoded. Pure. */
import { composeMatrix, IDENTITY_MATRIX, type Matrix2D } from "doc-ir/internal";
import { applyFillColourOperator } from "./glyph-colours";
import {
  boxThrough,
  createCoverList,
  enterForm,
  isBoxClipPath,
  MAX_COVER_TESTS_PER_PAGE,
  rememberCover,
  UNIT_SQUARE,
  type CoverList,
  type CoverState,
} from "./glyph-covers";
import type { PageBox } from "./pdf-form-window";
import { GraphicsStateStack, HiddenLayerStack, type PdfOperator, type PdfPathOperand } from "./pdf-ops";
import { cutToClip, narrowClip, readAlpha } from "./pdf-visible-marks";

type State = { -readonly [Key in keyof CoverState]: CoverState[Key] } & { textRenderMode: number };

/** The operators that paint a picture (ISO 32000-1 §8.9). */
const PICTURE_OPS: ReadonlySet<string> = new Set([
  "paintImageXObject",
  "paintInlineImageXObject",
  "paintImageMaskXObject",
]);
/** The text rendering modes 4 to 7 add the text to the clip (ISO 32000-1 §9.3.6, Table 106). */
const FIRST_CLIP_MODE = 4;

/** The share of a picture's area ONE fill must hide. Starting value to calibrate. Measured on 18/12/2026 over every PDF of
 *  `fixtures/`: one picture only is hidden beyond a fifth, 06-homes p1 at 0.9975 (the teal starts 1.5 pt inside the
 *  sheet); no other population to set it against, so it stays next to the whole. */
const MIN_HIDDEN_SHARE = 0.99;

interface Walk {
  readonly stack: GraphicsStateStack<State>;
  readonly layers: HiddenLayerStack;
  readonly covers: CoverList;
  readonly pictures: { at: number; box: PageBox }[];
}

/** A path: it may cover what is painted before it, under the clip in force; its own `W` narrows the clip after it. */
function applyPath(args: unknown, walk: Walk): void {
  const state = walk.stack.current;
  rememberCover(walk.covers, "constructPath", args, state, {
    glyphsBefore: walk.pictures.length,
    isLayerHidden: walk.layers.isHidden,
  });
  const path = args as PdfPathOperand | null;
  if (path === null || typeof path !== "object" || path.clip !== true || !Array.isArray(path.subpaths)) return;
  state.isClipRectangular &&= isBoxClipPath(path, state.ctm);
  state.window = narrowClip(path, { matrix: state.ctm, clip: state.window });
}

/** The graphics state a cover reads: `q`, `Q`, `cm`, `gs`, `Tr`, the forms, the text that joins the clip, the colour. */
function applyStateOperator(op: string, args: unknown, { stack }: Walk): void {
  const state = stack.current;
  switch (op) {
    case "save":
      stack.save();
      return;
    case "restore":
    case "paintFormXObjectEnd":
      stack.restore();
      return;
    case "transform":
      state.ctm = composeMatrix(args as Matrix2D, state.ctm);
      return;
    case "setGState":
      state.fillAlpha = readAlpha(args, state.fillAlpha, "ca");
      state.hasGraphicsStateDictionary = true;
      return;
    case "setTextRenderingMode":
      state.textRenderMode = (args as number[])[0] ?? 0;
      return;
    case "showText":
    case "showSpacedText":
      if (state.textRenderMode >= FIRST_CLIP_MODE) state.hasTextClip = true;
      return;
    case "paintFormXObjectBegin":
      stack.form((top) => enterForm(top, args));
      return;
    default:
      applyFillColourOperator(op, args, state);
  }
}

/** The share of a box's area that lies inside another box; 0 for a box with no area. */
function hiddenShare(box: PageBox, cover: PageBox): number {
  const width = Math.min(box.xMax, cover.xMax) - Math.max(box.xMin, cover.xMin);
  const height = Math.min(box.yMax, cover.yMax) - Math.max(box.yMin, cover.yMin);
  const area = (box.xMax - box.xMin) * (box.yMax - box.yMin);
  return width > 0 && height > 0 && area > 0 ? (width * height) / area : 0;
}

/** The pictures of a walk that lie inside a cover filled after them. Past `MAX_COVER_TESTS_PER_PAGE` the rest is kept. */
function hiddenPictures({ covers, pictures }: Walk): Set<number> {
  const hidden = new Set<number>();
  if (covers.isFull) return hidden;
  let tests = 0;
  for (const cover of covers.covers)
    for (const { at, box } of pictures.slice(0, cover.glyphsBefore)) {
      tests += 1;
      if (tests > MAX_COVER_TESTS_PER_PAGE) return hidden;
      if (hiddenShare(box, cover.box) >= MIN_HIDDEN_SHARE) hidden.add(at);
    }
  return hidden;
}

/** The indices, in `ops`, of the operators that paint a picture a later fill wholly hides. */
export function coveredPictures(
  ops: readonly PdfOperator[],
  isLayerVisible?: (group: unknown) => boolean,
): ReadonlySet<number> {
  // Most pages paint no picture, and nothing before the first one can cover: they pay this one look.
  if (!ops.some(({ operator }) => PICTURE_OPS.has(operator))) return new Set();
  const walk: Walk = {
    stack: new GraphicsStateStack<State>({
      ctm: IDENTITY_MATRIX,
      fillColour: "#000000",
      fillAlpha: 1,
      window: undefined,
      hasGraphicsStateDictionary: false,
      hasTextClip: false,
      isClipRectangular: true,
      textRenderMode: 0,
    }),
    layers: new HiddenLayerStack(),
    covers: createCoverList(),
    pictures: [],
  };
  for (const [at, { operator, operands }] of ops.entries()) {
    if (operator === "constructPath") applyPath(operands, walk);
    else if (PICTURE_OPS.has(operator)) {
      const { ctm, window } = walk.stack.current;
      const box = cutToClip(boxThrough(UNIT_SQUARE, ctm), window);
      if (box !== undefined) walk.pictures.push({ at, box });
    } else if (operator === "endMarkedContent") walk.layers.leave();
    else if (operator === "beginMarkedContent" || operator === "beginMarkedContentProps")
      walk.layers.enter(operator, operands, isLayerVisible);
    else applyStateOperator(operator, operands, walk);
  }
  return hiddenPictures(walk);
}

/** What stands for the painting of a hidden picture: it paints nothing, and no walk knows it. */
const COVERED_PICTURE: PdfOperator = { operator: "coveredPicture", operands: null };

/** The operators of a page, those that paint a picture a later fill hides made to paint nothing. Every other operator
 *  keeps its place: a walk dates the marks by it, and the text is dated by the same list, whole (`PdfOperator` index). */
export function withoutCoveredPictures(
  ops: PdfOperator[],
  isLayerVisible: ((group: unknown) => boolean) | undefined,
): PdfOperator[] {
  const covered = coveredPictures(ops, isLayerVisible);
  return covered.size === 0 ? ops : ops.map((op, index) => (covered.has(index) ? COVERED_PICTURE : op));
}
