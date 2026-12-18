/** The outline reader of an embedded TrueType program, on a program built by hand: one glyph of a straight side and a
 *  curve. */
import { describe, expect, it } from "vitest";

import { readTrueTypeOutlines } from "./truetype-outlines";

const u16 = (...values: number[]): number[] => values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff]);
const u32 = (value: number): number[] => u16(value >>> 16, value & 0xffff);

/** Glyph 1: (0,0) → (100,0) → control (100,100) → (0,100), closed; glyph 0 and glyph 2 (a composite) give none. */
const program = (): Uint8Array => {
  const simple = [...u16(1, 0, 0, 100, 100), ...u16(3), ...u16(0), 1, 1, 0, 1];
  const steps = [...u16(0, 100, 0, -100), ...u16(0, 0, 100, 0)];
  const glyph = [...simple, ...steps];
  const composite = u16(0xffff, 0, 0, 10, 10, 0, 1, 0, 0);
  const tables: Record<string, number[]> = {
    glyf: [...glyph, ...composite],
    head: [...Array.from({ length: 18 }, () => 0), ...u16(1000), ...Array.from({ length: 30 }, () => 0), ...u16(1, 0)],
    hhea: [...Array.from({ length: 34 }, () => 0), ...u16(2)],
    hmtx: u16(500, 0, 620, 0),
    loca: [0, 0, glyph.length, glyph.length + composite.length].flatMap(u32),
  };
  const names = Object.keys(tables);
  let at = 12 + 16 * names.length;
  const directory: number[] = [];
  const body: number[] = [];
  for (const name of names) {
    directory.push(
      ...[...name].map((letter) => letter.charCodeAt(0)),
      ...u32(0),
      ...u32(at),
      ...u32(tables[name]!.length),
    );
    body.push(...tables[name]!);
    at += tables[name]!.length;
  }
  return new Uint8Array([...u32(0x00010000), ...u16(names.length, 0, 0, 0), ...directory, ...body]);
};

describe("readTrueTypeOutlines", () => {
  it("🔴 gives a simple glyph's contour, its curve cut into chords, and its advance", () => {
    const outlines = readTrueTypeOutlines(program())!;
    expect(outlines.unitsPerEm).toBe(1000);
    const glyph = outlines.outlineOf(1)!;
    expect(glyph.advance).toBe(620);
    expect(glyph.contours).toHaveLength(1);
    const points = glyph.contours[0]!;
    expect(points.slice(0, 2)).toEqual([
      expect.objectContaining({ x: 0, y: 0 }),
      expect.objectContaining({ x: 100, y: 0 }),
    ]);
    // The middle of the quadratic curve: a quarter of each end, half of the control point.
    expect(points).toContainEqual({ x: 75, y: 75 });
  });

  it("gives nothing for an empty glyph, a composite one, a glyph past the end", () => {
    const outlines = readTrueTypeOutlines(program())!;
    expect([0, 2, 3, 60_000].map((glyph) => outlines.outlineOf(glyph))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("a truncated or damaged program throws nothing", () => {
    const whole = program();
    expect(readTrueTypeOutlines(new Uint8Array(0))).toBeUndefined();
    for (let cut = 0; cut < whole.length; cut += 1) {
      expect(() => readTrueTypeOutlines(whole.subarray(0, cut))?.outlineOf(1)).not.toThrow();
      const damaged = whole.map((byte, index) => (index === cut ? byte ^ 0xff : byte));
      expect(() => readTrueTypeOutlines(damaged)?.outlineOf(1)).not.toThrow();
    }
  });
});
