import { describe, expect, it } from "vitest";

import { joinCircularText } from "./circular-text";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A run as the reader builds it; only text, place, size and matrix matter here. */
const run = (text: string, x: number, y: number, width: number, tilt: number, size = 8): PdfTextRun => ({
  text,
  x,
  y,
  width,
  height: size,
  fontSize: size,
  matrix: {
    a: size * Math.cos(tilt),
    b: size * Math.sin(tilt),
    c: -size * Math.sin(tilt),
    d: size * Math.cos(tilt),
    e: x,
    f: y,
  },
  fontId: "F1",
  weight: "normal",
  isRotated: tilt !== 0,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});

/** Letters set clockwise on a circle (centre 100,100, radius 30), from the upper left, one per run, each tilted along
 *  the tangent, like the festival badge (01/12/2026). A space advances the arc by `space` points. */
const onCircle = (text: string, space = 1.8, letter = 3.6, drawsSpaces = false): PdfTextRun[] => {
  const runs: PdfTextRun[] = [];
  let arc = 0;
  const start = (150 * Math.PI) / 180;
  for (const char of text) {
    if (char === " ") {
      // Some PDFs draw the space too, as a tilted glyph of its own (the festival badge does).
      if (drawsSpaces) {
        const angle = start - (arc + space / 2) / 30;
        const tilt = angle - Math.PI / 2;
        runs.push(run(" ", 100 + 30 * Math.cos(angle), 100 + 30 * Math.sin(angle), space, tilt));
      }
      arc += space;
      continue;
    }
    // The letter's middle sits at arc + letter / 2; its origin half a letter back along the tangent.
    const angle = start - (arc + letter / 2) / 30;
    const tilt = angle - Math.PI / 2;
    const midX = 100 + 30 * Math.cos(angle);
    const midY = 100 + 30 * Math.sin(angle);
    runs.push(run(char, midX - (letter / 2) * Math.cos(tilt), midY - (letter / 2) * Math.sin(tilt), letter, tilt));
    arc += letter;
  }
  return runs;
};

describe("joinCircularText: letters set on a circle become one horizontal line (01/12/2026)", () => {
  it("🔴 rebuilds the sentence, its spaces read in the gaps along the arc", () => {
    const joined = joinCircularText(onCircle("En respect des mesures"));
    expect(joined.map((r) => r.text)).toEqual(["En respect des mesures"]);
    expect(joined[0]!.isRotated).toBe(false);
  });

  it("🔴 keeps the chain whole across the SPACES the PDF draws as tilted glyphs, and reads them as word breaks", () => {
    const joined = joinCircularText(onCircle("En respect des mesures sanitaires", 1.8, 3.6, true));
    expect(joined.map((r) => r.text)).toEqual(["En respect des mesures sanitaires"]);
  });

  it("puts the line at the top of the circle, centred, and keeps the other runs where they were", () => {
    const centre = run("ENTRÉE", 90, 95, 20, 0, 15);
    const joined = joinCircularText([centre, ...onCircle("En respect des mesures")]);
    expect(joined[0]).toBe(centre);
    const line = joined[1]!;
    expect(line.y).toBeGreaterThan(125);
    expect(Math.abs(line.x + line.width / 2 - 100)).toBeLessThan(1);
  });

  it("🔴 abstains on rotated letters that are NOT on a circle: a vertical label keeps its letters", () => {
    const vertical = [..."VERTICALE"].map((char, i) => run(char, 50, 100 + i * 5, 4, Math.PI / 2));
    expect(joinCircularText(vertical)).toEqual(vertical);
  });

  it("🔴 abstains when the tilts do not follow the tangent, whatever the places", () => {
    // Every tilt turned 30° off the tangent: the chain stays steady, only the tangent check can refuse it.
    const off = 30 * (Math.PI / 180);
    const wrong = onCircle("En respect des mesures").map((r) => {
      const tilt = Math.atan2(r.matrix.b, r.matrix.a) + off;
      return { ...r, matrix: { ...r.matrix, a: 8 * Math.cos(tilt), b: 8 * Math.sin(tilt) } };
    });
    expect(joinCircularText(wrong)).toEqual(wrong);
  });

  it("abstains on a short chain: a few letters on an arc say nothing", () => {
    const short = onCircle("Enre");
    expect(joinCircularText(short)).toEqual(short);
  });
});
