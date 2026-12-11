/**
 * The page plan's drop-cap seating is BOUNDED like `pdf-lines.ts#liftDropCaps`: past `MAX_DROP_CAP_CANDIDATES`
 * candidates in one slice it seats nothing on that slice, because each candidate searches every line of its column.
 * Below the bound the seating is the old one, kept here ONLY as the oracle.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  inkOfLine,
  isDropCap,
  isOverhungBy,
  MAX_DROP_CAP_CANDIDATES,
  MIN_DROP_CAP_RATIO,
  type LineInk,
} from "../extractor/pdf-lines";
import { pagePlanOf, seatDropCaps, type DropCapPlace } from "./pdf-page-plan";
import type { PdfTextRun } from "../extractor/pdf-source";

/** The seating as it stood before the bound. */
const oracle = (
  segments: readonly (readonly PdfTextRun[][])[],
  slice: number,
): { segments: PdfTextRun[][][]; dropCaps: DropCapPlace[] } => {
  const smallestInkOf = (inks: readonly (LineInk | undefined)[]): number => {
    let smallest = Number.POSITIVE_INFINITY;
    for (const ink of inks) if (ink !== undefined && ink.size < smallest) smallest = ink.size;
    return smallest;
  };
  const capTarget = (
    cap: PdfTextRun,
    line: readonly PdfTextRun[],
    lineIndex: number,
    inks: readonly (LineInk | undefined)[],
  ): number | undefined => {
    const isSeated = line.some(
      (run) => run !== cap && run.text.trim() !== "" && run.fontSize * MIN_DROP_CAP_RATIO <= cap.fontSize,
    );
    if (isSeated) return lineIndex;
    const found = inks.findIndex((ink) => isOverhungBy(cap, ink));
    return found < 0 ? undefined : found;
  };
  const dropCaps: DropCapPlace[] = [];
  const out: PdfTextRun[][][] = [];
  segments.forEach((original, segment) => {
    const lines = original.map((line) => [...line]);
    const inks = lines.map(inkOfLine);
    const smallestInk = smallestInkOf(inks);
    const caps: { cap: PdfTextRun; from: number; to: number | undefined }[] = [];
    for (const [lineIndex, line] of lines.entries())
      for (const cap of line)
        if (isDropCap(cap, line) && smallestInk * MIN_DROP_CAP_RATIO <= cap.fontSize)
          caps.push({ cap, from: lineIndex, to: capTarget(cap, line, lineIndex, inks) });
    for (const { cap, from, to } of caps) {
      if (to === undefined || to === from) continue;
      lines[from] = lines[from]!.filter((run) => run !== cap);
      lines[to]!.unshift(cap);
    }
    const kept = lines.filter((line) => line.length > 0);
    for (const { cap, to } of caps)
      dropCaps.push({
        letter: cap.text.trim(),
        x: cap.x,
        y: cap.y,
        fontSize: cap.fontSize,
        slice,
        segment,
        opensLine: to === undefined ? undefined : kept.indexOf(lines[to]!),
      });
    out.push(kept);
  });
  return { segments: out, dropCaps };
};

const run = (text: string, x: number, y: number, fontSize: number): PdfTextRun => ({
  text,
  x,
  y,
  width: 10,
  height: fontSize,
  fontSize,
  matrix: { a: fontSize, b: 0, c: 0, d: fontSize, e: x, f: y },
  fontId: undefined,
  weight: "normal",
  isRotated: false,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});

const arbitraryRun = fc
  .record({
    text: fc.constantFrom("C", "C’", "Le", "word", " ", "AB", "x1"),
    x: fc.constantFrom(0, 5, 10, 20),
    y: fc.integer({ min: 0, max: 60 }),
    fontSize: fc.constantFrom(4, 9, 18, 36),
  })
  .map(({ text, x, y, fontSize }) => run(text, x, y, fontSize));
const arbitrarySegments = fc.array(fc.array(fc.array(arbitraryRun, { maxLength: 4 }), { maxLength: 10 }), {
  maxLength: 3,
});

describe("seatDropCaps below the bound: the old seating", () => {
  it("equals the oracle on random slices, segments, lines and places included", () => {
    fc.assert(
      fc.property(arbitrarySegments, fc.nat(5), (segments, slice) => {
        expect(seatDropCaps(segments, slice)).toEqual(oracle(segments, slice));
      }),
      { numRuns: 3_000 },
    );
  });

  it("the generator reaches seated caps that move (else the identity above would say nothing)", () => {
    const samples = fc.sample(arbitrarySegments, { numRuns: 500, seed: 13 });
    const moved = samples.filter((segments) =>
      oracle(segments, 0).dropCaps.some((place) => place.opensLine !== undefined),
    );
    expect(moved.length).toBeGreaterThan(10);
  });
});

describe("seatDropCaps at the bound and past it", () => {
  // A real seat: « C’ », alone on its line (beside body text it would count as seated already), opens the first line
  // it overhangs. Then filler candidates in a second segment: 20-point letters beside a 9-point line, each a candidate
  // that overhangs nothing.
  const column = (): PdfTextRun[][] => [
    [run("est devenu un ri-", 245, 475, 9)],
    [run("tuel. Une semaine", 245, 466, 9)],
    [run("C’", 207, 456, 36.4)],
    [run("du mois de mars", 245, 455, 9)],
  ];
  const fillers = (count: number): PdfTextRun[][] => [
    [run("small body", 0, 900, 9)],
    ...Array.from({ length: count }, (_, i) => [run("Z", 0, 400 - i * 0.1, 20)]),
  ];

  it("at the bound (the cap and bound - 1 fillers) the cap is seated", () => {
    const seated = seatDropCaps([column(), fillers(MAX_DROP_CAP_CANDIDATES - 1)], 0);
    expect(seated.segments[0]![0]!.map((it) => it.text)).toEqual(["C’", "est devenu un ri-"]);
    expect(seated.dropCaps).toHaveLength(MAX_DROP_CAP_CANDIDATES);
  });

  it("🔴 one candidate past the bound, the slice seats nothing: segments unchanged, no drop cap", () => {
    const segments = [column(), fillers(MAX_DROP_CAP_CANDIDATES)];
    expect(seatDropCaps(segments, 0)).toEqual({ segments, dropCaps: [] });
  });

  it("🔴 one column of 20 000 one-letter 20-point lines beside one 9-point line is planned in well under a second", () => {
    const runs = [
      run("small body", 0, 600_000, 9),
      ...Array.from({ length: 20_000 }, (_, i) => run("a", 0, (20_000 - i) * 25, 20)),
    ];
    const started = performance.now();
    const plan = pagePlanOf(runs, undefined);
    const elapsed = performance.now() - started;
    expect(plan.slices).toHaveLength(1);
    expect(plan.dropCaps).toEqual([]);
    expect(elapsed).toBeLessThan(1_000);
  });
});
