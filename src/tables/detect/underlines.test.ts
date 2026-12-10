/** Text underlines are no grid lines (`./underlines.ts`). Positions of 07-moj p20 (Word, 09/12/2026): a link set on the
 *  baseline 316.9, its blue underline from x 154.9 to 506.7 at y 314.7 to 315.5. */
import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment } from "../../layout/geometry";
import { withoutUnderlines } from "./underlines";

const text = (t: string, x: number, width: number, y = 316.9): Fragment => ({ text: t, x, y, width, height: 12 });
const link = [
  text("(", 151, 4),
  text("https://gss.civilservice.gov.uk/policy", 154.9, 188.7),
  text("store", 347.7, 159),
];
const horizontal = (xMin: number, xMax: number, y: number, thickness = 0.84): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness,
});

describe("withoutUnderlines", () => {
  it("drops a thin line set just under a run of text and no wider than it", () => {
    // Failure value: the underline kept, a row boundary across the cell at y 315.1.
    expect(withoutUnderlines([horizontal(154.9, 506.7, 315.1)], link)).toEqual([]);
  });

  it("keeps a rule wider than the text above it: a row's border", () => {
    const rule = horizontal(148.1, 555.2, 315.1);
    expect(withoutUnderlines([rule], link)).toEqual([rule]);
  });

  // 12-orn p20 (Word, 09/12/2026): a row border drawn as one piece per cell, 2.7 pt under the last line of a cell that
  // this line fills to 97 %: the piece continues the pieces beside it, an underline stands alone.
  it("keeps a piece of a row border that continues the pieces beside it", () => {
    const cellText = [
      text("Permissible Values: (See ORN_AGENCY_NAME_LIST lookup table in appendix)", 515.1, 431.7, 528.3),
    ];
    const pieces = [
      horizontal(415.5, 509.5, 525.58, 0.48),
      horizontal(509.5, 509.9, 525.58, 0.48),
      horizontal(510, 954.1, 525.58, 0.48),
    ];
    expect(withoutUnderlines(pieces, cellText)).toEqual(pieces);
  });

  it("keeps a rule set further below the text than an underline", () => {
    const rule = horizontal(154.9, 506.7, 310);
    expect(withoutUnderlines([rule], link)).toEqual([rule]);
  });

  it("keeps a thick rule and every vertical", () => {
    const thick = horizontal(154.9, 506.7, 315.1, 3);
    const vertical: ClassifiedLine = { orientation: "vertical", x: 300, yMin: 300, yMax: 330, thickness: 0.5 };
    expect(withoutUnderlines([thick, vertical], link)).toEqual([thick, vertical]);
  });

  // 18 p16 (Word, landscape): the first letters « p » and « d » of a heading row are underlined, each by a filled
  // rectangle 7.2 pt wide and 1.2 pt tall at y 420.22. Its two long sides are the underline, dropped; its two SHORT sides
  // are verticals 1.2 pt long, which stayed: four of them agreed in the vote and beat the table's borders (three at most
  // agree), so the page lost both of its ruled tables. The ends of a dropped underline go with it.
  it("drops the two short ends of an underline with it", () => {
    const heading = [text("p", 392.69, 7.33, 422.74), text("apier et", 399.89, 42.72, 422.74)];
    const end = (x: number): ClassifiedLine => ({
      orientation: "vertical",
      x,
      yMin: 420.22,
      yMax: 421.42,
      thickness: 1.2,
    });
    const lines = [
      horizontal(392.69, 399.89, 420.22, 1.2),
      horizontal(392.69, 399.89, 421.42, 1.2),
      end(392.69),
      end(399.89),
    ];
    expect(withoutUnderlines(lines, heading)).toEqual([]);
  });

  it("keeps a vertical that only starts at an underline's end: a cell border runs on", () => {
    const heading = [text("p", 392.69, 7.33, 422.74)];
    const border: ClassifiedLine = { orientation: "vertical", x: 392.69, yMin: 365.7, yMax: 421.42, thickness: 0.5 };
    expect(withoutUnderlines([horizontal(392.69, 399.89, 420.22, 1.2), border], heading)).toEqual([border]);
  });
});

describe("withoutUnderlines: bounded against a hostile page (review 10/12/2026)", () => {
  it("reads 4 000 lines under 4 000 words in a few milliseconds", () => {
    // Each line is underlined by the word just above it, each at its own height: compared pair by pair, 32 million tests.
    const lines = Array.from({ length: 4000 }, (_, i) => horizontal(10, 50, 100 + i * 20));
    const words = Array.from({ length: 4000 }, (_, i) => text("word", 10, 40, 101 + i * 20));
    const started = performance.now();
    const kept = withoutUnderlines(lines, words);
    expect(performance.now() - started).toBeLessThan(150);
    expect(kept).toEqual([]);
  });

  it("past MAX_UNDERLINE_LINES lines, the page keeps every line", async () => {
    const { MAX_UNDERLINE_LINES } = await import("./underlines");
    const filler = Array.from({ length: MAX_UNDERLINE_LINES }, (_, i) => horizontal(600, 610, 1000 + i * 3));
    // Failure value: the link's underline dropped.
    expect(withoutUnderlines([horizontal(154.9, 506.7, 315.1), ...filler], link)).toHaveLength(MAX_UNDERLINE_LINES + 1);
  });
});
