/**
 * The drop-cap lift is BOUNDED: past `MAX_DROP_CAP_CANDIDATES_PER_PAGE` candidates it abstains for the call (no lift),
 * because each candidate searches every line above it and a hostile page of one-letter runs made that squared in the
 * lines. Below the bound the lift is the old one, kept here ONLY as the oracle.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "./pdf-model";
import {
  groupItemsIntoLines,
  inkOfLine,
  isDropCap,
  isOverhungBy,
  liftDropCaps,
  MAX_DROP_CAP_CANDIDATES_PER_PAGE,
} from "./pdf-lines";

/** The lift as it stood before the bound. */
const oracle = <T extends PositionedItem>(lines: T[][]): T[][] => {
  const out = lines.map((line) => [...line]);
  const inks = out.map(inkOfLine);
  for (const [lineIndex, line] of out.entries()) {
    for (const cap of [...line]) {
      if (!isDropCap(cap, out[lineIndex]!)) continue;
      const target = inks.slice(0, lineIndex).findIndex((ink) => isOverhungBy(cap, ink));
      if (target < 0) continue;
      out[lineIndex] = out[lineIndex]!.filter((item) => item !== cap);
      out[target]!.unshift(cap);
      inks[lineIndex] = inkOfLine(out[lineIndex]);
      inks[target] = inkOfLine(out[target]!);
    }
  }
  return out.filter((line) => line.length > 0);
};

const item = (text: string, x: number, y: number, fontSize: number): PositionedItem => ({
  text,
  x,
  y,
  width: 10,
  fontSize,
});

// Small grids of positions and sizes, so that caps overhang lines often: a cap of size 36 over 9-point lines a few
// points above it and to its right.
const arbitraryItem = fc
  .record({
    text: fc.constantFrom("C", "C’", "Le", "word", " ", "", "AB", "x1"),
    x: fc.constantFrom(0, 5, 10, 20),
    y: fc.integer({ min: 0, max: 60 }),
    fontSize: fc.constantFrom(4, 9, 18, 36),
  })
  .map(({ text, x, y, fontSize }) => item(text, x, y, fontSize));
const arbitraryLines = fc.array(fc.array(arbitraryItem, { maxLength: 4 }), { maxLength: 12 });

describe("liftDropCaps below the bound: the old lift", () => {
  it("equals the oracle on random lines, order of lines and of items included", () => {
    fc.assert(
      fc.property(arbitraryLines, (lines) => {
        expect(liftDropCaps(lines)).toEqual(oracle(lines));
      }),
      { numRuns: 3_000 },
    );
  });

  it("the generator reaches lifts (else the identity above would say nothing)", () => {
    const samples = fc.sample(arbitraryLines, { numRuns: 500, seed: 11 });
    const lifted = samples.filter((lines) => {
      const before = lines.filter((line) => line.length > 0).map((line) => line.length);
      return JSON.stringify(oracle(lines).map((line) => line.length)) !== JSON.stringify(before);
    });
    expect(lifted.length).toBeGreaterThan(10);
  });
});

describe("liftDropCaps at the bound and past it", () => {
  // A real lift: « C’ » rises to the head of the first line it overhangs. Then filler candidates that lift nothing: a
  // 9-point « Z » on lines of 9 points finds no body half its size.
  const paragraph = (): PositionedItem[][] => [
    [item("est devenu un ri-", 245, 475, 9)],
    [item("tuel. Une semaine", 245, 466, 9)],
    [item("C’", 207, 456, 36.4), item("du mois de mars", 245, 456, 9)],
  ];
  const fillers = (count: number): PositionedItem[][] =>
    Array.from({ length: count }, (_, i) => [item("Z", 0, 400 - i * 0.1, 9)]);

  it("at the bound (the cap and bound - 1 fillers) the cap is lifted", () => {
    const lines = [...paragraph(), ...fillers(MAX_DROP_CAP_CANDIDATES_PER_PAGE - 1)];
    expect(liftDropCaps(lines)[0]!.map((it) => it.text)).toEqual(["C’", "est devenu un ri-"]);
  });

  it("🔴 one candidate past the bound, the call abstains: no lift, lines unchanged", () => {
    const lines = [...paragraph(), ...fillers(MAX_DROP_CAP_CANDIDATES_PER_PAGE)];
    expect(liftDropCaps(lines)).toEqual(lines);
  });

  it("🔴 a page of 20 000 one-letter lines is grouped in well under a second", () => {
    const items = Array.from({ length: 20_000 }, (_, i) => item("a", 0, 20_000 - i, 10));
    const started = performance.now();
    const lines = groupItemsIntoLines(items);
    const elapsed = performance.now() - started;
    expect(lines).toHaveLength(20_000);
    expect(elapsed).toBeLessThan(1_000);
  });
});
