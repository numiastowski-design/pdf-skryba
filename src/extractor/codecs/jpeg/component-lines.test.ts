/** The decoded sample lines of one component: a band of coefficient blocks turned into lines, kept whole (a plane) or
 *  in a ring of the last few lines. */
import { describe, expect, it } from "vitest";

import { ComponentLines } from "./component-lines";
import type { FrameComponent } from "./frame";
import { createIslowInverseDct } from "./inverse-dct-islow";

/** A component 2 blocks wide and 2 high in the picture, 3 blocks wide in the MCU grid. */
const COMPONENT: FrameComponent = {
  id: 1,
  h: 1,
  v: 1,
  quantizationId: 0,
  blocksPerLine: 2,
  blocksPerColumn: 2,
  blocksPerLineForMcu: 3,
  blocksPerColumnForMcu: 3,
};
const STEP_ONE = new Int32Array(64).fill(1);

/** A band of one block row whose blocks are flat: DC 8 gives 129, DC 16 gives 130 (`inverse-dct-islow.test.ts`). */
function bandOf(...dcs: number[]): Int16Array {
  const band = new Int16Array(64 * COMPONENT.blocksPerLineForMcu);
  dcs.forEach((dc, block) => (band[64 * block] = dc));
  return band;
}

describe("the decoded lines of a component", () => {
  it("writes each visible block of a band at its place, and counts the lines written", () => {
    const lines = ComponentLines.plane(COMPONENT);
    lines.writeBand(bandOf(8, 16, 99), 0, 1, COMPONENT, STEP_ONE, createIslowInverseDct());
    expect(lines.width).toBe(16);
    expect(lines.written).toBe(8);
    const row7 = lines.lines.subarray(lines.offsetOf(7), lines.offsetOf(7) + 16);
    // The third block of the band lies in the MCU padding: never written.
    expect([...row7]).toEqual([...Array.from({ length: 8 }, () => 129), ...Array.from({ length: 8 }, () => 130)]);
  });

  it("skips the block rows below the picture", () => {
    const lines = ComponentLines.plane(COMPONENT);
    lines.writeBand(bandOf(8), 2, 1, COMPONENT, STEP_ONE, createIslowInverseDct());
    expect(lines.written).toBe(0);
  });

  it("keeps only its capacity of lines in a ring: line 8 lands where line 0 was", () => {
    const lines = ComponentLines.ring(COMPONENT, 8);
    lines.writeBand(bandOf(8, 8), 0, 1, COMPONENT, STEP_ONE, createIslowInverseDct());
    lines.writeBand(bandOf(16, 16), 1, 1, COMPONENT, STEP_ONE, createIslowInverseDct());
    expect(lines.written).toBe(16);
    expect(lines.offsetOf(8)).toBe(lines.offsetOf(0));
    expect(lines.lines[lines.offsetOf(8)]).toBe(130);
  });
});
