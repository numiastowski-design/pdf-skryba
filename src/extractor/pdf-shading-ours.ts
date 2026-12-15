/** The AXIAL GRADIENT a pattern fill paints (`/Pattern cs /Pn scn`, ISO 32000-1 §8.7.3.3 shading patterns), read from
 *  OUR dictionary: its axis, the matrix of its pattern space, and its colour stops. A vector figure draws it again
 *  (`figures/figure-svg.ts`); no rule of the text reads it.
 *  Decides: which patterns are read — a shading pattern (`/PatternType 2`) whose shading is axial (`/ShadingType 2`,
 *  §8.7.4.5.3), extended at both ends, in a colour space we convert (`pdf-colour-spaces.ts`), whose colour is ONE
 *  function of type 2 (exponential, §7.10.3) or type 3 (stitching, §7.10.4) of those; and the stops that stand for that
 *  function. A function of type 2 whose exponent is 1 is exactly two stops; any other is sampled (`EXPONENT_SAMPLES`).
 *  Written limits (the pattern stays an unknown colour, as before 15/12/2026): a tiling pattern (`/PatternType 1`), a
 *  radial or mesh shading, an axis not extended at both ends (a viewer paints nothing past it, a drawing would pad), a
 *  colour given as one function per component, a sampled or PostScript function. The shading's `/BBox` and
 *  `/Background` are not read.
 *  Population read on 15/12/2026: the shading patterns of the public fixtures are those of 05-libya p3 and p4 (Word
 *  shapes, axial, stitched), all read here. Pure. */

import { IDENTITY_MATRIX, type Matrix2D } from "doc-ir/internal";

import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { readOptionalPart } from "./pdf-objects/refusal";
import { componentsOfSpace, convertColourInSpace } from "./pdf-colour-spaces";

/** One colour along the axis: `offset` 0 at its start, 1 at its end. */
export interface GradientStop {
  readonly offset: number;
  readonly color: string;
}

/** An axial gradient. `from` and `to` are its axis in PATTERN space; `matrix` maps pattern space to the default space of
 *  the stream that paints the pattern (§8.7.3.1: its `/Matrix`, identity when absent). The walker that paints it maps
 *  that space to the page (`tables/detect/page-walk.ts`). */
export interface AxialGradient {
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  readonly matrix: Matrix2D;
  readonly stops: readonly GradientStop[];
}

/** Samples of a type 2 function whose exponent is not 1. Starting value: a curve of that kind is smooth, nine points
 *  hold it within a step of light no eye separates on a shape. */
const EXPONENT_SAMPLES = 9;
/** Bounds against a hostile file: stitching nested deeper, or more stops, and the pattern is not read. A Word shape's
 *  gradient is one stitch of two to four pieces. */
const MAX_STITCH_DEPTH = 3;
const MAX_STOPS = 64;

/** A point of the function: where along its input, and the colour components there. */
interface FunctionPoint {
  readonly at: number;
  readonly values: readonly number[];
}

const numberOf = (doc: PdfObjectsDocument, value: PdfValue | undefined): number | undefined => {
  const resolved = doc.resolve(value);
  return resolved?.kind === "number" && Number.isFinite(resolved.value) ? resolved.value : undefined;
};

/** An array of numbers, all finite, of `length` items when given; `undefined` otherwise. */
function numbersOf(doc: PdfObjectsDocument, value: PdfValue | undefined, length?: number): number[] | undefined {
  const resolved = doc.resolve(value);
  if (resolved?.kind !== "array" || (length !== undefined && resolved.items.length !== length)) return undefined;
  const numbers = resolved.items.map((item) => numberOf(doc, item));
  return numbers.every((item): item is number => item !== undefined) ? numbers : undefined;
}

/** §7.10.3: `C0 + x^N × (C1 − C0)`, x held in the function's domain. */
function exponentialPoints(
  doc: PdfObjectsDocument,
  fn: PdfDictionary,
  [low, high]: readonly [number, number],
): FunctionPoint[] | undefined {
  const domain = numbersOf(doc, fn.get("Domain"), 2);
  const exponent = numberOf(doc, fn.get("N"));
  const start = numbersOf(doc, fn.get("C0")) ?? [0];
  const end = numbersOf(doc, fn.get("C1")) ?? [1];
  if (domain === undefined || exponent === undefined || start.length !== end.length) return undefined;
  const at = (x: number): FunctionPoint => {
    const held = Math.min(Math.max(x, domain[0]!), domain[1]!);
    const share = held ** exponent;
    return Number.isFinite(share)
      ? { at: x, values: start.map((from, index) => from + share * (end[index]! - from)) }
      : { at: x, values: [] };
  };
  const samples = exponent === 1 ? 2 : EXPONENT_SAMPLES;
  const points = Array.from({ length: samples }, (_, index) => at(low + ((high - low) * index) / (samples - 1)));
  return points.every((point) => point.values.length === start.length) ? points : undefined;
}

/** §7.10.4: the pieces of a stitching function over `[low, high]`, each read through its `/Encode` and brought back. */
function stitchingPoints(
  doc: PdfObjectsDocument,
  fn: PdfDictionary,
  [low, high]: readonly [number, number],
  depth: number,
): FunctionPoint[] | undefined {
  const domain = numbersOf(doc, fn.get("Domain"), 2);
  const pieces = doc.resolve(fn.get("Functions"));
  if (domain === undefined || pieces?.kind !== "array" || pieces.items.length === 0) return undefined;
  const bounds = numbersOf(doc, fn.get("Bounds"), pieces.items.length - 1);
  const encode = numbersOf(doc, fn.get("Encode"), 2 * pieces.items.length);
  if (bounds === undefined || encode === undefined) return undefined;
  const edges = [domain[0]!, ...bounds, domain[1]!];
  const points: FunctionPoint[] = [];
  for (let index = 0; index < pieces.items.length; index += 1) {
    const [from, to] = [Math.max(edges[index]!, low), Math.min(edges[index + 1]!, high)];
    if (from > to) continue;
    const piece = stitchedPiece(doc, pieces.items[index], {
      span: [edges[index]!, edges[index + 1]!],
      encoded: [encode[2 * index]!, encode[2 * index + 1]!],
      wanted: [from, to],
      depth,
    });
    if (piece === undefined) return undefined;
    points.push(...piece);
  }
  return points;
}

/** One piece of a stitching function: its input span mapped onto its `/Encode`, read, and its points brought back to the
 *  stitching function's input. An encode that runs backwards (1 0, Word's) reads the piece backwards. */
function stitchedPiece(
  doc: PdfObjectsDocument,
  value: PdfValue | undefined,
  piece: {
    span: readonly [number, number];
    encoded: readonly [number, number];
    wanted: readonly [number, number];
    depth: number;
  },
): FunctionPoint[] | undefined {
  const [spanLow, spanHigh] = piece.span;
  const [encodeLow, encodeHigh] = piece.encoded;
  const width = spanHigh - spanLow;
  const encodeOf = (x: number): number =>
    width === 0 ? encodeLow : encodeLow + ((x - spanLow) * (encodeHigh - encodeLow)) / width;
  const encodedFrom = encodeOf(piece.wanted[0]);
  const encodedTo = encodeOf(piece.wanted[1]);
  const inner = functionPoints(
    doc,
    value,
    [Math.min(encodedFrom, encodedTo), Math.max(encodedFrom, encodedTo)],
    piece.depth + 1,
  );
  if (inner === undefined) return undefined;
  const encodedWidth = encodedTo - encodedFrom;
  // A piece encoded to one point is one colour: its points stand at the piece's two ends.
  if (encodedWidth === 0) return [piece.wanted[0], piece.wanted[1]].map((at) => ({ at, values: inner[0]!.values }));
  return inner
    .map((point) => ({
      at: piece.wanted[0] + ((point.at - encodedFrom) * (piece.wanted[1] - piece.wanted[0])) / encodedWidth,
      values: point.values,
    }))
    .sort((a, b) => a.at - b.at);
}

/** The points of a function over `[low, high]`, or `undefined` when it is not a function we read. */
function functionPoints(
  doc: PdfObjectsDocument,
  value: PdfValue | undefined,
  range: readonly [number, number],
  depth: number,
): FunctionPoint[] | undefined {
  if (depth > MAX_STITCH_DEPTH) return undefined;
  const fn = doc.resolveDictionary(value);
  const type = numberOf(doc, fn?.get("FunctionType"));
  if (fn === undefined) return undefined;
  if (type === 2) return exponentialPoints(doc, fn, range);
  if (type === 3) return stitchingPoints(doc, fn, range, depth);
  return undefined;
}

/** The stops of a shading's function over its `/Domain`, offsets from 0 to 1, in the shading's colour space. */
function shadingStops(doc: PdfObjectsDocument, shading: PdfDictionary): GradientStop[] | undefined {
  const components = componentsOfSpace(doc, doc.resolve(shading.get("ColorSpace")));
  const [low, high] = numbersOf(doc, shading.get("Domain"), 2) ?? [0, 1];
  if (components === undefined || low === undefined || high === undefined || high <= low) return undefined;
  const points = functionPoints(doc, shading.get("Function"), [low, high], 0);
  if (points === undefined || points.length < 2 || points.length > MAX_STOPS) return undefined;
  const stops: GradientStop[] = [];
  for (const point of points) {
    const color = convertColourInSpace(components, point.values);
    if (color === undefined) return undefined;
    const offset = Math.min(Math.max((point.at - low) / (high - low), 0), 1);
    // Two pieces that meet on one colour (Word's, every joint of 05-libya p3) give one stop, not two.
    const last = stops.at(-1);
    if (last?.offset !== offset || last.color !== color) stops.push({ offset, color });
  }
  return stops.length < 2 ? undefined : stops;
}

/** `/Extend [true true]`: the shading paints past both ends of its axis, as an SVG gradient pads. Absent, false (§8.7.4.5.3). */
function isExtendedBothWays(doc: PdfObjectsDocument, value: PdfValue | undefined): boolean {
  const extend = doc.resolve(value);
  if (extend?.kind !== "array" || extend.items.length !== 2) return false;
  return extend.items.every((item) => {
    const flag = doc.resolve(item);
    return flag?.kind === "bool" && flag.value;
  });
}

/** The axial gradient of the pattern a stream names `name`, or `undefined` when the pattern is not one we read (see the
 *  file's limits). A part that does not parse is a pattern not read, never a refused page. */
export function readAxialPattern(
  doc: PdfObjectsDocument,
  resources: PdfDictionary | undefined,
  name: string,
): AxialGradient | undefined {
  return readOptionalPart(() => {
    const pattern = doc.resolveDictionary(doc.resolveDictionary(resources?.get("Pattern"))?.get(name));
    if (pattern === undefined || numberOf(doc, pattern.get("PatternType")) !== 2) return undefined;
    const shading = doc.resolveDictionary(pattern.get("Shading"));
    if (shading === undefined || numberOf(doc, shading.get("ShadingType")) !== 2) return undefined;
    const coords = numbersOf(doc, shading.get("Coords"), 4);
    const extended = isExtendedBothWays(doc, shading.get("Extend"));
    if (coords === undefined || !extended || (coords[0] === coords[2] && coords[1] === coords[3])) return undefined;
    const stops = shadingStops(doc, shading);
    if (stops === undefined) return undefined;
    const m = numbersOf(doc, pattern.get("Matrix"), 6);
    const matrix = m === undefined ? IDENTITY_MATRIX : { a: m[0]!, b: m[1]!, c: m[2]!, d: m[3]!, e: m[4]!, f: m[5]! };
    return { from: { x: coords[0]!, y: coords[1]! }, to: { x: coords[2]!, y: coords[3]! }, matrix, stops };
  });
}
