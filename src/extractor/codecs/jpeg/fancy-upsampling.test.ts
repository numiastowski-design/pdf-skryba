/** The optional "fancy" upsampling of a component subsampled by two (libjpeg-turbo's `h2v1_fancy_upsample` and
 *  `h2v2_fancy_upsample`, jdsample.c), off by default: a triangle filter, 3/4 of the nearer sample and 1/4 of the
 *  farther, with libjpeg's alternating rounding. Values worked by hand from those formulas. */
import { describe, expect, it } from "vitest";

import { upsampleH2 } from "./fancy-upsampling";

describe("the fancy upsampling of a component", () => {
  it("doubles a line horizontally: the edges kept, the inside 3/4 nearer + 1/4 farther (h2v1)", () => {
    const out = new Uint8Array(6);
    upsampleH2(Uint8Array.from([0, 100, 200]), 0, undefined, 0, 3, out, 6);
    // 0; (3*0 + 100 + 2) >> 2 = 25; (3*100 + 0 + 1) >> 2 = 75; (3*100 + 200 + 2) >> 2 = 125;
    // (3*200 + 100 + 1) >> 2 = 175; 200.
    expect([...out]).toEqual([0, 25, 75, 125, 175, 200]);
  });

  it("blends the nearer neighbour line in when doubling vertically too (h2v2)", () => {
    const out = new Uint8Array(4);
    const lines = Uint8Array.from([100, 100, 0, 0]);
    upsampleH2(lines, 0, lines, 2, 2, out, 4);
    // Column sums 3*100 + 0 = 300 each: (300*4 + 8) >> 4 = 75; (300*3 + 300 + 7) >> 4 = 75; ...; (300*4 + 7) >> 4 = 75.
    expect([...out]).toEqual([75, 75, 75, 75]);
  });

  it("writes only the output width asked for", () => {
    const out = new Uint8Array(5).fill(9);
    upsampleH2(Uint8Array.from([0, 100, 200]), 0, undefined, 0, 3, out, 5);
    expect([...out]).toEqual([0, 25, 75, 125, 175]);
  });
});
