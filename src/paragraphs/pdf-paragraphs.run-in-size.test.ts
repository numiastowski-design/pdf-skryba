/** A line that ENDS at the size of the next one is not cut by a size change (02-policing p99, 12/12/2026): a list item
 *  opens with a run-in label set smaller (« THE IMPORTANCE OF DE-ESCALATION AS A TACTICAL OPTION », 12 pt) and goes on
 *  at the body size (« : “De- », 14.04 pt) into the next line. Weighed by characters the first line is 12 pt, so the
 *  size change cut the item after « “De- » and its text came out as a paragraph of its own (« escalation” is a term… »).
 *  The items are the page's, as the reader gives them. */
import { describe, expect, it } from "vitest";

import { paragraphsFromSegment, type SegmentReading } from "./pdf-paragraphs";

const BODY = 14.04;
const LABEL = 12;
const item = (text: string, x: number, width: number, y: number, fontSize: number) => ({ text, x, y, width, fontSize });
const reading: SegmentReading = {
  isBold: () => false,
  wordWidthAt: () => 30,
  markerBefore: undefined,
  headingLevelOf: undefined,
  isSmallSize: () => false,
  centredContainer: undefined,
};
const textOf = (block: unknown): string => JSON.stringify(block);

const BEFORE = [item("lawful objective would likely be accomplished.", 108.02, 265.02, 379.39, BODY)];
const AFTER = [
  item("escalation” is a term that refers to non-use-of-force tactical options that a", 108.02, 432, 322.97, BODY),
];
const THEN = [item("police officer may use when confronting a violent or non-compliant", 108.02, 432.15, 304.49, BODY)];

describe("paragraphsFromSegment — a line that ends at the next line's size", () => {
  it("a run-in label set smaller, the item going on at the body size: one item, « “De-escalation” » whole", () => {
    const opening = [
      item("4.", 78.86, 10.65, 341.81, BODY),
      item(" ", 89.42, 6.58, 341.81, LABEL),
      item("THE IMPORTANCE OF DE-ESCALATION AS A TACTICAL OPTION", 108.02, 392.42, 341.81, LABEL),
      item(": “De-", 500.62, 39.43, 341.81, BODY),
    ];
    const blocks = paragraphsFromSegment([BEFORE, opening, AFTER, THEN], reading);
    // Failure value: three blocks, the last a paragraph opening on « escalation” is a term ».
    expect(blocks).toHaveLength(2);
    expect(textOf(blocks[1]!)).toContain("escalation” is a term");
    expect(textOf(blocks[1]!)).toContain("non-compliant");
  });

  it("counter-proof: the same line, then a line opening on a digit (a table of contents, 014 p8): still cut", () => {
    const opening = [item("4.4.1 INTRODUCTION", 108.02, 380, 341.81, LABEL), item("24", 520, 20, 341.81, BODY)];
    const next = [item("4.4.2 LEEDS CLIMATE COMMISSION 25", 108.02, 432, 322.97, BODY)];
    expect(paragraphsFromSegment([BEFORE, opening, next, THEN], reading).length).toBeGreaterThan(2);
  });

  it("counter-proof: a line ALL at the smaller size, then the body: still two blocks", () => {
    const label = [item("THE IMPORTANCE OF DE-ESCALATION AS A TACTICAL OPTION AND MORE", 108.02, 432, 341.81, LABEL)];
    const blocks = paragraphsFromSegment([BEFORE, label, AFTER, THEN], reading);
    expect(blocks).toHaveLength(3);
  });
});
