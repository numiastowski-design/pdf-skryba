/** Text underlines are no grid lines (`./underlines.ts`). Positions of 07-moj p20 (Word, 09/12/2026): a link set on the
 *  baseline 316.9, its blue underline from x 154.9 to 506.7 at y 314.7 to 315.5. */
import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment } from "./geometry";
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
});
