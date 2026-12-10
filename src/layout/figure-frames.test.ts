/** The chart-ink answers of `./figure-frames.ts`, asked once per box and size. Synthetic marks. */
import { describe, expect, it } from "vitest";

import { chartInkOver } from "./figure-frames";

describe("chartInkOver: one answer per box and text size (review 10/12/2026)", () => {
  it("answers 10 000 runs of one size inside one frame of 2 000 marks in a few milliseconds", () => {
    const marks = Array.from({ length: 2000 }, (_, i) => ({ kind: "stroke", xMin: 0, xMax: 10, yMin: i, yMax: i }));
    const frame = { xMin: 0, xMax: 100, yMin: 0, yMax: 3000 };
    const hasChartInk = chartInkOver(marks);
    const started = performance.now();
    for (let run = 0; run < 10_000; run++) hasChartInk(frame, 9);
    // Failure value: 20 million mark reads, a quarter of a second or more.
    expect(performance.now() - started).toBeLessThan(40);
  });
});
