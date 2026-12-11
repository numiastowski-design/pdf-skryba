/** A centred line wrapped by the layout engine (defect 4, 21/09/2026): whether the next line continues it
 *  (`./pdf-line-breaks.ts#continuesCentredLine`). Moved from `extractor/pdf.test.ts` on 11/12/2026: the paragraphs' rule
 *  is tested by its own module. */
import { describe, expect, it } from "vitest";

import type { Line } from "../model";
import { continuesCentredLine } from "./pdf-line-breaks";

describe("a centred line wrapped by the layout engine (defect 4, 21/09/2026)", () => {
  const line = (left: number, right: number, estimate?: number): Line => ({
    y: 700,
    fontSize: 16,
    text: "irrelevant",
    runs: [{ text: "irrelevant", isBold: false }],
    left,
    right,
    firstWordWidth: 0,
    ...(estimate !== undefined ? { firstWordEstimate: estimate } : {}),
    maxInnerGap: 0,
  });

  it("the next word fits less than twice in the free room: a wrap, the lines join (ratio 0.82, the MFA title)", () => {
    // Container 100, line 91.8 wide: 8.2 pt free for a 10 pt word.
    expect(continuesCentredLine(line(4.1, 95.9), line(40, 60, 10), 100)).toBe(true);
  });

  it("the next word fits largely: a deliberate break, the lines split (ratio 7.62, the bulletin header box)", () => {
    // Container 100, line 23.8 wide: 76.2 pt free for a 10 pt word.
    expect(continuesCentredLine(line(38.1, 61.9), line(40, 60, 10), 100)).toBe(false);
  });

  it("without a word estimate or a container, it splits — the behaviour before this rule", () => {
    expect(continuesCentredLine(line(4.1, 95.9), line(40, 60), 100)).toBe(false);
    expect(continuesCentredLine(line(4.1, 95.9), line(40, 60, 10), undefined)).toBe(false);
  });
});
