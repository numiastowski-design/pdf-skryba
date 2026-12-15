/** The container a block's alignment is measured against (`./alignment-container.ts`): the column it sits in, else the
 *  document's body text area. */
import { describe, expect, it } from "vitest";

import { createAlignmentContainerReader } from "./alignment-container";

const AREA = { left: 50, right: 550 };
const line = (left: number, right: number, y = 500): { left: number; right: number; y: number } => ({
  left,
  right,
  y,
});

describe("the container of a block's alignment", () => {
  it("no cut: the body text area", () => {
    // Failure value: undefined, or the block's own extent (80 → 120).
    expect(createAlignmentContainerReader([], undefined, AREA)([line(80, 120)])).toEqual(AREA);
  });

  it("no body text area: no container (the caller abstains)", () => {
    expect(createAlignmentContainerReader([300], undefined, undefined)([line(80, 120)])).toBeUndefined();
  });

  it("a block inside a column: that column, bounded by the area and the cuts", () => {
    const reader = createAlignmentContainerReader([300], undefined, AREA);
    // Failure value: the whole area, 50 → 550.
    expect(reader([line(80, 120), line(60, 290)])).toEqual({ left: 50, right: 300 });
    expect(reader([line(320, 540)])).toEqual({ left: 300, right: 550 });
  });

  it("the middle column of three is bounded by both of its cuts", () => {
    expect(createAlignmentContainerReader([200, 400], undefined, AREA)([line(220, 380)])).toEqual({
      left: 200,
      right: 400,
    });
  });

  it("a block across a cut: the body text area", () => {
    // A title centred over two columns. Failure value: one of the columns.
    expect(createAlignmentContainerReader([300], undefined, AREA)([line(250, 350)])).toEqual(AREA);
  });

  it("a cut bound above an ordinate holds only for blocks above it", () => {
    const reader = createAlignmentContainerReader([300], 400, AREA);
    expect(reader([line(80, 120, 450)])).toEqual({ left: 50, right: 300 });
    // Below the bound the page is one column. Failure value: 50 → 300.
    expect(reader([line(80, 120, 350)])).toEqual(AREA);
  });
});
