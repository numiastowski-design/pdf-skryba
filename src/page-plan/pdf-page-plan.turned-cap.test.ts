/** A TURNED run is never a drop cap of the page plan (R5 of the review of 14/11, confirmed on 23/11, fixed 12/12/2026):
 *  `lines/pdf-lines.ts#liftDropCaps` leaves turned runs out, `seatDropCaps` took them, so a large turned run of one or
 *  two letters (the first letter of a vertical banner) could be seated at the head of a body line. */
import { describe, expect, it } from "vitest";

import { seatDropCaps } from "./pdf-page-plan";
import type { PdfTextRun } from "../extractor/pdf-source";

const run = (text: string, x: number, y: number, fontSize: number, isRotated = false): PdfTextRun => ({
  text,
  x,
  y,
  width: isRotated ? 30 : 10 * text.length,
  height: fontSize,
  fontSize,
  matrix: isRotated
    ? { a: 0, b: fontSize, c: -fontSize, d: 0, e: x, f: y }
    : { a: fontSize, b: 0, c: 0, d: fontSize, e: x, f: y },
  fontId: undefined,
  weight: "normal",
  isRotated,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});

const segmentWith = (cap: PdfTextRun): PdfTextRun[][][] => [
  [[cap], [run("Body text of the column", 60, 690, 10)], [run("and its next line here", 60, 678, 10)]],
];

describe("seatDropCaps — a turned run", () => {
  it("a large turned « L » over a body line is no drop cap: nothing is seated", () => {
    // Failure value: one drop cap « L », moved to the head of « Body text of the column ».
    expect(seatDropCaps(segmentWith(run("L", 50, 700, 36, true)), 0).dropCaps).toEqual([]);
  });

  it("counter-proof: the same run upright is a drop cap", () => {
    expect(seatDropCaps(segmentWith(run("L", 50, 700, 36)), 0).dropCaps.map((cap) => cap.letter)).toEqual(["L"]);
  });
});
