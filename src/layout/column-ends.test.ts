/** A column line ends under the last thing beside it (`./column-ends.ts`): a horizontal need not cross the
 *  whole page (the owner, 06/12/2026, `sd-5832532` p3). Units: points, y upwards, a 9 pt body. */
import { describe, expect, it } from "vitest";

import { endAtHorizontals } from "./column-ends";

const text = (xMin: number, xMax: number, baseline: number) => ({
  xMin,
  xMax,
  yMin: baseline - 2,
  yMax: baseline + 7,
  baseline,
  fontSize: 9,
  kind: "text" as const,
});
const column = (xMin: number, xMax: number, top: number, count: number) =>
  Array.from({ length: count }, (_, index) => text(xMin, xMax, top - index * 11));
const LINE = { x: 386, top: 783, bottom: 28 };

describe("endAtHorizontals", () => {
  it("the gutter stops under the last line of its columns, not at the page's foot", () => {
    // The middle column ends at 593, the right one at 219 (its last baseline 221); the footer at 40, right of the gutter.
    const boxes = [...column(219, 376, 760, 16), ...column(395, 560, 760, 50), text(470, 540, 40)];
    // Failure value: 28 (the line ran down to the page's bottom, the footer read in the right column).
    expect(endAtHorizontals([LINE], boxes, 9)[0]!.bottom).toBe(219);
  });

  it("a section's white inside a column (25 pt before « General ») ends nothing", () => {
    const boxes = [...column(219, 376, 760, 16), ...column(395, 560, 760, 20), ...column(395, 560, 518, 10)];
    expect(endAtHorizontals([LINE], boxes, 9)[0]!.bottom).toBe(417);
  });

  it("the left column's short last line counts, though it ends far from the gutter (« their System Administrator. »)", () => {
    const boxes = [...column(42, 200, 760, 30), text(42, 150, 430), ...column(219, 376, 760, 16)];
    // Failure value: 439 (the bottom of the last full line: the short one stands out of reach).
    expect(endAtHorizontals([{ x: 209, top: 783, bottom: 371 }], boxes, 9)[0]!.bottom).toBe(428);
  });

  it("a photo beside the gutter does not widen the left column to the caption under it", () => {
    const photo = { xMin: 57, xMax: 366, yMin: 108, yMax: 356, kind: "image" as const };
    const boxes = [...column(219, 376, 760, 16), photo, text(57, 262, 90), ...column(395, 560, 760, 50)];
    // Failure value: 88 (the caption, left of the photo's edge, taken as a line of the left column).
    expect(endAtHorizontals([LINE], boxes, 9)[0]!.bottom).toBe(108);
  });

  it("a line with nothing beside it stays as it is", () => {
    expect(endAtHorizontals([LINE], [text(50, 100, 500)], 9)).toEqual([LINE]);
  });
});
