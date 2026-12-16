/** `scanHiddenCandidates`: which pages get the hidden-text walk (`./pdf-source.ts#buildPageGlyphs`). */
import { describe, expect, it } from "vitest";

import type { PdfOperator } from "./pdf-ops";
import { scanHiddenCandidates } from "./pdf-hidden-text";

const show: PdfOperator = { operator: "showText", operands: [[]] };
const picture: PdfOperator = { operator: "paintImageXObject", operands: ["Im1", undefined] };

describe("scanHiddenCandidates", () => {
  it("a picture painted AFTER some text makes the page a candidate: it may cover that text (11-pmogo p1)", () => {
    // FAILS WITH (16/12/2026): expected false to be true (the cover's JPEG over the header « xxxx » never looked at)
    expect(scanHiddenCandidates([show, picture]).candidate).toBe(true);
  });

  it("a picture painted before any text, or a page of text alone, is no candidate", () => {
    expect(scanHiddenCandidates([picture, show]).candidate).toBe(false);
    expect(scanHiddenCandidates([show, show]).candidate).toBe(false);
  });

  it("an invisible text mode, a white fill or a layer still make a candidate; only a layer names one", () => {
    expect(scanHiddenCandidates([{ operator: "setTextRenderingMode", operands: [3] }])).toEqual({
      candidate: true,
      namesLayer: false,
    });
    expect(scanHiddenCandidates([{ operator: "setFillRGBColor", operands: ["#ffffff"] }]).candidate).toBe(true);
    expect(scanHiddenCandidates([{ operator: "beginMarkedContentProps", operands: ["OC", "g"] }])).toEqual({
      candidate: true,
      namesLayer: true,
    });
  });
});
