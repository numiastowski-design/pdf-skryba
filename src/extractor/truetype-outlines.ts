/** The outlines an embedded TrueType program draws (OpenType spec, `head`, `loca`, `glyf`, `hhea`, `hmtx`): each simple
 *  glyph's contours, its quadratic curves cut into chords, and its advance, in font units.
 *  Read for one purpose: telling which letter a shape drawn on the page is (`./outlined-word.ts`).
 *  Decides: nothing. What it cannot read it does not give: a composite glyph (an accented letter, most often), a CFF or a
 *  Type 1 program, a truncated table (written limits, 18/12/2026). */

interface OutlinePoint {
  readonly x: number;
  readonly y: number;
}

export interface GlyphOutline {
  readonly contours: readonly (readonly OutlinePoint[])[];
  readonly advance: number;
}

/** The chords a quadratic curve is cut into: the farthest a chord strays from a letter's arc is under a thousandth of
 *  the em. */
const CURVE_CHORDS = 6;
/** Bound: a letter's outline holds a few dozen points; a glyph of more is not read. */
const MAX_GLYPH_POINTS = 400;

interface Tables {
  readonly glyf: number;
  readonly loca: number;
  readonly hmtx: number;
  readonly metrics: number;
  readonly isLong: boolean;
  readonly unitsPerEm: number;
}

/** Reads past the program's end give 0: a truncated table yields no outline, never a throw. */
class Reader {
  readonly #view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u8(at: number): number {
    return this.bytes[at] ?? 0;
  }
  u16(at: number): number {
    return at >= 0 && at + 2 <= this.bytes.length ? this.#view.getUint16(at) : 0;
  }
  i16(at: number): number {
    return at >= 0 && at + 2 <= this.bytes.length ? this.#view.getInt16(at) : 0;
  }
  u32(at: number): number {
    return at >= 0 && at + 4 <= this.bytes.length ? this.#view.getUint32(at) : 0;
  }
}

/** The tables an outline needs, from the sfnt directory (`numTables` at 4, 16-byte records from 12). */
function readTables(reader: Reader): Tables | undefined {
  const at = new Map<string, number>();
  for (let i = 0; i < reader.u16(4); i += 1) {
    const record = 12 + 16 * i;
    if (record + 16 > reader.bytes.length) break;
    at.set(String.fromCharCode(...reader.bytes.subarray(record, record + 4)), reader.u32(record + 8));
  }
  const [head, loca, glyf, hhea, hmtx] = ["head", "loca", "glyf", "hhea", "hmtx"].map((tag) => at.get(tag));
  if (
    head === undefined ||
    loca === undefined ||
    glyf === undefined ||
    hhea === undefined ||
    hmtx === undefined ||
    reader.u16(head + 18) === 0
  )
    return undefined;
  return {
    glyf,
    loca,
    hmtx,
    metrics: reader.u16(hhea + 34),
    isLong: reader.u16(head + 50) === 1,
    unitsPerEm: reader.u16(head + 18),
  };
}

type CurvePoint = OutlinePoint & { readonly on: boolean };

const middle = (a: OutlinePoint, b: OutlinePoint): CurvePoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });

/** A contour's points with its curves cut into chords: two control points in a row imply a point between them. */
function flattenContour(points: readonly CurvePoint[]): OutlinePoint[] {
  const full = points.flatMap((point, index) => {
    const next = points[(index + 1) % points.length]!;
    return point.on || next.on ? [point] : [point, middle(point, next)];
  });
  const start = full.findIndex((point) => point.on);
  if (start < 0) return [];
  const turned = [...full.slice(start), ...full.slice(0, start), full[start]!];
  const flat: OutlinePoint[] = [turned[0]!];
  for (let index = 1; index < turned.length; index += 1) {
    const point = turned[index]!;
    if (point.on) {
      flat.push(point);
      continue;
    }
    const [from, to] = [turned[index - 1]!, turned[index + 1]!];
    for (let chord = 1; chord < CURVE_CHORDS; chord += 1) {
      const t = chord / CURVE_CHORDS;
      const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      flat.push({ x: a * from.x + b * point.x + c * to.x, y: a * from.y + b * point.y + c * to.y });
    }
  }
  return flat;
}

/** The flags of a simple glyph's points, their runs of repeats unrolled, and where the coordinates start. */
function readFlags(reader: Reader, from: number, count: number): { flags: number[]; next: number } {
  const flags: number[] = [];
  let at = from;
  while (flags.length < count) {
    const flag = reader.u8(at++);
    const repeats = (flag & 8) !== 0 ? reader.u8(at++) : 0;
    for (let i = 0; i <= repeats && flags.length < count; i += 1) flags.push(flag);
  }
  return { flags, next: at };
}

/** One axis of the points: `short` is the flag bit of a one-byte step, `same` the one of its sign or of no step. */
function readAxis(reader: Reader, from: number, flags: readonly number[], short: number, same: number) {
  const values: number[] = [];
  let at = from;
  let value = 0;
  for (const flag of flags) {
    if ((flag & short) !== 0) value += (flag & same) !== 0 ? reader.u8(at++) : -reader.u8(at++);
    else if ((flag & same) === 0) {
      value += reader.i16(at);
      at += 2;
    }
    values.push(value);
  }
  return { values, next: at };
}

function readContours(reader: Reader, at: number): OutlinePoint[][] | undefined {
  const contourCount = reader.i16(at);
  if (contourCount <= 0) return undefined;
  const ends = Array.from({ length: Math.min(contourCount, MAX_GLYPH_POINTS) }, (_, i) => reader.u16(at + 10 + 2 * i));
  const count = ends.at(-1)! + 1;
  if (count > MAX_GLYPH_POINTS || ends.some((end, i) => i > 0 && end <= ends[i - 1]!)) return undefined;
  const instructions = at + 10 + 2 * contourCount;
  const { flags, next } = readFlags(reader, instructions + 2 + reader.u16(instructions), count);
  const xs = readAxis(reader, next, flags, 2, 16);
  const ys = readAxis(reader, xs.next, flags, 4, 32);
  if (ys.next > reader.bytes.length) return undefined;
  const points = flags.map((flag, i) => ({ x: xs.values[i]!, y: ys.values[i]!, on: (flag & 1) !== 0 }));
  return ends.map((end, i) => flattenContour(points.slice(i === 0 ? 0 : ends[i - 1]! + 1, end + 1)));
}

export interface TrueTypeOutlines {
  readonly unitsPerEm: number;
  /** The outline of a glyph, or `undefined` when it draws nothing we read. */
  outlineOf(glyph: number): GlyphOutline | undefined;
}

/** The outlines of an sfnt program, or `undefined` when it has no `glyf` outlines. */
export function readTrueTypeOutlines(bytes: Uint8Array): TrueTypeOutlines | undefined {
  const reader = new Reader(bytes);
  const tables = readTables(reader);
  if (tables === undefined) return undefined;
  const { glyf, loca, hmtx, metrics, isLong, unitsPerEm } = tables;
  const offsetOf = (glyph: number): number =>
    isLong ? reader.u32(loca + 4 * glyph) : 2 * reader.u16(loca + 2 * glyph);
  return {
    unitsPerEm,
    outlineOf: (glyph) => {
      const from = offsetOf(glyph);
      if (offsetOf(glyph + 1) <= from) return undefined;
      const contours = readContours(reader, glyf + from);
      if (contours === undefined || contours.some((contour) => contour.length < 3)) return undefined;
      return { contours, advance: reader.u16(hmtx + 4 * Math.min(glyph, Math.max(0, metrics - 1))) };
    },
  };
}
