/** `drawnBulletReader` on hand-written marks and lines: a small round dot painted just before a line's first word, at
 *  its height, opens the line; anything else does not. The measures are those of the Canva welcome booklet p5 (owner's
 *  `26-Livret-Accueil-Canva.pdf`, 06/12/2026): five dots 3.75 × 3.75 pt at x = 57.8, the text at x = 69.8, 11 pt body,
 *  each dot's centre 3.4 pt above its line's baseline. Its page-level effect is tested on the booklet in the app. */
import { describe, expect, it } from "vitest";

import { drawnBulletReader } from "./pdf-drawn-bullets";
import type { Line } from "../extractor/pdf-model";
import type { VisibleMark } from "../extractor/pdf-visible-marks";

const SIZE = 11;
const line = (y: number, left = 69.8): Line => ({
  y,
  fontSize: SIZE,
  text: "Inclusion : respecter et célébrer la diversité",
  runs: [{ text: "Inclusion : respecter et célébrer la diversité", isBold: false }],
  left,
  right: 320.8,
  firstWordWidth: 52,
  maxInnerGap: 0,
});
const dot = (
  xMin: number,
  yMin: number,
  width = 3.75,
  height = 3.75,
  kind: VisibleMark["kind"] = "fill",
): VisibleMark => ({
  kind,
  xMin,
  xMax: xMin + width,
  yMin,
  yMax: yMin + height,
});

describe("a drawn bullet opens its line", () => {
  it("the booklet's dot, 8 pt before the text, its centre 3.4 pt above the baseline", () => {
    expect(drawnBulletReader([dot(57.8, 334.9)])(line(333.4))).toBe(true);
  });

  it("the continuation line below has no dot: it does not open", () => {
    // « faciliter la vie de tous. » at 363.4, under « Efficience Intelligente », whose dot sits at 379.9.
    expect(drawnBulletReader([dot(57.8, 379.9)])(line(363.4))).toBe(false);
  });

  it("not a dot: a letter drawn as a path, taller than wide (a logo letter, 4.8 × 6.6 pt)", () => {
    expect(drawnBulletReader([dot(57.8, 333.4, 4.8, 6.6)])(line(333.4))).toBe(false);
  });

  it("not a dot: an image, a stroke, or a dot as large as the letters", () => {
    expect(drawnBulletReader([dot(57.8, 334.9, 3.75, 3.75, "image")])(line(333.4))).toBe(false);
    expect(drawnBulletReader([dot(57.8, 334.9, 3.75, 3.75, "stroke")])(line(333.4))).toBe(false);
    expect(drawnBulletReader([dot(57.8, 333.4, 9, 9)])(line(333.4))).toBe(false);
  });

  it("too far from the text (over one body size) or on its right: not its bullet", () => {
    expect(drawnBulletReader([dot(40, 334.9)])(line(333.4))).toBe(false);
    expect(drawnBulletReader([dot(330, 334.9)])(line(333.4))).toBe(false);
  });

  it("no mark at all: nothing opens", () => {
    expect(drawnBulletReader([])(line(333.4))).toBe(false);
  });
});

describe("a speck is not a bullet (`11-pmogo` p22, 06/12/2026)", () => {
  it("a 0.96 pt dot before 7 pt table text, 0.14 of its size, opens nothing", () => {
    const small: Line = { ...line(210.1, 119.2), fontSize: 7 };
    // Failure value (a minimum of 1/8): true, and « la / planification efficace de leur » split in a table cell.
    expect(drawnBulletReader([dot(113.3, 212.8, 0.96, 0.96)])(small)).toBe(false);
  });
});

describe("a hostile page is bounded (code review, 06/12/2026)", () => {
  it("past 1 000 round fills, a page has no drawn bullet: the reader abstains", () => {
    // Failure value: true, after comparing every line with every dot (lines × 20 000 marks on a crafted page).
    const many = Array.from({ length: 1_001 }, (_, i) => dot(57.8, 334.9 - i * 0.001));
    expect(drawnBulletReader(many)(line(333.4))).toBe(false);
  });

  it("among dots at every height, the one facing the line is found, and only it", () => {
    const column = Array.from({ length: 900 }, (_, i) => dot(57.8, 100 + i * 15 + 1.5));
    const reader = drawnBulletReader(column);
    expect(reader(line(100 + 450 * 15))).toBe(true);
    expect(reader(line(100 + 450 * 15 + 8))).toBe(false);
  });
});
