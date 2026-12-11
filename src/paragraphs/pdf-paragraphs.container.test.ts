/** A segment set in a container wider than its own lines (a section of a page read on its grid, `grid-page/pdf-grid-page.ts`):
 *  its widest line is judged against the container's right edge, not against itself. Trial of 09/12/2026. */
import { describe, expect, it } from "vitest";

import { paragraphsFromSegment, type SegmentReading } from "./pdf-paragraphs";

const reading: SegmentReading = {
  isBold: () => false,
  wordWidthAt: () => 3,
  markerBefore: undefined,
  headingLevelOf: undefined,
  centredContainer: undefined,
};
// Two entries of a CV: the first, the widest of the two, ends 82 pt short of the page's text.
const LINES = [
  [{ text: "Formation développement web (Java, JavaScript, HTML, CSS)", x: 142, y: 450, width: 312, fontSize: 9 }],
  [{ text: "Formation Graphisme Web (Photoshop, Flash)", x: 142, y: 438, width: 232, fontSize: 9 }],
];

describe("paragraphsFromSegment in a container", () => {
  it("joins the lines when the segment's widest line sets the margin", () => {
    expect(paragraphsFromSegment(LINES, reading)).toHaveLength(1);
  });

  it("keeps two paragraphs when the container reaches further than the widest line", () => {
    expect(paragraphsFromSegment(LINES, { ...reading, containerRight: 536 })).toHaveLength(2);
  });
});
