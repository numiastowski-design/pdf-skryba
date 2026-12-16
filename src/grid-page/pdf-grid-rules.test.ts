/** The thin horizontal rules a page draws, as the grid families read them (`./pdf-grid-rules.ts`). */
import { describe, expect, it } from "vitest";

import { gridRulesOf } from "./pdf-grid-rules";

const mark = (xMin: number, xMax: number, yMin: number, yMax = yMin, kind: "fill" | "stroke" | "image" = "stroke") => ({
  kind,
  xMin,
  xMax,
  yMin,
  yMax,
});

describe("gridRulesOf", () => {
  it("keeps thin horizontal marks, top first, and joins the pieces of one rule", () => {
    // FAILS WITH (16/12/2026): Cannot find module './pdf-grid-rules'.
    const marks = [mark(78, 200, 100), mark(200.5, 300, 100.4), mark(340, 530, 609), mark(76, 523, 88.4, 88.9, "fill")];
    expect(gridRulesOf(marks)).toEqual([
      { y: 609, left: 340, right: 530 },
      { y: 100.4, left: 78, right: 300 },
      { y: 88.65, left: 76, right: 523 },
    ]);
  });

  it("drops pictures, thick fills and vertical strokes", () => {
    expect(gridRulesOf([mark(0, 100, 0, 100, "image"), mark(0, 100, 0, 5, "fill"), mark(50, 50, 0, 100)])).toEqual([]);
  });

  it("reads a page of 100 000 dashes that never join in one pass (review of 16/12/2026: each mark scanned every rule)", () => {
    // FAILS WITH (16/12/2026): TestTimeoutError: Test timed out in 5000ms.
    const dashes = Array.from({ length: 100_000 }, (_, index) =>
      mark(index * 3, index * 3 + 1, 100 + (index % 2) * 0.5),
    );
    expect(gridRulesOf(dashes)).toHaveLength(100_000);
  }, 5000);
});
