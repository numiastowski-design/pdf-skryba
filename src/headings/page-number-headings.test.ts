/** A page's own number is never a heading (55-PA-Annual-Report-2022 p26, 12/12/2026): the page number « 26 », set at
 *  12 pt like the document's sections, came out as a heading on a page of 9 pt tables. Two readings: the line holds
 *  only digits, and they are the page's number. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { withoutPageNumberHeadings } from "./page-number-headings";

const heading = (text: string): IRBlock => ({ kind: "heading", level: 2, inlines: [{ text }] });

describe("withoutPageNumberHeadings", () => {
  it("the page's own number set as a heading becomes a paragraph", () => {
    // Failure value: the heading « 26 » kept.
    expect(withoutPageNumberHeadings([heading("Section 2"), heading("26")], 26)).toEqual([
      heading("Section 2"),
      { kind: "paragraph", inlines: [{ text: "26" }] },
    ]);
  });

  it("counter-proof: another number stays a heading (a year, a CV's dates, a chart label)", () => {
    const blocks = [heading("2021-2022"), heading("25"), heading("2008 - 2010")];
    expect(withoutPageNumberHeadings(blocks, 26)).toEqual(blocks);
  });
});
