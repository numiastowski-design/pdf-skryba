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

  // 02-policing p98 (13/12/2026): the label fills its first line and ends on the next one, where the body takes over.
  it("🔴 a run-in label that wraps, the next line opening at its size then going on at the body's: one item", () => {
    // FAILS WITH: 3 blocks, the item cut after « STATUTE OR THE » (the next line weighs 14.04 by its characters).
    const opening = [
      item("1.", 78.98, 10.65, 341.81, BODY),
      item("THE USE OF FORCE BY POLICE MUST BE AUTHORIZED BY STATUTE OR THE", 108.02, 431.75, 341.81, LABEL),
    ];
    const next = [
      item("COMMON LAW", 108.02, 87.4, 322.97, LABEL),
      item(": A police officer may use force in the execution of a duty only", 195.42, 344.6, 322.97, BODY),
    ];
    const then = [item("if permitted by statute or the common law. More particularly, the", 108.02, 432, 304.49, BODY)];
    const blocks = paragraphsFromSegment([BEFORE, opening, next, then], reading);
    expect(blocks).toHaveLength(2);
    expect(textOf(blocks[1]!)).toContain("COMMON LAW");
  });

  // 06-sshrcs p63 (13/12/2026): the rows of a chart's labels end on a year; they are not a label that goes on.
  it("counter-proof: the line above ends on a number (chart labels, 06-sshrcs p63): still cut", () => {
    // FAILS WITH: 2 blocks, « … 2021-22 2023-24 » joined to « Economy Wellness … ».
    const opening = [item("Canada and the Circular Global Health and 2021-22 2023-24", 108.02, 431.75, 341.81, LABEL)];
    const next = [
      item("Economy", 108.02, 50, 322.97, LABEL),
      item("Wellness for the 21st Canada and the Circular Global Health", 160, 380, 322.97, BODY),
    ];
    expect(paragraphsFromSegment([BEFORE, opening, next, THEN], reading).length).toBeGreaterThan(2);
  });

  it("counter-proof: a line ALL at the smaller size, then the body: still two blocks", () => {
    const label = [item("THE IMPORTANCE OF DE-ESCALATION AS A TACTICAL OPTION AND MORE", 108.02, 432, 341.81, LABEL)];
    const blocks = paragraphsFromSegment([BEFORE, label, AFTER, THEN], reading);
    expect(blocks).toHaveLength(3);
  });
});
