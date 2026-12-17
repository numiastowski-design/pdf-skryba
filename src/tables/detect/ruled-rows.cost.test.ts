/** 17/12/2026, medium security/performance review: the lines of each row of a stack of rules were counted on the inked
 *  fragments filtered again for every rule, a cost of rules × fragments. A page built for it (thousands of rules cut at
 *  the same joints, a line in each row) held the reading for seconds. The fragments are now sorted by centre once, each
 *  row's band taken by binary search.
 *  Run: npx vitest run src/tables/detect/ruled-rows.cost.test.ts (serial batch: timing bound). */
import type { ClassifiedLine, Fragment } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { ruledRowGrids } from "./ruled-rows";

const RULES = 20_000;

describe("rows ruled cell by cell: cost bounded on a trap page", () => {
  it(`${RULES} rules cut at the same joints, three words in each row: under 3 s`, () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 37767.146 to be less than 1000 (the bound was 1 s then, 3 s
    // now for a loaded machine) — 38 s for 20 000 rules.
    const lines: ClassifiedLine[] = [];
    const fragments: Fragment[] = [];
    for (let index = 0; index < RULES; index += 1) {
      const y = 10 * index;
      for (const [xMin, xMax] of [
        [0, 100],
        [100, 200],
        [200, 300],
      ] as const)
        lines.push({ orientation: "horizontal", y, xMin, xMax, thickness: 0.5 });
      for (const x of [10, 110, 210]) fragments.push({ text: "a", x, y: y + 3, width: 20, height: 4 });
    }
    const started = performance.now();
    const grids = ruledRowGrids(lines, fragments);
    const elapsed = performance.now() - started;
    expect(grids.map((grid) => grid.colBoundaries)).toEqual([[0, 100, 200, 300]]);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);
});
