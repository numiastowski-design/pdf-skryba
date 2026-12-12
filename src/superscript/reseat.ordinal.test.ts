/** An ordinal suffix touching the end of its line goes back onto it (011-sustainable-warmth-mou-draft p42, 12/12/2026):
 *  « on or before the 10 » ends at x 737.18 and its raised « th » starts at 737.28, 3.96 pt higher. The page flow
 *  reseats a call only strictly inside its line's span (the trailing reach is the cells', Fable's review of 23/10), so
 *  « th » stayed a line of its own and was published after the line above (« (KPI) th data” »). */
import { describe, expect, it } from "vitest";

import { PAGE_FLOW_RESEAT, reseatSuperscripts } from "./reseat";

type Item = { x: number; y: number; width: number; text: string; size: number };
const item = (text: string, x: number, y: number, size: number, width: number): Item => ({ text, x, y, width, size });
const textsOf = (groups: Item[][]): string[][] => groups.map((group) => group.map((it) => it.text));
const reseat = (groups: Item[][]): Item[][] => reseatSuperscripts(groups, (it) => it.size, PAGE_FLOW_RESEAT);

describe("reseatSuperscripts — an ordinal suffix touching its line's end", () => {
  it("« 10 » then a raised « th » 0.1 pt past the line's end: the suffix joins its line", () => {
    const groups = [
      [item("Performance Indicators (KPI)", 638.02, 489.1, 11.04, 128.22)],
      [item("th", 737.28, 478.3, 6.96, 5.88)],
      [
        item("data” in the MoU)…", 105.98, 474.34, 11.04, 541.48),
        item("on or before the 10", 650.14, 474.34, 11.04, 87.04),
      ],
    ];
    // Failure value: [["Performance…"], ["th"], ["data”…", "on or before the 10"]].
    expect(textsOf(reseat(groups)).filter((group) => group.length > 0)).toEqual([
      ["Performance Indicators (KPI)"],
      ["data” in the MoU)…", "on or before the 10", "th"],
    ]);
  });

  it("counter-proof: a raised digit at the end of a line ending in a digit stays (a tight grid's next value)", () => {
    const groups = [[item("2", 30, 104, 7, 6)], [item("Total 1", 0, 100, 12, 30)]];
    expect(textsOf(reseat(groups))).toEqual([["2"], ["Total 1"]]);
  });

  it("counter-proof: a suffix after a line that ends with a word stays", () => {
    const groups = [[item("th", 30.1, 104, 7, 6)], [item("Total", 0, 100, 12, 30)]];
    expect(textsOf(reseat(groups))).toEqual([["th"], ["Total"]]);
  });

  it("counter-proof: a suffix a gutter away from the line's end stays", () => {
    const groups = [[item("th", 40, 104, 7, 6)], [item("on the 10", 0, 100, 12, 30)]];
    expect(textsOf(reseat(groups))).toEqual([["th"], ["on the 10"]]);
  });
});
