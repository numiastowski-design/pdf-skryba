/** A column line starts under a lone line at its top (`./column-starts.ts`, 17/12/2026, 282-dsfa p1). Units: points, y
 *  upwards; the boxes as `./page-columns.ts` hands them (a text's box from its baseline, 0.22 em under, 0.78 em over). */
import { describe, expect, it } from "vitest";

import { startUnderLoneTops } from "./column-starts";

const text = (xMin: number, xMax: number, baseline: number, fontSize = 11) => ({
  xMin,
  xMax,
  yMin: baseline - 0.22 * fontSize,
  yMax: baseline + 0.78 * fontSize,
  baseline,
  fontSize,
  kind: "text" as const,
});
const image = (xMin: number, xMax: number, yMin: number, yMax: number) => ({
  xMin,
  xMax,
  yMin,
  yMax,
  kind: "image" as const,
});
const budget = () => ({ left: 1_000_000 });

/** 282-dsfa p1, as measured: the running title right, 17.6 pt over the logo's top; the logo left; two lines right. */
const LOGO = image(79.3, 255.4, 718.7, 769.1);
const BAND = [LOGO, text(457.9, 531.9, 746.5, 14), text(409.5, 531.7, 734.1, 10)];
const TITLE = text(410.8, 538.7, 789.1);
const LINE = { x: 332.5, top: 797.7, bottom: 718.7 };

describe("startUnderLoneTops", () => {
  it("282-dsfa p1: the running title alone at the top of the right side, 1.6 em over the band, stands above the column", () => {
    const [line] = startUnderLoneTops([LINE], [TITLE, ...BAND], budget());
    // FAILS WITH (17/12/2026): Error: Cannot find module './column-starts' imported from …/column-starts.test.ts — the
    // column started at the title's top, 797.7, and the title was read as the first line of the right column.
    expect(line?.top).toBeCloseTo(789.1 - 0.22 * 11, 5);
    expect(line?.bottom).toBe(718.7);
  });

  it("a heading 0.6 em over its section stays in its column (282-dsfa p7)", () => {
    const heading = text(56.6, 300, 789.1, 14);
    const under = [text(56.6, 300, 773.3), text(56.6, 300, 760), text(340, 500, 773.3), text(340, 500, 760)];
    expect(startUnderLoneTops([{ x: 320, top: 800, bottom: 750 }], [heading, ...under], budget())).toEqual([
      { x: 320, top: 800, bottom: 750 },
    ]);
  });

  it("a top line faced by something on the other side stays in its column", () => {
    const facing = image(79.3, 255.4, 718.7, 795);
    expect(startUnderLoneTops([LINE], [TITLE, facing, ...BAND.slice(1)], budget())).toEqual([LINE]);
  });

  it("a column that stood only on the lone line is no column (rule 6, two lines a side)", () => {
    // Under the title, one line on the right: the right side keeps one line, not two.
    const boxes = [TITLE, LOGO, text(457.9, 531.9, 746.5, 14)];
    // Failure value: the line kept, started under the title, with one line on its right.
    expect(startUnderLoneTops([LINE], boxes, budget())).toEqual([]);
  });
});
