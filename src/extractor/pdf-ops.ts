/** The only file that knows how an operator's arguments are encoded in the named operator list our reader produces
 *  (`pdf-ops-ours.ts`): the operator stream decoded once, into names and plain values, and the two stacks every walk
 *  of it keeps (the graphics state, §8.4.2, and optional content, §8.11.3.2).
 *  NOT here: what the operators mean geometrically (`extractor/glyph-positions.ts`, `tables/detect/page-walk.ts`),
 *  nor the object store (`extractor/pdf-images.ts`).
 *
 * WHY ONE FILE KNOWS THE ENCODING: spread across the walkers, mixed with the geometric reconstruction, the encoding of
 * a matrix was read wrongly twice — once as `args as number[]` on an object with numeric keys — and both readings
 * returned `NaN`.
 *
 * A matrix may arrive under FOUR encodings: six flat numbers, a `Float32Array`, an object with numeric keys, and either
 * of these forms WRAPPED in a one-element array. **The reading is INDEXED, never based on `.length`**: a `Float32Array`
 * has one, an object with numeric keys does not. We check what we need — six numbers at indices 0 to 5 — rather than
 * the type of the container. After `decodeOperators`, `transform` and `setTextMatrix` carry an ordinary `Matrix2D`.
 *
 * WHAT IS DELIBERATELY NOT NORMALISED: the other arguments are already ordinary arrays and pass through as they are.
 * Normalising them too would require specifying every operator. We decode what is TRICKY, not everything that exists.
 */

import { ReaderError } from "doc-ir";
import type { Matrix2D } from "doc-ir/internal";

/**
 * An operation of the stream, NAMED, with its arguments unfolded.
 *
 * `operands` is a `Matrix2D` for `transform` and `setTextMatrix`, and the raw
 * argument for everything else — see "what is not normalised".
 */
export interface PdfOperator {
  operator: string;
  operands: unknown;
}

/** The operations whose argument IS a matrix, and which are therefore the only ones
 *  to go through the unfolding above. */
const MATRIX_OPERATORS = new Set(["transform", "setTextMatrix"]);

/** A point in PATH space — the current matrix has not yet been
 *  applied to it, that is the consumer's role. */
interface PathPoint {
  x: number;
  y: number;
}

/** `constructPath`, unfolded: the paint operation, the sub-paths already
 *  decoded, and the bounding box when the path carries one. */
export interface PdfPathOperand {
  /** The raw code of the paint operation. */
  paintOperator: number;
  /** That same code, NAMED (`"stroke"`, `"fill"`, `"eoFillStroke"`…). Absent
   *  when no code table was provided, or when the code is not
   *  in it — a CLIPPING path alone is never painted, and that is not an
   *  anomaly. It is this name that lets the consumer classify a paint
   *  without needing `OPS`. */
  paint?: string;
  subpaths: PathPoint[][];
  /** The subpaths with every curve cut into chords (`flattenPathSubpaths`): present only when the path holds a curve and
   *  stays under the caller's point cap. What a figure draws a disc or a pie slice from; `subpaths` stays straight.
   *  Frozen, and shared by every call of a form that paints it (`pdf-paths-ours.ts#copyPainted`). */
  outlines?: readonly (readonly Readonly<PathPoint>[])[];
  minMax?: number[];
  /** A `W` or `W*` came before the painting operator: the path also CLIPS what follows (§8.5.4). Absent otherwise. */
  clip?: true;
  /** The path holds a curve, which `subpaths` does not carry: they are not its whole shape (18/12/2026, a clip read as a
   *  rectangle by its straight corners alone). Absent otherwise. */
  hasCurve?: true;
}

/** `n` numbers at indices 0..n-1, whatever the container — `Array`,
 *  `Float32Array`, or object with numeric keys. `undefined` otherwise. */
function readNumbersAt(source: unknown, count: number): number[] | undefined {
  const values = Array.from({ length: count }, (_, index) => {
    const value = (source as Record<number, unknown> | undefined)?.[index];
    return typeof value === "number" ? value : undefined;
  });
  return values.every((value): value is number => value !== undefined) ? values : undefined;
}

/** Six numbers at indices 0..5 (a matrix); `undefined` when the shape carries fewer. */
const readSixNumbers = (source: unknown): number[] | undefined => readNumbersAt(source, 6);

/** A matrix operand, under any of its four encodings. */
function readMatrixOperand(args: unknown): Matrix2D {
  const numbers = readSixNumbers(args) ?? (Array.isArray(args) ? readSixNumbers(args[0]) : undefined);
  if (numbers === undefined) throw new ReaderError("EXTRACT_FAILED", "text matrix: unrecognized argument shape");
  return createMatrix(numbers);
}

/** The form XObject `/Matrix` of a `paintFormXObjectBegin` op (`args[0]`: an
 *  Array, a Float32Array or null), or `undefined` when it is not six finite numbers. */
export function readFormMatrix(args: unknown): Matrix2D | undefined {
  const numbers = Array.isArray(args) ? readSixNumbers(args[0]) : undefined;
  if (numbers === undefined || !numbers.every(Number.isFinite)) return undefined;
  return createMatrix(numbers);
}

/** Whether a form's begin says the form belongs to a layer (`/OC`), third operand of `paintFormXObjectBegin`. */
export const isFormInLayer = (args: unknown): boolean => Array.isArray(args) && args[2] === true;

/** The form XObject `/BBox` of a `paintFormXObjectBegin` op (`args[1]`: four numbers in the form's own space), or
 *  `undefined` when it is not four finite numbers. */
export function readFormBBox(args: unknown): [number, number, number, number] | undefined {
  const box = Array.isArray(args) ? readNumbersAt(args[1], 4) : undefined;
  return box !== undefined && box.every(Number.isFinite) ? (box as [number, number, number, number]) : undefined;
}

/** Deepest `q` nesting kept by the PDF walks. Past it `q` pushes nothing and the
 *  surplus is counted, so each later `Q` pairs with an unpushed `q` first.
 *  Starting value to calibrate: our own choice, not measured on a corpus (a legitimate
 *  page nests a handful of `q`; the point is to bound the stack against a hostile file). */
export const GRAPHICS_STATE_MAX_DEPTH = 256;

/** The graphics-state stack of a PDF walk (`q`/`Q` and form XObjects), bounded by
 *  GRAPHICS_STATE_MAX_DEPTH. Each consumer chooses its state shape `S` (copied by
 *  spread on `save`). Past the cap a push is only counted, and the next pops pair
 *  with those counted pushes first. */
export class GraphicsStateStack<S extends object> {
  private readonly states: S[];
  private unpushed = 0;

  constructor(initial: S) {
    this.states = [initial];
  }

  /** The state ops mutate in place. */
  get current(): S {
    return this.states[this.states.length - 1]!;
  }

  /** `q`. */
  save(): void {
    if (this.states.length < GRAPHICS_STATE_MAX_DEPTH) this.states.push({ ...this.current });
    else this.unpushed += 1;
  }

  /** `Q`, or the end of a form XObject. A surplus `Q` on the base state is ignored. */
  restore(): void {
    if (this.unpushed > 0) this.unpushed -= 1;
    else if (this.states.length > 1) this.states.pop();
  }

  /** Begin of a form XObject: its own state, derived from the current one. Past the
   *  cap the form is not isolated and its end is paired like a surplus `Q`. */
  form(derive: (top: S) => S): void {
    if (this.states.length < GRAPHICS_STATE_MAX_DEPTH) this.states.push(derive(this.current));
    else this.unpushed += 1;
  }
}

/** The optional-content (`BDC /OC … EMC`, ISO 32000-1 §8.11.3.2) nesting of a PDF walk. Every marked-content begin
 *  pushes a level, so a plain `BMC` nests correctly; a level hides when it is a switched-off layer. A surplus `EMC` is
 *  ignored. Optional content arrives as `["OC", group]` (`group` null when it could not be read: shown). */
export class HiddenLayerStack {
  private readonly levels: boolean[] = [];
  private hiddenCount = 0;

  /** `BMC` / `BDC`. Without a verdict (`isLayerVisible` undefined) nothing is ever hidden. */
  enter(op: string, args: unknown, isLayerVisible: ((group: unknown) => boolean) | undefined): void {
    const hides =
      isLayerVisible !== undefined &&
      op === "beginMarkedContentProps" &&
      Array.isArray(args) &&
      args[0] === "OC" &&
      args[1] != null &&
      !isLayerVisible(args[1]);
    this.levels.push(hides);
    if (hides) this.hiddenCount += 1;
  }

  /** `EMC`. */
  leave(): void {
    if (this.levels.pop() === true) this.hiddenCount -= 1;
  }

  /** True inside at least one switched-off layer. */
  get isHidden(): boolean {
    return this.hiddenCount > 0;
  }
}

/** The matrix of six numbers `[a b c d e f]`. */
const createMatrix = (numbers: readonly number[]): Matrix2D => ({
  a: numbers[0]!,
  b: numbers[1]!,
  c: numbers[2]!,
  d: numbers[3]!,
  e: numbers[4]!,
  f: numbers[5]!,
});

/**
 * A numeric operator list (`fnArray` of codes, `argsArray` of their arguments) → named, unfolded operations.
 *
 * `OPS` is INJECTED rather than imported: this module depends on no reader,
 * so it stays testable without paying for the import. It is the boundary (`pdf-source.ts`) that
 * provides it.
 *
 * An unknown code is IGNORED, never named: the stream contains colours,
 * paths and images that do not concern us, and giving them a name
 * would make a consumer throw that only throws on what looks like text.
 */
export function decodeOperators(
  opList: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> },
  OPS: Record<string, number>,
): PdfOperator[] {
  const nameByCode = new Map<number, string>(Object.entries(OPS).map(([name, code]) => [code, name]));
  const decoded: PdfOperator[] = [];
  for (let index = 0; index < opList.fnArray.length; index++) {
    const name = nameByCode.get(opList.fnArray[index]!);
    if (name === undefined) continue;
    const rawArgs = opList.argsArray[index];
    if (MATRIX_OPERATORS.has(name)) decoded.push({ operator: name, operands: readMatrixOperand(rawArgs) });
    else if (name === "constructPath") decoded.push({ operator: name, operands: readPathOperand(rawArgs, OPS) });
    else decoded.push({ operator: name, operands: rawArgs });
  }
  return decoded;
}

/** The sub-paths of a `constructPath` op's packed segments (a flat numeric array, an encoding pinned by its tests):
 *  `[segmentCode, ...coordinates]` repeated, `0` = moveTo (2 coordinates), `1` = lineTo (2 coordinates), `4` =
 *  closePath (no coordinates, and it REPEATS the sub-path's starting point — see the code). Any other code (a curve)
 *  stops decoding THAT path: a straight-line table border is what the detector needs, a curve is never one, so
 *  stopping on an unrecognized segment is a documented limitation, not a silently wrong answer. */
export function decodePathSubpaths(packed: ArrayLike<number>): { x: number; y: number }[][] {
  const subpaths: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  let i = 0;
  while (i < packed.length) {
    const code = packed[i];
    if (code === 0) {
      if (current.length > 0) subpaths.push(current);
      current = [{ x: packed[i + 1]!, y: packed[i + 2]! }];
      i += 3;
    } else if (code === 1) {
      current.push({ x: packed[i + 1]!, y: packed[i + 2]! });
      i += 3;
    } else if (code === 4) {
      // SUB-PATH CLOSING (§8.5.2.1, `h`). Skipping this code would cost the LAST SIDE of every rectangle: four points
      // only describe three segments, and the fourth connects the last point to the first. A frame drawn ONCE then
      // offers one vertical where a grid needs two, and the block it frames disappears without any signal.
      //
      // Repeating the starting point is the faithful form of a closed polyline:
      // `subpathsToSegments` draws the missing side from it without having to
      // know anything about closing, and the segment thus emitted carries the same
      // paint as the other three since it comes out of the SAME path.
      const start = current[0];
      if (start !== undefined && current.length > 1) current.push({ ...start });
      i += 1;
    } else {
      break;
    }
  }
  if (current.length > 0) subpaths.push(current);
  return subpaths;
}

/** The chords each cubic curve is cut into. Starting value to calibrate: the farthest a chord strays from its arc is
 *  0.34 pt on a pie of radius 105 pt (06 p82), 0.01 pt on a disc of 5 pt (06 p38). */
const CURVE_CHORDS = 8;

/** The point a cubic Bézier curve (§8.5.2.2) reaches at `t`, from `from` through the six coordinates at `at`. */
function bezierPoint(packed: ArrayLike<number>, at: number, from: PathPoint, t: number): PathPoint {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return {
    x: a * from.x + b * packed[at]! + c * packed[at + 2]! + d * packed[at + 4]!,
    y: a * from.y + b * packed[at + 1]! + c * packed[at + 3]! + d * packed[at + 5]!,
  };
}

/** How far a curve's control points may stand from its chord, in points, for one chord to stand for it; past it, more
 *  chords, up to `CURVE_CHORDS` (a chord strays at most about a quarter of that from its arc). Starting value to
 *  calibrate: 55-PA p11's outlined labels (316 to 354 curves each) bulge under 0.1 pt on most curves. */
const FLATNESS_PT = 0.1;

/** The points a fill cut by its flatness may keep (`flattenFillOutlines`). Starting value to calibrate: 55-PA p11's
 *  outlined labels hold 376 to 409 points so cut, p14's 114 to 165; the page's and the figure's caps bound the rest
 *  (`pdf-visible-marks.ts#MAX_PAGE_SHAPE_POINTS`, `figures/vector-figures.ts#MAX_FIGURE_POINTS`). */
export const MAX_OUTLINE_POINTS = 1_000;

/** The chords of the curve at `at` from `from`: `CURVE_CHORDS`, or by its flatness (`FLATNESS_PT`). */
type ChordCount = (packed: ArrayLike<number>, at: number, from: PathPoint) => number;
const EIGHT_CHORDS: ChordCount = () => CURVE_CHORDS;
const BY_FLATNESS: ChordCount = (packed, at, from) => {
  const [dx, dy] = [packed[at + 4]! - from.x, packed[at + 5]! - from.y];
  const length = Math.hypot(dx, dy);
  const off = (x: number, y: number): number =>
    length === 0 ? Math.hypot(x - from.x, y - from.y) : Math.abs((x - from.x) * dy - (y - from.y) * dx) / length;
  const bulge = Math.max(off(packed[at]!, packed[at + 1]!), off(packed[at + 2]!, packed[at + 3]!));
  return Math.min(CURVE_CHORDS, Math.max(1, Math.ceil(Math.sqrt(bulge / FLATNESS_PT))));
};

/** The subpaths of a packed path (`decodePathSubpaths`' codes, plus `2` = a cubic curve, six coordinates) with each curve
 *  cut into `CURVE_CHORDS` chords. `undefined` when the path holds no curve (its subpaths say it all), on an unknown code
 *  or a truncated one, or past `maxPoints` points: the caller's bound, checked as the points are made. */
export function flattenPathSubpaths(packed: ArrayLike<number>, maxPoints: number): PathPoint[][] | undefined {
  const flat = flatten(packed, maxPoints, EIGHT_CHORDS);
  return flat === "over" ? undefined : flat;
}

/** A fill's outlines for the figures: `flattenPathSubpaths` under `maxPoints`; past it, each curve cut by its flatness
 *  under `MAX_OUTLINE_POINTS` (17/12/2026: an axis label drawn as its glyphs' outlines, 55-PA p11, holds 2 590 to 2 883
 *  points at eight chords, 376 to 409 so). A fill under the first cap keeps its eight chords: nothing changes for it. */
export function flattenFillOutlines(packed: ArrayLike<number>, maxPoints: number): PathPoint[][] | undefined {
  const flat = flatten(packed, maxPoints, EIGHT_CHORDS);
  if (flat !== "over") return flat;
  const coarse = flatten(packed, MAX_OUTLINE_POINTS, BY_FLATNESS);
  return coarse === "over" ? undefined : coarse;
}

function flatten(
  packed: ArrayLike<number>,
  maxPoints: number,
  chordsOf: ChordCount,
): PathPoint[][] | "over" | undefined {
  const subpaths: PathPoint[][] = [];
  let current: PathPoint[] = [];
  let points = 0;
  let curves = 0;
  let i = 0;
  while (i < packed.length) {
    const code = packed[i];
    const count = code === 2 ? 6 : code === 4 ? 0 : 2;
    if (i + count >= packed.length || (code !== 0 && code !== 1 && code !== 2 && code !== 4)) return undefined;
    let made = 1;
    if (code === 0) {
      if (current.length > 0) subpaths.push(current);
      current = [{ x: packed[i + 1]!, y: packed[i + 2]! }];
    } else if (code === 1) current.push({ x: packed[i + 1]!, y: packed[i + 2]! });
    else if (code === 2) {
      const from = current[current.length - 1];
      if (from === undefined) return undefined;
      made = chordsOf(packed, i + 1, from);
      for (let chord = 1; chord <= made; chord += 1) current.push(bezierPoint(packed, i + 1, from, chord / made));
      curves += 1;
    } else {
      // A close repeats the start, as `decodePathSubpaths` does.
      const start = current[0];
      if (start !== undefined && current.length > 1) current.push({ ...start });
    }
    points += made;
    if (points > maxPoints) return "over";
    i += 1 + count;
  }
  if (current.length > 0) subpaths.push(current);
  return curves > 0 ? subpaths : undefined;
}

/**
 * `constructPath`, unfolded — **its wrapper included**.
 *
 * `args = [paintOp, [packedSegments], minMax]`: the segments are themselves
 * in a one-element array. `args[1][0]`, never `args[1]`; the tests pin this shape.
 *
 * ⚠️ **A PATH WITHOUT SEGMENTS IS A NORMAL STATE, NOT AN UNKNOWN SHAPE**: `args[1]` is then `[null]`, and the path
 * returns `subpaths: []`.
 *
 * The NON-wrapped form is accepted too: telling it apart costs one line.
 *
 * Throws on a truly unknown shape rather than returning an empty path: an
 * empty path would be indistinguishable from a path without segments, and the detector
 * would conclude "no border" instead of "I do not know".
 */
export function readPathOperand(args: unknown, OPS?: Record<string, number>): PdfPathOperand {
  if (!Array.isArray(args) || args.length < 2) {
    throw new ReaderError("EXTRACT_FAILED", "constructPath: unrecognized argument shape");
  }
  const [paintOp, wrapper, minMax] = args as [unknown, unknown, unknown];
  if (typeof paintOp !== "number") {
    throw new ReaderError("EXTRACT_FAILED", "constructPath: unrecognized argument shape");
  }
  const packed: unknown = Array.isArray(wrapper) && typeof wrapper[0] !== "number" ? wrapper[0] : wrapper;
  // `args[0]` lives in the SAME code space as `OPS` — its numeric value is `OPS.stroke`, `OPS.fill`, etc. Naming it
  // here is what lets a consumer classify a paint without knowing the codes.
  const paint = OPS === undefined ? undefined : Object.keys(OPS).find((name) => OPS[name] === paintOp);
  const subpaths = packed === null || packed === undefined ? [] : decodePathSubpaths(packed as ArrayLike<number>);
  // ⚠️ `minMax` may be a **Float32Array**, on which `Array.isArray` returns `false`: it is read by index. A disc is a
  // path of CURVES that `decodePathSubpaths` refuses, so `minMax` is then the only trace of its extent — and the
  // colour dots are detected from it.
  const box = readNumbersAt(minMax, 4);
  return {
    paintOperator: paintOp,
    ...(paint !== undefined ? { paint } : {}),
    subpaths,
    ...(box === undefined ? {} : { minMax: box }),
  };
}

/** `transform` and `setTextMatrix` ALREADY arrive as a `Matrix2D` (`pdf-ops-ours.ts`, `pdf-ops.ts#decodeOperators`). The glyph walk
 *  (`./glyph-positions.ts`) only knows ordinary matrices; if it receives anything else, it throws rather than build on an invented
 *  geometry. */
export const readDecodedMatrix = (args: unknown, op: string): Matrix2D => {
  const m = args as Partial<Matrix2D> | undefined;
  if (
    m === undefined ||
    typeof m.a !== "number" ||
    typeof m.b !== "number" ||
    typeof m.c !== "number" ||
    typeof m.d !== "number" ||
    typeof m.e !== "number" ||
    typeof m.f !== "number"
  ) {
    // An INTERNAL contract broken, never the file's fault: `UNKNOWN`, which a page's reason reads as `unexpected`.
    throw new ReaderError("UNKNOWN", `${op}: expected a decoded matrix (see pdf-ops.decodeOps), got something else`);
  }
  return { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f };
};

/** The operand at `index` when it is a number, else 0. */
export const readNumberAt = (args: unknown, index: number): number => {
  const operand: unknown = Array.isArray(args) ? args[index] : undefined;
  return typeof operand === "number" ? operand : 0;
};
