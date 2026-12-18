/** A raised run of the text source, on facts measured on 49-GrandSoissons-RPQS p12 and p26 (18/12/2026). */
import { describe, expect, it } from "vitest";

import { withRaisedRunsOnTheirLine } from "./text-source";

const run = (text: string, x: number, y: number, width: number, fontSize: number, hasEOL = false) => ({
  text,
  x,
  y,
  width,
  fontSize,
  hasEOL,
});

describe("withRaisedRunsOnTheirLine", () => {
  it("sets « 3 » of « m³/an » on its line, and nothing else of the run", () => {
    const runs = [
      run("(120 m", 42, 651.2, 70.5, 11.04),
      run("3", 112.8, 655.16, 3.48, 6.96),
      run("/an)", 116.28, 651.2, 44, 11.04),
    ];
    // Failure value: y 655.16.
    expect(withRaisedRunsOnTheirLine(runs)[1]).toEqual({ ...runs[1], y: 651.2 });
  });

  it("leaves a call at its line's end, a run of the body's size and a run between two lines", () => {
    const atTheEnd = [
      run("school", 42, 100, 30, 12),
      run("1", 72, 104, 4, 8, true),
      run("improvement", 42, 100, 60, 12),
    ];
    const sameSize = [run("a", 42, 100, 6, 12), run("b", 48, 104, 6, 12), run("c", 54, 100, 6, 12)];
    const twoLines = [run("a", 42, 100, 6, 12), run("2", 48, 104, 4, 7), run("c", 54, 86, 6, 12)];
    for (const runs of [atTheEnd, sameSize, twoLines]) expect(withRaisedRunsOnTheirLine(runs)).toEqual(runs);
  });
});
