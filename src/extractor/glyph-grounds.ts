/** WHAT HIDES A GLYPH IN ITS OWN GROUND: text painted in the colour of the solid rectangle it lies on. ISO 32000-2 §8.2
 *  (the painters model): an opaque colour painted over itself changes no pixel, so no viewer shows the glyph.
 *  Specimen: 55-PA p31, « 31 days or greater »: Word fills seven cells black, then writes a black « 0 » in each
 *  (owner's decision, 18/12/2026: such a cell is published empty).
 *  Decides: which painting is a ground, and whether a glyph is lost in it (`GlyphFragment.hiddenReason` `"ground"`). Two
 *  readings must agree: an opaque ground holds the glyph's whole box, and the glyph is filled with that ground's colour
 *  (`MAX_CHANNEL_GAP`). Light text on a dark ground is seen, and stays.
 *  Every doubt keeps the text (bias « we publish »):
 *  - the ground is what `./glyph-covers.ts#coverBox` calls a solid opaque rectangle (its transparency state, clip, layer);
 *  - anything ELSE painted on the glyph's box since the ground (a path, a picture, a shading, a letter still shown) would
 *    show the glyph's outline. Another rectangle of the same colour shows nothing. The width of a stroke is not read here:
 *    any stroke since the ground counts as painted on the glyph, unless its clip keeps it away;
 *  - the glyph is filled only (mode 0), under no graphics state dictionary (a blend mode), in a colour we read, and in no
 *    Type 3 font, whose glyphs may paint their own colours (§9.6.5);
 *  - a page whose only text is such text keeps it (`./glyph-positions.ts#filterGlyphs`).
 *  Like a size, it shows in no operator a pre-scan could announce, so it holds without a hiding policy.
 *  NOT here: white text on the bare page (`./glyph-shelters.ts`), text under a LATER rectangle (`./glyph-covers.ts`).
 *  Called by: the glyph walk (`./glyph-positions.ts`). */
import { coverBox, glyphReach, isInside, UNIT_SQUARE, boxThrough } from "./glyph-covers";
import type { CoverableGlyph, CoverState } from "./glyph-covers";
import type { PageBox } from "./pdf-form-window";
import type { PdfPathOperand } from "./pdf-ops";
import { cutToClip, pathBox } from "./pdf-visible-marks";

/** How far apart a glyph's colour and its ground's may be, on each channel of 255, and still be one colour to the eye.
 *  Starting value to calibrate, between two populations read on the 193 PDFs of `fixtures/` (18/12/2026): the hidden
 *  zeros of 55-PA, 0 apart, and every other text on a rectangle, more than 60 apart on one channel. */
export const MAX_CHANNEL_GAP = 4;
/** The sides a ground has at least, in points: a rule drawn as a filled rectangle (0.48 pt, Word) holds no text, and a
 *  page has thousands. Starting value to calibrate: the height of a 2 pt text, under the smallest legible one (3.5 pt). */
export const MIN_GROUND_SIDE_PT = 3;
/** How many paintings a page keeps for this reading; past it no glyph is called lost. Starting value to calibrate. */
export const MAX_GROUND_PAINTS_PER_PAGE = 20_000;
/** How many tests a page's glyphs may spend on its paintings and letters; past it the next glyphs are kept. Starting
 *  value to calibrate. */
export const MAX_GROUND_TESTS_PER_PAGE = 2_000_000;

type Channels = readonly [number, number, number];

/** One painting: the box it may show in, and its colour when it is a solid opaque rectangle. */
interface Painting {
  readonly box: PageBox;
  readonly colour?: Channels;
  /** How many glyphs the page had painted before it. */
  readonly glyphsBefore: number;
}

/** The paintings of one page, as its walk paints. */
export interface GroundList {
  readonly paintings: Painting[];
  /** The places, in `paintings`, of the rectangles large enough to hold text. */
  readonly grounds: number[];
  isFull: boolean;
  tests: number;
}

export const createGroundList = (): GroundList => ({ paintings: [], grounds: [], isFull: false, tests: 0 });

const EVERYWHERE: PageBox = { xMin: -Infinity, xMax: Infinity, yMin: -Infinity, yMax: Infinity };
const PICTURE_PAINTS = new Set(["paintImageXObject", "paintInlineImageXObject", "paintImageMaskXObject"]);
const STROKE_PAINT = /stroke/iu;
/** The operator `n` ends a path without painting it (`./pdf-paths-ours.ts`, §8.5.3.1). */
const NO_PAINT = "endPath";

/** The box a painting operator may show in, `undefined` when it paints nothing. A stroke's width is unknown here: it may
 *  show anywhere in its clip. */
function paintedBox(op: string, args: unknown, { ctm, window }: CoverState): PageBox | undefined {
  if (op === "paintShading") return window ?? EVERYWHERE;
  if (PICTURE_PAINTS.has(op)) return cutToClip(boxThrough(UNIT_SQUARE, ctm), window);
  if (op !== "constructPath" || args === null || typeof args !== "object") return undefined;
  const path = args as PdfPathOperand;
  if (path.paint === undefined || path.paint === NO_PAINT || !Array.isArray(path.subpaths)) return undefined;
  if (STROKE_PAINT.test(path.paint)) return window ?? EVERYWHERE;
  const box = pathBox(path, ctm);
  return box === undefined ? undefined : cutToClip(box, window);
}

const channelsOf = (colour: string | undefined): Channels | undefined => {
  if (colour === undefined || !/^#[0-9a-f]{6}$/u.test(colour)) return undefined;
  const value = Number.parseInt(colour.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

const isSameColour = (a: Channels, b: Channels): boolean =>
  a.every((channel, index) => Math.abs(channel - b[index]!) <= MAX_CHANNEL_GAP);

/** A painting operator joins the page's paintings; any other is ignored. */
export function rememberGround(
  list: GroundList,
  op: string,
  args: unknown,
  state: CoverState,
  context: { glyphsBefore: number; isLayerHidden: boolean },
): void {
  if (list.isFull) return;
  const box = paintedBox(op, args, state);
  if (box === undefined) return;
  if (list.paintings.length >= MAX_GROUND_PAINTS_PER_PAGE) {
    list.isFull = true;
    return;
  }
  // A path both filled and stroked is no plain ground: its outline may have another colour.
  const isPlainFill = op === "constructPath" && !STROKE_PAINT.test((args as PdfPathOperand).paint ?? "");
  const colour =
    isPlainFill && coverBox(op, args, state, context) !== undefined ? channelsOf(state.fillColour) : undefined;
  const { glyphsBefore } = context;
  const isLarge = Math.min(box.xMax - box.xMin, box.yMax - box.yMin) >= MIN_GROUND_SIDE_PT;
  if (colour !== undefined && isLarge) list.grounds.push(list.paintings.length);
  list.paintings.push({ box, glyphsBefore, ...(colour === undefined ? {} : { colour }) });
}

const doMeet = (a: PageBox, b: PageBox): boolean =>
  a.xMin < b.xMax && b.xMin < a.xMax && a.yMin < b.yMax && b.yMin < a.yMax;

/** Spends one test; false once the page's tests are spent. */
function canTest(list: GroundList): boolean {
  list.tests += 1;
  if (list.tests > MAX_GROUND_TESTS_PER_PAGE) list.isFull = true;
  return !list.isFull;
}

/** The place, in `paintings`, of the ground that holds `reach` and has the glyph's colour, unless a later rectangle of
 *  another colour holds it whole. */
function groundUnder(list: GroundList, reach: PageBox, colour: Channels): number | undefined {
  for (let index = list.grounds.length - 1; index >= 0 && canTest(list); index -= 1) {
    const place = list.grounds[index]!;
    const painting = list.paintings[place]!;
    if (!isInside(reach, painting.box)) continue;
    return isSameColour(painting.colour!, colour) ? place : undefined;
  }
  return undefined;
}

/** Was anything that would show the glyph painted on its box since its ground? */
function isOutlined(
  list: GroundList,
  place: number,
  reach: PageBox,
  colour: Channels,
  glyphs: readonly PaintedGlyph[],
) {
  for (let index = place + 1; index < list.paintings.length; index += 1) {
    if (!canTest(list)) return true;
    const painting = list.paintings[index]!;
    const isSame = painting.colour !== undefined && isSameColour(painting.colour, colour);
    if (!isSame && doMeet(reach, painting.box)) return true;
  }
  for (let index = list.paintings[place]!.glyphsBefore; index < glyphs.length; index += 1) {
    if (!canTest(list)) return true;
    const glyph = glyphs[index]!;
    if (glyph.hiddenReason === "ground" || glyph.text.trim() === "") continue;
    if (doMeet(reach, glyphReach(glyph))) return true;
  }
  return false;
}

type PaintedGlyph = CoverableGlyph & { readonly text: string };

/** Is the glyph about to be painted lost in its ground (see the header)? `glyphs`: those the page painted before it. */
export function isLostInGround(
  list: GroundList,
  glyph: CoverableGlyph,
  state: CoverState & { readonly textRenderMode: number },
  glyphs: readonly PaintedGlyph[],
): boolean {
  if (list.isFull || list.grounds.length === 0) return false;
  if (state.textRenderMode !== 0 || state.hasGraphicsStateDictionary || state.fillAlpha !== 1) return false;
  const colour = channelsOf(state.fillColour);
  if (colour === undefined) return false;
  const reach = glyphReach(glyph);
  const place = groundUnder(list, reach, colour);
  return place !== undefined && !isOutlined(list, place, reach, colour, glyphs);
}

/** Where the page writes text lost in its ground (`PdfSourcePage.lostTexts`): the middle of each such glyph, blanks
 *  aside. */
export function lostTextCentres(
  glyphs: readonly (PaintedGlyph & { readonly height: number })[],
): { x: number; y: number }[] {
  return glyphs
    .filter((glyph) => glyph.hiddenReason === "ground" && glyph.text.trim() !== "")
    .map((glyph) => ({ x: glyph.x + glyph.width / 2, y: glyph.y + glyph.height / 2 }));
}
