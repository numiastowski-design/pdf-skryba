/** A table drawn with horizontal rules only, each rule painted cell by cell (17/12/2026, `dgf-587c284cc386` p2,
 *  « Comment ils sont fabriqués »): the joints of the rules are its column boundaries (`./ruled-rows.ts`). The marks
 *  below are the page's own, measured. */
import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment } from "doc-ir/internal";
import { ruledRowGrids } from "./ruled-rows";

/** The rule under a row: three thin fills 0.75 pt tall, one per cell, each read as its two long sides. */
const ruleAt = (y: number, joints: readonly number[] = [288, 504.75]): ClassifiedLine[] => {
  const ends = [45, ...joints, 549.57];
  return ends.slice(1).flatMap((right, index) => [
    { orientation: "horizontal" as const, y: y + 0.375, xMin: ends[index]!, xMax: right, thickness: 0.75 },
    { orientation: "horizontal" as const, y: y - 0.375, xMin: ends[index]!, xMax: right, thickness: 0.75 },
  ]);
};
const RULES = [354.05, 330.05, 306.05, 282.05, 258.05, 234.05, 210.05];
const word = (text: string, x: number, y: number, width: number): Fragment => ({ text, x, y, width, height: 9.49 });
/** Each row's three cells, one line each, 8.7 pt above its rule; the header 8.7 pt above the first rule. */
const rowAt = (y: number, cells: readonly [string, string, string]): Fragment[] => [
  word(cells[0], 50.7, y, 150),
  word(cells[1], 293.5, y, 120),
  word(cells[2], 526, y, 18),
];
const HEADER = rowAt(362.7, ["Technique", "Exemple fictif pour « exemple.com »", "Sosies"]);
const ROWS = RULES.slice(0, -1).map((_, index) => rowAt(338.7 - 24 * index, ["Une lettre", "exmeple.com", "115"]));
const round = (values: readonly number[]): number[] => values.map((value) => Math.round(value * 100) / 100);

describe("ruledRowGrids", () => {
  it("reads the joints of the rules as column boundaries, the rules as row boundaries, a header row above", () => {
    // FAILS WITH (17/12/2026): Cannot find module './ruled-rows' (the page's six rows came out as six paragraphs).
    const grids = ruledRowGrids(
      RULES.flatMap((y) => ruleAt(y)),
      [...HEADER, ...ROWS.flat()],
    );
    expect(grids).toHaveLength(1);
    expect(round(grids[0]!.colBoundaries)).toEqual([45, 288, 504.75, 549.57]);
    expect(round(grids[0]!.rowBoundaries)).toEqual([378.05, ...RULES]);
  });

  it("without a line above the first rule, no header row: the first rule is the top", () => {
    const grids = ruledRowGrids(
      RULES.flatMap((y) => ruleAt(y)),
      ROWS.flat(),
    );
    expect(round(grids[0]!.rowBoundaries)).toEqual(RULES);
  });

  it("abstains when a row holds two lines (the owner's decision is for one-line rows)", () => {
    const twoLines = [...HEADER, ...ROWS.flat(), word("wrapped", 50.7, 303.7, 40)];
    expect(
      ruledRowGrids(
        RULES.flatMap((y) => ruleAt(y)),
        twoLines,
      ),
    ).toEqual([]);
  });

  it("abstains when a word crosses a joint, or a word stands beside the rules", () => {
    const lines = RULES.flatMap((y) => ruleAt(y));
    expect(ruledRowGrids(lines, [...HEADER, ...ROWS.flat(), word("across", 270, 290.7, 40)])).toEqual([]);
    expect(ruledRowGrids(lines, [...HEADER, ...ROWS.flat(), word("beside", 560, 290.7, 20)])).toEqual([]);
  });

  it("abstains on two rules, on rules not cut at the same places, and on rules in one piece", () => {
    expect(ruledRowGrids([...ruleAt(354.05), ...ruleAt(330.05)], [...HEADER, ...ROWS[0]!])).toEqual([]);
    const shifted = RULES.flatMap((y, index) => ruleAt(y, index % 2 === 1 ? [300, 504.75] : [288, 504.75]));
    expect(ruledRowGrids(shifted, [...HEADER, ...ROWS.flat()])).toEqual([]);
    const whole = RULES.flatMap((y) => ruleAt(y, []));
    expect(ruledRowGrids(whole, [...HEADER, ...ROWS.flat()])).toEqual([]);
  });

  it("abstains when a column holds no text", () => {
    const twoColumns = [...HEADER, ...ROWS.flat()].filter((fragment) => fragment.x < 500);
    expect(
      ruledRowGrids(
        RULES.flatMap((y) => ruleAt(y)),
        twoColumns,
      ),
    ).toEqual([]);
  });
});
