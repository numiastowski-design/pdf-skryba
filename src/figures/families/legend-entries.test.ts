/** The legend entry on its measured facts (55-PA p19, 17/12/2026), and what it must not take. Each case has a failure
 *  value distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { legendFactsOf, legendFamilyOf, type LegendMark } from "./index";

/** 55-PA p19: the orange swatch (168.89 to 173.83, 420.56 to 425.50) before « Open Requests that are Beyond… » (x 176.0,
 *  baseline 420.5, 9 pt), and the orange bars of the series. */
const swatch: LegendMark = { kind: "fill", xMin: 168.89, xMax: 173.83, yMin: 420.56, yMax: 425.5, color: "#ed7d31" };
const bars: LegendMark = { kind: "fill", xMin: 127.7, xMax: 508.1, yMin: 476.6, yMax: 546.8, color: "#ed7d31" };
const run = { x: 176.0, y: 420.5, fontSize: 9 };

describe("a legend entry (17/12/2026)", () => {
  it("55-PA p19: a long line after a swatch painting a series is a legend entry", () => {
    // Failure value: undefined (the line read as prose, the chart refused).
    expect(legendFamilyOf(legendFactsOf(run, [swatch, bars]))?.name).toBe("legend entry");
  });

  it("a square bullet whose colour paints nothing else is no swatch", () => {
    // Failure value: « legend entry » (a bulleted sentence of a page taken for a chart's legend).
    expect(legendFamilyOf(legendFactsOf(run, [swatch])) ?? "none").toBe("none");
  });

  it("a fill far before the line, or off its middle, is no swatch", () => {
    // Failure values: « legend entry ».
    expect(legendFamilyOf(legendFactsOf({ ...run, x: 200 }, [swatch, bars])) ?? "none").toBe("none");
    expect(legendFamilyOf(legendFactsOf({ ...run, y: 430 }, [swatch, bars])) ?? "none").toBe("none");
  });
});
