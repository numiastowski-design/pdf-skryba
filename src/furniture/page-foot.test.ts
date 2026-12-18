/** The foot of a page (`./page-foot.ts`) on hand-written items. Each case names its failure value. */
import { describe, expect, it } from "vitest";

import { pageNumberBesideBlock, runningFootOf, type FootItem } from "./page-foot";

const item = (text: string, x: number, y: number, fontSize: number, isFurniture = false): FootItem => ({
  text,
  x,
  y,
  fontSize,
  width: text.length * fontSize * 0.5,
  ...(isFurniture ? { isFurniture: true as const } : {}),
});

describe("pageNumberBesideBlock: a page number that cuts the block beside it (49-GrandSoissons p27)", () => {
  const stamp = (number: FootItem, under: FootItem[][] = [[item("Date de réception", 61.7, 39.4, 6)]]) => [
    [item("Accusé de réception", 61.7, 51.4, 6)],
    [item("Date de télétransmission", 61.7, 45.4, 6), number],
    ...under,
  ];

  it("finds the page's number, in another size, far right of a line the block goes on under", () => {
    const number = item("27", 291.6, 45.4, 12);
    // Failure value: undefined.
    expect(pageNumberBesideBlock(stamp(number), 27)).toBe(number);
  });

  it("leaves another number, the block's own size, a near one, the last line, and a line under at another left", () => {
    // Failure value: the item.
    const number = item("27", 291.6, 45.4, 12);
    expect(pageNumberBesideBlock(stamp(number), 26)).toBeUndefined();
    expect(pageNumberBesideBlock(stamp(item("27", 291.6, 45.4, 6)), 27)).toBeUndefined();
    expect(pageNumberBesideBlock(stamp(item("27", 140, 45.4, 12)), 27)).toBeUndefined();
    expect(pageNumberBesideBlock(stamp(number, []), 27)).toBeUndefined();
    expect(pageNumberBesideBlock(stamp(number, [[item("Total", 90, 39.4, 6)]]), 27)).toBeUndefined();
  });
});

describe("runningFootOf: the last lines of a page that are all furniture", () => {
  const body = [item("Prose of the page.", 56.7, 130, 12)];
  const foot = [item("Version 4", 56.7, 31.7, 8, true), item("Page 2 of 9", 497.9, 31.7, 8, true)];

  it("gives them, and nothing when the last line is prose or when the whole page is furniture", () => {
    expect(runningFootOf([body, foot])).toEqual([foot]);
    // Failure value: the foot.
    expect(runningFootOf([foot, body])).toEqual([]);
    expect(runningFootOf([foot])).toEqual([]);
  });
});
