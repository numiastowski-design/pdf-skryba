/** The plain band of a cover cut away (`./cover-crop.ts`, family `./families/plain-band-under-title.ts`), on pixels and
 *  placements built in memory. The real pages: `./families/families.fixtures.test.ts`. */
import { describe, expect, it } from "vitest";

import type { PdfImageData } from "../extractor/pdf-images";
import { coverCropOf, plainShareFrom, type CoverPlacement } from "./cover-crop";

/** A budget no test reaches: each call gets the same one, the pictures differ. */
const BUDGET = { left: 1e12 };
const WIDTH = 100;
const HEIGHT = 200;

/** A 100 x 200 RGB picture: `plain(x, y)` says which pixels are the band's white, the others are a busy drawing. */
const picture = (plain: (x: number, y: number) => boolean, faint?: (x: number, y: number) => boolean): PdfImageData => {
  const data = new Uint8Array(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y += 1)
    for (let x = 0; x < WIDTH; x += 1) {
      const value = plain(x, y) ? (faint?.(x, y) === true ? 235 : 255) : (x * 7 + y * 13) % 200;
      data.set([value, value, value], (y * WIDTH + x) * 3);
    }
  return { width: WIDTH, height: HEIGHT, format: "rgb-24", data };
};
/** Its top 30 % (60 rows) plain white. */
const topBand = (rows: number) => picture((_, y) => y < rows);

/** The picture over the whole 600 x 800 pt page, a title line inside its top band (page y 700 to 720, the band reaching
 *  down to 800 - 0.3 x 800 = 560). */
const placement = (overrides: Partial<CoverPlacement> = {}): CoverPlacement => ({
  box: { xMin: 0, xMax: 600, yMin: 0, yMax: 800 },
  pageArea: 600 * 800,
  texts: [{ xMin: 100, xMax: 500, yMin: 700, yMax: 720, turned: false }],
  ...overrides,
});

describe("coverCropOf: a cover's plain band, when the page's text lies in it and nowhere else on the picture", () => {
  it("a plain top band holding the title is cut away (failure value: undefined, the picture published whole)", () => {
    // FAILS WITH (16/12/2026): Error: Cannot find module './cover-crop' imported from
    // src/images/cover-crop.test.ts (the whole file, before the module existed).
    expect(coverCropOf(placement(), () => topBand(60), BUDGET)).toEqual({ left: 0, right: 1, top: 0.3, bottom: 1 });
  });

  it("a plain left band holding the text is cut on its side", () => {
    const leftBand = picture((x) => x < 40);
    const texts = [{ xMin: 20, xMax: 200, yMin: 300, yMax: 320, turned: false }];
    expect(coverCropOf(placement({ texts }), () => leftBand, BUDGET)).toEqual({
      left: 0.4,
      right: 1,
      top: 0,
      bottom: 1,
    });
  });

  it("text over the drawing itself: no cut", () => {
    const texts = [...placement().texts, { xMin: 100, xMax: 500, yMin: 300, yMax: 320, turned: false }];
    expect(coverCropOf(placement({ texts }), () => topBand(60), BUDGET)).toBeUndefined();
  });

  it("a band under 15 % of the picture: no cut (a margin stays)", () => {
    // 20 rows, 10 %; the title moved into it (page y 740 to 790, the band reaching down to 720).
    const texts = [{ xMin: 100, xMax: 500, yMin: 740, yMax: 790, turned: false }];
    expect(coverCropOf(placement({ texts }), () => topBand(20), BUDGET)).toBeUndefined();
  });

  it("a picture over less than 85 % of the page: no cut", () => {
    const pageArea = (600 * 800) / 0.8;
    expect(coverCropOf(placement({ pageArea }), () => topBand(60), BUDGET)).toBeUndefined();
  });

  it("a faint watermark in the band, 20/255 off its white: not plain, no cut", () => {
    const waves = picture(
      (_, y) => y < 60,
      (x, y) => (x + y) % 10 === 0,
    );
    expect(coverCropOf(placement(), () => waves, BUDGET)).toBeUndefined();
  });

  it("no text over the picture, a picture all plain, a turned text over it: no cut", () => {
    expect(coverCropOf(placement({ texts: [] }), () => topBand(60), BUDGET)).toBeUndefined();
    expect(coverCropOf(placement(), () => picture(() => true), BUDGET)).toBeUndefined();
    const turned = [...placement().texts, { xMin: 100, xMax: 120, yMin: 700, yMax: 720, turned: true }];
    expect(coverCropOf(placement({ texts: turned }), () => topBand(60), BUDGET)).toBeUndefined();
  });

  it("the pixels are read only when the placement could fire", () => {
    let reads = 0;
    const read = () => {
      reads += 1;
      return topBand(60);
    };
    coverCropOf(placement({ texts: [] }), read, BUDGET);
    coverCropOf(placement({ pageArea: 600 * 800 * 2 }), read, BUDGET);
    // A picture twice the page's area: a sheet placed far past the page, never a cover.
    // FAILS WITH (16/12/2026): AssertionError: expected 1 to be +0 // Object.is equality
    coverCropOf(placement({ pageArea: (600 * 800) / 2 }), read, { left: 1e9 });
    expect(reads).toBe(0);
  });

  it("many placements of one plain picture scan its pixels once, charged once to the budget (review of 16/12/2026)", () => {
    // Before: each placement ran the four edge scans again, uncharged (a picture plain all over makes the family abstain,
    // so nothing was encoded). Failure value: 50 times the reads of one placement.
    const whole = picture(() => true);
    let reads = 0;
    const counted: PdfImageData = {
      ...whole,
      data: new Proxy(whole.data as Uint8Array, {
        get: (target, key) => {
          if (typeof key === "string" && /^\d+$/.test(key)) reads += 1;
          return Reflect.get(target, key) as unknown;
        },
      }),
    };
    const budget = { left: 1e9 };
    coverCropOf(placement(), () => counted, budget);
    const once = reads;
    // A picture plain all over stops at its first edge: one pass over its pixels, plus the band colour's lines.
    // FAILS WITH (16/12/2026): AssertionError: expected 247200 to be less than or equal to 61200 (four edge scans).
    expect(once).toBeLessThanOrEqual(WIDTH * HEIGHT * 3 + 4 * WIDTH * 3);
    // The reader hands a NEW wrapper around the SAME data on every read (`extractor/pdf-images.ts#readImageObject`):
    // the memo must hold on the data, not on the wrapper (counter-review of 16/12/2026).
    // FAILS WITH (16/12/2026): AssertionError: expected 3060000 to be 61200 // Object.is equality (keyed on the wrapper).
    for (let index = 1; index < 50; index += 1) {
      const box = { xMin: 0, xMax: 600 + index * 0.1, yMin: 0, yMax: 800 };
      coverCropOf(placement({ box }), () => ({ ...counted }), budget);
    }
    expect(reads).toBe(once);
    expect(budget.left).toBe(1e9 - WIDTH * HEIGHT * 3);
  });

  it("over the budget, the pixels are not scanned and nothing is cut", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected { left: +0, right: 1, top: 0.3, …(1) } to be undefined
    expect(coverCropOf(placement(), () => topBand(60), { left: 10 })).toBeUndefined();
  });

  it("opposite bands that overlap cut nothing (review of 16/12/2026: an inverted window)", () => {
    // Each edge has its own colour: columns 0-4 % at 100, 4-30 % at 90, 30-70 % at 110, 70-96 % at 130, 96-100 % at 120.
    // From the left, every column up to 70 % lies within 12 of 100; from the right, every one down to 30 % within 12 of
    // 120. A row is not plain (90 and 130 lie 20 off its median 110).
    const columns = (x: number): number => (x < 4 ? 100 : x < 30 ? 90 : x < 70 ? 110 : x < 96 ? 130 : 120);
    const data = new Uint8Array(WIDTH * HEIGHT * 3);
    for (let y = 0; y < HEIGHT; y += 1)
      for (let x = 0; x < WIDTH; x += 1) data.fill(columns(x), (y * WIDTH + x) * 3, (y * WIDTH + x + 1) * 3);
    const shades: PdfImageData = { width: WIDTH, height: HEIGHT, format: "rgb-24", data };
    expect([plainShareFrom(shades, "left"), plainShareFrom(shades, "right"), plainShareFrom(shades, "top")]).toEqual([
      0.7, 0.7, 0,
    ]);
    const texts = [
      { xMin: 20, xMax: 100, yMin: 300, yMax: 320, turned: false },
      { xMin: 500, xMax: 580, yMin: 300, yMax: 320, turned: false },
    ];
    // FAILS WITH (16/12/2026): AssertionError: expected { left: 0.7, …(3) } to be undefined
    expect(coverCropOf(placement({ texts }), () => shades, { left: 1e9 })).toBeUndefined();
  });
});

describe("plainShareFrom: the share of a picture plain from one edge", () => {
  it("rows within 12/255 of the band's colour on at least 99.5 % of their pixels; the run stops at the first other row", () => {
    expect(plainShareFrom(topBand(60), "top")).toBe(0.3);
    expect(plainShareFrom(topBand(60), "bottom")).toBe(0);
    // One pixel in a row 20/255 off: 1 % of a 100-pixel row, the row is not plain.
    const speck = picture(
      (_, y) => y < 60,
      (x, y) => x === 0 && y === 10,
    );
    expect(plainShareFrom(speck, "top")).toBe(0.05);
    expect(plainShareFrom({ width: 8, height: 1, format: "gray-1", data: [0] }, "top")).toBe(0);
  });
});
