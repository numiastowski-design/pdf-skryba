/** WHICH WORD a row of big letter shapes spells, read from the document itself: each shape is compared with the outlines
 *  of the fonts the PDF embeds for its own text, whose `cmap` names each glyph. No letter is guessed from its look: a
 *  shape is a letter when it IS that letter's outline, drawn larger and turned.
 *  Three readings must agree, else no word is given:
 *   - the outline: every point of the shape lies on the glyph's contour, and back;
 *   - the line: one font, one direction, one scale and one baseline carry every letter (this tells an « I » from an « l »
 *     or a dash, each a plain bar);
 *   - the spacing: each letter starts where the font's own advance of the letter before puts it; a wider step is a space.
 *  One script at a time (a Latin « A » and a Greek « Α » are one outline), and one word only: two candidate words, none.
 *  NOT here: which shapes are such a row (`columns/families/diagonal-watermark.ts`), the fonts (`./pdf-watermark-word.ts`).
 *  Written limits: a font whose program is not TrueType, an accented letter (a composite glyph), a slanted word. */
import type { CmapLookup } from "./pdf-fonts/truetype-cmap";
import type { GlyphOutline, TrueTypeOutlines } from "./truetype-outlines";

interface Point {
  readonly x: number;
  readonly y: number;
}
export type Shape = readonly (readonly Point[])[];

/** The work left for a whole document, in point comparisons (a bound against a hostile file). */
export interface OutlineBudget {
  left: number;
  /** The outline points its fonts may still hold in memory (a 5 KB program whose every code names one heavy glyph held
   *  390 MB, 18/12/2026). */
  points: number;
}
/** One reading of 38-SOP's nine letters against its five fonts spends 3.4 million; a word drawn again is not read again
 *  (`./pdf-watermark-word.ts`). */
export const createOutlineBudget = (): OutlineBudget => ({ left: 15_000_000, points: 1_000_000 });

/** Starting values to calibrate (38-SOP, 18/12/2026), the first as a share of the letter's box: its nine letters lie within
 *  0.0011 of their own glyph, the nearest other letter is at 0.087 (« w » for « W »), then 0.11 (« N » for « H »). */
const MAX_OFF_OUTLINE = 0.02;
/** Two letters of one line share their scale within this ratio (« I » and « l » of Arial differ by 0.075) and their
 *  baseline and spacing within these shares of the em; a step wider than `MIN_SPACE_EM` holds a space (Arial's: 0.278).
 *  38-SOP: scales within 0.0015, baselines and spacing the font's own to 0.001 em. */
const SAME_SCALE = 0.03;
const SAME_LINE_EM = 0.03;
const MAX_KERNING_EM = 0.12;
const MIN_SPACE_EM = 0.2;

/** The scripts a word is read in, one at a time, with the digits and the signs they share. */
const SCRIPTS: readonly (readonly [number, number])[] = [
  [0x41, 0x24f],
  [0x370, 0x3ff],
  [0x400, 0x4ff],
];
const SHARED: readonly [number, number] = [0x21, 0x40];
const WRITTEN = /[\p{L}\p{N}\p{P}\p{S}]/u;

interface Box {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

const boxOf = (shape: Shape): Box => {
  let [xMin, xMax, yMin, yMax] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const contour of shape)
    for (const { x, y } of contour) {
      xMin = Math.min(xMin, x);
      xMax = Math.max(xMax, x);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
  return { xMin, xMax, yMin, yMax };
};

/** A shape brought to the unit box, with its ink as a share of that box. */
interface Normal {
  readonly box: Box;
  readonly shape: Shape;
  readonly ink: number;
  readonly points: number;
}

function normalise(shape: Shape): Normal | undefined {
  const box = boxOf(shape);
  const [width, height] = [box.xMax - box.xMin, box.yMax - box.yMin];
  if (!(width > 0) || !(height > 0)) return undefined;
  const unit = shape.map((contour) =>
    contour.map(({ x, y }) => ({ x: (x - box.xMin) / width, y: (y - box.yMin) / height })),
  );
  let [ink, points] = [0, 0];
  for (const contour of unit) {
    points += contour.length;
    contour.forEach((point, index) => {
      const next = contour[(index + 1) % contour.length]!;
      ink += (point.x * next.y - next.x * point.y) / 2;
    });
  }
  return { box, shape: unit, ink: Math.abs(ink), points };
}

const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const square = dx * dx + dy * dy;
  const t = square === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / square));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/** Whether every point of `one` lies on a contour of `other`. */
const liesOn = (one: Shape, other: Shape): boolean =>
  one.every((contour) =>
    contour.every((point) =>
      other.some((line) =>
        line.some((from, index) => distanceToSegment(point, from, line[(index + 1) % line.length]!) <= MAX_OFF_OUTLINE),
      ),
    ),
  );

/** A character a shape may be, with the scale and the origin its font's glyph takes on the line. */
interface Candidate {
  readonly character: string;
  readonly scaleX: number;
  readonly scaleY: number;
  /** Where the glyph's origin falls, in the line's frame. */
  readonly originX: number;
  readonly baseline: number;
  readonly advance: number;
}

interface Glyph {
  readonly character: string;
  readonly outline: GlyphOutline;
  readonly normal: Normal;
}

/** A font of the document, its letters read once: the glyphs of each script, one entry per character. */
export interface OutlineFont {
  readonly unitsPerEm: number;
  readonly scripts: readonly (readonly Glyph[])[];
}

/** The font's letters, or `undefined` once the budget's points are spent: a font half read could name a letter wrong. */
export function outlineFontOf(
  outlines: TrueTypeOutlines,
  cmap: CmapLookup,
  budget: OutlineBudget,
): OutlineFont | undefined {
  // A glyph several codes name is read, and held, once.
  const drawn = new Map<number, Pick<Glyph, "outline" | "normal"> | undefined>();
  const drawnOf = (glyph: number): Pick<Glyph, "outline" | "normal"> | undefined => {
    if (drawn.has(glyph) || budget.points <= 0) return drawn.get(glyph);
    const outline = outlines.outlineOf(glyph);
    const normal = outline === undefined ? undefined : normalise(outline.contours);
    const read = outline === undefined || normal === undefined ? undefined : { outline, normal };
    budget.points -= normal?.points ?? 0;
    drawn.set(glyph, read);
    return read;
  };
  const scripts = SCRIPTS.map((script) => glyphsOf(drawnOf, cmap, script));
  return budget.points <= 0 ? undefined : { unitsPerEm: outlines.unitsPerEm, scripts };
}

function glyphsOf(
  drawnOf: (glyph: number) => Pick<Glyph, "outline" | "normal"> | undefined,
  cmap: CmapLookup,
  script: readonly [number, number],
): Glyph[] {
  const glyphs: Glyph[] = [];
  for (const [from, to] of [SHARED, script])
    for (let code = from; code <= to; code += 1) {
      const character = String.fromCodePoint(code);
      const glyph = WRITTEN.test(character) ? cmap(code) : undefined;
      const read = glyph === undefined ? undefined : drawnOf(glyph);
      if (read !== undefined) glyphs.push({ character, ...read });
    }
  return glyphs;
}

/** The characters whose outline `letter` is, `undefined` when the budget ends first. */
function candidatesOf(letter: Normal, glyphs: readonly Glyph[], budget: OutlineBudget): Candidate[] | undefined {
  const candidates: Candidate[] = [];
  for (const { character, outline, normal } of glyphs) {
    // Two cheap refusals first: another number of contours, another share of ink in its box.
    if (normal.shape.length !== letter.shape.length || Math.abs(normal.ink - letter.ink) > 2 * MAX_OFF_OUTLINE)
      continue;
    budget.left -= 2 * letter.points * normal.points;
    if (budget.left < 0) return undefined;
    if (!liesOn(letter.shape, normal.shape) || !liesOn(normal.shape, letter.shape)) continue;
    const scaleX = (letter.box.xMax - letter.box.xMin) / (normal.box.xMax - normal.box.xMin);
    const scaleY = (letter.box.yMax - letter.box.yMin) / (normal.box.yMax - normal.box.yMin);
    candidates.push({
      character,
      scaleX,
      scaleY,
      originX: letter.box.xMin - normal.box.xMin * scaleX,
      baseline: letter.box.yMin - normal.box.yMin * scaleY,
      advance: outline.advance * scaleX,
    });
  }
  return candidates;
}

const isClose = (one: number, other: number, ratio: number): boolean => Math.abs(one / other - 1) <= ratio;

/** The word the letters spell on the line `anchor` sets, or `undefined`. */
function wordOn(anchor: Candidate, letters: readonly (readonly Candidate[])[], unitsPerEm: number): string | undefined {
  const [emX, emY] = [anchor.scaleX * unitsPerEm, anchor.scaleY * unitsPerEm];
  const line: Candidate[] = [];
  for (const candidates of letters) {
    const fitting = candidates.filter(
      (candidate) =>
        isClose(candidate.scaleX, anchor.scaleX, SAME_SCALE) &&
        isClose(candidate.scaleY, anchor.scaleY, SAME_SCALE) &&
        Math.abs(candidate.baseline - anchor.baseline) <= SAME_LINE_EM * emY,
    );
    if (fitting.length !== 1) return undefined;
    line.push(fitting[0]!);
  }
  let word = line[0]!.character;
  for (let index = 1; index < line.length; index += 1) {
    const [previous, next] = [line[index - 1]!, line[index]!];
    const extra = (next.originX - previous.originX - previous.advance) / emX;
    if (Math.abs(extra) > MAX_KERNING_EM && extra < MIN_SPACE_EM) return undefined;
    word += (extra >= MIN_SPACE_EM ? " " : "") + next.character;
  }
  return word;
}

/** The four ways the line may run: along or across the direction most of the letters' straight edges share (their stems
 *  and their bars), either way. Degrees are counted in halves. */
function directionsOf(shapes: readonly Shape[]): number[] {
  const HALF_DEGREES = 180;
  const lengths = new Float64Array(HALF_DEGREES);
  const turned = (angle: number): number => ((angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  const edges: { angle: number; length: number }[] = [];
  for (const shape of shapes)
    for (const contour of shape)
      contour.forEach((from, index) => {
        const to = contour[(index + 1) % contour.length]!;
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        if (length === 0) return;
        const angle = turned(Math.atan2(to.y - from.y, to.x - from.x));
        edges.push({ angle, length });
        lengths[Math.min(HALF_DEGREES - 1, Math.floor((angle / (Math.PI / 2)) * HALF_DEGREES))]! += length;
      });
  // The fullest bin, then the mean of the edges around its middle: a direction on a bin's edge is not cut in two.
  const step = Math.PI / 2 / HALF_DEGREES;
  const middle = (lengths.indexOf(Math.max(...lengths)) + 1 / 2) * step;
  let [sum, weight] = [0, 0];
  for (const { angle, length } of edges) {
    const off = turned(angle - middle + Math.PI / 4) - Math.PI / 4;
    if (Math.abs(off) > step) continue;
    sum += off * length;
    weight += length;
  }
  const direction = middle + (weight === 0 ? 0 : sum / weight);
  return [0, 1, 2, 3].map((quarter) => direction + (quarter * Math.PI) / 2);
}

const turnBack = (shape: Shape, angle: number): Shape => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return shape.map((contour) => contour.map(({ x, y }) => ({ x: x * cos + y * sin, y: y * cos - x * sin })));
};

/** The one word `shapes` spell in the outlines of `fonts`, or `undefined`. */
export function readOutlinedWord(
  shapes: readonly Shape[],
  fonts: readonly OutlineFont[],
  budget: OutlineBudget,
): string | undefined {
  const words = new Set<string>();
  for (const angle of directionsOf(shapes)) {
    const letters = shapes.map((shape) => normalise(turnBack(shape, angle)));
    if (letters.some((letter) => letter === undefined)) return undefined;
    const row = letters as Normal[];
    row.sort((a, b) => a.box.xMin - b.box.xMin);
    for (const font of fonts)
      for (const glyphs of font.scripts) {
        const candidates: Candidate[][] = [];
        for (const letter of row) {
          const found = candidatesOf(letter, glyphs, budget);
          if (found === undefined) return undefined;
          // One shape that is no letter of this font: no word of it.
          if (found.length === 0) break;
          candidates.push(found);
        }
        if (candidates.length < row.length) continue;
        // The line is set by the letter that leaves the least choice.
        const surest = candidates.reduce((a, b) => (b.length < a.length ? b : a));
        const choices = candidates.reduce((sum, each) => sum + each.length, 0);
        for (const anchor of surest) {
          budget.left -= choices;
          if (budget.left < 0) return undefined;
          const word = wordOn(anchor, candidates, font.unitsPerEm);
          if (word !== undefined) words.add(word);
        }
      }
  }
  return words.size === 1 ? [...words][0] : undefined;
}
