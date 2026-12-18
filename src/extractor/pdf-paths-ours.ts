/** The PATHS of a page (ISO 32000-1 §8.5.2 path construction, §8.5.3 path painting), read from OUR content stream, in
 *  the packed shape `pdf-ops.ts` decodes: one operator per painting, with its painting name and its subpaths.
 *  Decides: which segments a painting carries, and the subpaths `decodePathSubpaths` makes of them. A rectangle (`re`)
 *  with a zero side is a diagonal; a curve stops its subpath there, as `decodePathSubpaths` stops at a curve (its chords
 *  are kept apart, `outlines`, for the figures: 14/12/2026); `s`, `b`
 *  and `b*` close before they paint (§8.5.3.1, Table 60); coordinates are Float32 values. These rules and the packed
 *  form reproduce the reference reader this one replaced, kept for identical output.
 *  A clipping operator (`W`, `W*`) only FLAGS the painting that follows (`clip: true`, §8.5.4): the clipped area itself is
 *  computed by whoever reads it (`tables/detect/page-walk.ts#walkPage`, for the visible boxes of a page).
 *  NOT here: the colour and the transformation of the path (`tables/detect/page-walk.ts`, `glyph-positions.ts`). */

import type { PdfValue } from "./pdf-objects/objects";
import { decodePathSubpaths, flattenFillOutlines, type PdfPathOperand } from "./pdf-ops";
import { FILLS, MAX_SHAPE_POINTS } from "./pdf-visible-marks";

/** The packed segment codes: move to (`m`), line to (`l`), cubic Bézier curve (`c`, `v`, `y`), close subpath (`h`). */
const MOVE = 0;
const LINE = 1;
const CURVE = 2;
const CLOSE = 4;

/** The name of each path-painting operator (§8.5.3.1, Table 60) in the packed form: `n` paints nothing (`endPath`). */
const PAINT_NAME: Readonly<Record<string, string>> = {
  f: "fill",
  F: "fill",
  "f*": "eoFill",
  S: "stroke",
  s: "closeStroke",
  B: "fillStroke",
  "B*": "eoFillStroke",
  b: "closeFillStroke",
  "b*": "closeEOFillStroke",
  n: "endPath",
};

/** The path-painting operators that close their subpath first: `s`, `b`, `b*`. */
const CLOSING_PAINT_OPERATORS = new Set(["s", "b", "b*"]);

/** Chords frozen to the point, so that every call of a form may share them (`copyPainted`). */
const frozen = (outlines: { x: number; y: number }[][] | undefined): PdfPathOperand["outlines"] =>
  outlines === undefined
    ? undefined
    : Object.freeze(outlines.map((outline) => Object.freeze(outline.map((point) => Object.freeze(point)))));

/** The operands each curve operator needs (§8.5.2.2). */
const CURVE_OPERANDS: Readonly<Record<string, number>> = { c: 6, v: 4, y: 4 };

/** The path-construction and painting operators: the only ones a path builder takes. */
export const PATH_OPERATORS = new Set(["m", "l", "c", "v", "y", "h", "re", ...Object.keys(PAINT_NAME), "W", "W*"]);

const numberOf = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;

/** The number of coordinates that follow each packed code: six for a curve, none for a close, two otherwise. */
const OPERANDS_BY_CODE: Readonly<Record<number, number>> = { [CURVE]: 6, [CLOSE]: 0 };

/** Every point of a packed path (a curve's control points included), one `[x, y]` at a time. */
function* iteratePackedPoints(packed: readonly number[]): Generator<[number, number]> {
  let i = 0;
  while (i < packed.length) {
    const count = OPERANDS_BY_CODE[packed[i]!] ?? 2;
    for (let offset = 0; offset < count; offset += 2) yield [packed[i + 1 + offset]!, packed[i + 2 + offset]!];
    i += 1 + count;
  }
}

/** THE BOX OF A PACKED PATH, CURVES INCLUDED: `decodePathSubpaths` stops at the first curve, so a disc or a rounded box
 *  would have no extent — and a white digit on a green disc (`pdf.test.ts`) would pass for text on the bare page. The
 *  control points of a Bézier curve bound it (§8.5.2.2), so the box is exact enough to say what a glyph sits on.
 *  `[xMin, yMin, xMax, yMax]`, `undefined` for a path without a point. */
const computeMinMax = (packed: readonly number[]): [number, number, number, number] | undefined => {
  // By LOOP, never `Math.min(...xs)`: a path of 120 000 points or more threw a RangeError and failed the document.
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const [x, y] of iteratePackedPoints(packed)) {
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    yMin = Math.min(yMin, y);
    yMax = Math.max(yMax, y);
  }
  if (xMin === Infinity) return undefined;
  return [xMin, yMin, xMax, yMax];
};

/** One page's path under construction. `feed` takes each operator of the path family, in order, and returns the painted
 *  path when the operator paints (`f`, `S`, `n`…), `undefined` otherwise. Clipping (`W`, `W*`) paints nothing: it marks
 *  the next painting as a clip too (§8.5.4: the clip takes effect after the painting operator). */
export class PathBuilder {
  #packed: number[] = [];
  #current = { x: 0, y: 0 };
  #start: { x: number; y: number } | undefined;
  #isClip = false;
  #hasCurve = false;

  feed(operator: string, operands: readonly PdfValue[]): PdfPathOperand | undefined {
    const numbers = operands.map(numberOf);
    // An operator whose operands are not all numbers is read as having none: a painting still paints what it has.
    const coordinates = numbers.every((value): value is number => value !== undefined)
      ? numbers.map((value) => Math.fround(value))
      : [];
    if (coordinates.length !== numbers.length) return this.#paint(operator);
    // A curve short of its operands is dropped: packed, it would read the next segment's numbers as its own.
    if (Object.hasOwn(CURVE_OPERANDS, operator) && coordinates.length < CURVE_OPERANDS[operator]!) return undefined;
    switch (operator) {
      case "m":
        this.#packed.push(MOVE, coordinates[0]!, coordinates[1]!);
        this.#current = { x: coordinates[0]!, y: coordinates[1]! };
        this.#start = { ...this.#current };
        return undefined;
      case "l":
        this.#packed.push(LINE, coordinates[0]!, coordinates[1]!);
        this.#current = { x: coordinates[0]!, y: coordinates[1]! };
        return undefined;
      case "c":
        this.#hasCurve = true;
        this.#packed.push(CURVE, ...coordinates.slice(0, 6));
        this.#current = { x: coordinates[4]!, y: coordinates[5]! };
        return undefined;
      case "v":
        // §8.5.2.2: `v` takes the current point as its first control point.
        this.#hasCurve = true;
        this.#packed.push(
          CURVE,
          this.#current.x,
          this.#current.y,
          coordinates[0]!,
          coordinates[1]!,
          coordinates[2]!,
          coordinates[3]!,
        );
        this.#current = { x: coordinates[2]!, y: coordinates[3]! };
        return undefined;
      case "y":
        // §8.5.2.2: `y` takes its end point as its second control point.
        this.#hasCurve = true;
        this.#packed.push(
          CURVE,
          coordinates[0]!,
          coordinates[1]!,
          coordinates[2]!,
          coordinates[3]!,
          coordinates[2]!,
          coordinates[3]!,
        );
        this.#current = { x: coordinates[2]!, y: coordinates[3]! };
        return undefined;
      case "h":
        this.#packed.push(CLOSE);
        if (this.#start !== undefined) this.#current = { ...this.#start };
        return undefined;
      case "re":
        this.#rectangle(numbers as number[]);
        return undefined;
      case "W":
      case "W*":
        this.#isClip = true;
        return undefined;
      default:
        return this.#paint(operator);
    }
  }

  /** `x y width height re` (§8.5.2.1). The sides are added in double precision, from the operands as read, and only then
   *  is each corner stored as a Float32 value: the sum is taken before the rounding, not after it (the reference
   *  reader's arithmetic, kept for identical output). */
  #rectangle(operands: readonly number[]): void {
    const [operandX, operandY, width, height] = [operands[0], operands[1], operands[2], operands[3]];
    if (operandX === undefined || operandY === undefined || width === undefined || height === undefined) return;
    const x = Math.fround(operandX);
    const y = Math.fround(operandY);
    const right = Math.fround(operandX + width);
    const top = Math.fround(operandY + height);
    // A zero side draws the diagonal only; otherwise the four sides, closed.
    if (width === 0 || height === 0) this.#packed.push(MOVE, x, y, LINE, right, top, CLOSE);
    else this.#packed.push(MOVE, x, y, LINE, right, y, LINE, right, top, LINE, x, top, CLOSE);
    this.#current = { x, y };
    this.#start = { x, y };
  }

  #paint(op: string): PdfPathOperand | undefined {
    // `Object.hasOwn` here too, not only the caller's `PATH_OPERATORS` check: the operator comes from the FILE.
    if (!Object.hasOwn(PAINT_NAME, op)) return undefined;
    const paint = PAINT_NAME[op];
    if (paint === undefined) return undefined;
    // `s`, `b` and `b*` close the subpath first (§8.5.3.1, Table 60), so the close is packed too.
    if (CLOSING_PAINT_OPERATORS.has(op)) this.#packed.push(CLOSE);
    const minMax = computeMinMax(this.#packed);
    // Only a fill's chords are read (`pdf-visible-marks.ts#fillDrawing`): a stroke, a clip or `n` carries none. A fill
    // past the shapes' cap is cut by its flatness, under its own cap (`pdf-ops.ts#flattenFillOutlines`).
    const outlines = FILLS.test(paint) ? frozen(flattenFillOutlines(this.#packed, MAX_SHAPE_POINTS)) : undefined;
    const painted: PdfPathOperand = {
      paintOperator: 0,
      paint,
      subpaths: decodePathSubpaths(this.#packed),
      ...(outlines === undefined ? {} : { outlines }),
      ...(minMax === undefined ? {} : { minMax }),
      ...(this.#isClip ? { clip: true as const } : {}),
      ...(this.#hasCurve ? { hasCurve: true as const } : {}),
    };
    this.#packed = [];
    this.#start = undefined;
    this.#isClip = false;
    this.#hasCurve = false;
    return painted;
  }
}

/** A painted path as one more operator of a page: its own copy, since no two operators share a mutable object; its
 *  chords, frozen when the path was built, are shared, so a form drawn many times does not multiply them (counter-reviews
 *  of 14/12/2026: 8 100 calls copied 2.6 million points; a page budget then starved the fills drawn after it). */
export function copyPainted(path: PdfPathOperand): PdfPathOperand {
  const { outlines, ...rest } = path;
  return outlines === undefined ? structuredClone(path) : { ...structuredClone(rest), outlines };
}
