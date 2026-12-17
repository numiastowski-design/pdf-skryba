import { describe, expect, it } from "vitest";

import { framedZone, isFramedSideBySide, isSideBySideBlocks } from "./side-by-side-blocks";

describe("blocks side by side: the coordinate table's separator crosses a line, the zone's white none", () => {
  // 38-SOP p7 (17/12/2026): the gutter at 289.2 pt, the coordinate table's separator at 252.1 pt.
  const lines = [
    { xMin: 56.7, xMax: 170.2 },
    { xMin: 56.7, xMax: 262.9 },
    { xMin: 56.7, xMax: 232.2 },
    { xMin: 315.5, xMax: 448.9 },
    { xMin: 315.5, xMax: 522.1 },
  ];

  it("38-SOP p7: blocks side by side", () => {
    // FAILS WITH (17/12/2026): Cannot find module './side-by-side-blocks' — the zone was read as a table and its two
    // blocks paired line by line.
    expect(isSideBySideBlocks([289.2], [252.1], lines)).toBe(true);
  });

  it("a table whose separator stands in the white: no family", () => {
    expect(isSideBySideBlocks([289.2], [289.2], lines)).toBe(false);
  });

  it("a text across the zone's own cut, or several cuts: no family", () => {
    expect(isSideBySideBlocks([289.2], [252.1], [...lines, { xMin: 56.7, xMax: 400 }])).toBe(false);
    expect(isSideBySideBlocks([289.2, 400], [252.1], lines)).toBe(false);
  });
});

describe("framed blocks side by side: each side's text inside its own drawn rectangle", () => {
  // 47-GrandSoissons p29 read as shown (17/12/2026): the left frame 56.7-481.9 × 298.7-358.2, the right one
  // 496.1-779.5 × 312.8-355.3, the zone's cut at 494.7.
  const frames = [
    { xLeft: 56.7, xRight: 481.9, yBottom: 298.7, yTop: 358.2 },
    { xLeft: 496.1, xRight: 779.5, yBottom: 312.8, yTop: 355.3 },
  ];
  const texts = [
    { xMin: 59.7, xMax: 293.9, baseline: 346.3 },
    { xMin: 59.7, xMax: 345.0, baseline: 332.2 },
    { xMin: 499.1, xMax: 601.1, baseline: 343.5 },
    { xMin: 499.1, xMax: 643.8, baseline: 329.3 },
  ];

  it("47 p29: two framed blocks", () => {
    // FAILS WITH (17/12/2026): isFramedSideBySide is not a function — the frames' lines were paired across.
    expect(isFramedSideBySide([494.7], frames, texts)).toBe(true);
  });

  it("47 p29: the cut on the right frame's stroke (496.4 pt, the frame opening at 496.1) still parts the frames", () => {
    // FAILS WITH (17/12/2026): expected false to be true — the right frame read as straddling the cut.
    expect(isFramedSideBySide([496.4], frames, texts)).toBe(true);
  });

  it("a text outside the frames, one frame only, or several cuts: no family", () => {
    // Failure value: true.
    expect(isFramedSideBySide([494.7], frames, [...texts, { xMin: 59.7, xMax: 120, baseline: 290 }])).toBe(false);
    expect(isFramedSideBySide([494.7], frames.slice(0, 1), texts)).toBe(false);
    expect(isFramedSideBySide([494.7], [{ xLeft: 56.7, xRight: 779.5, yBottom: 298.7, yTop: 358.2 }], texts)).toBe(
      false,
    );
    expect(isFramedSideBySide([300, 494.7], frames, texts)).toBe(false);
  });
});

describe("framed blocks side by side: the zone stretched to its frames", () => {
  // 47-GrandSoissons p29 read as shown (17/12/2026): the page columns' zone 312.9-354.1 (the right frame's height), the
  // left frame down to 298.7 holding « Produit : … » at 304.
  const frames = [
    { xLeft: 56.7, xRight: 481.9, yBottom: 298.7, yTop: 358.2 },
    { xLeft: 496.1, xRight: 779.5, yBottom: 312.8, yTop: 355.3 },
  ];
  const runs = [
    { x: 59.7, width: 234.2, y: 346.3 },
    { x: 59.7, width: 200, y: 304 },
    { x: 499.1, width: 102, y: 343.5 },
  ];
  const zone = { top: 354.1, bottom: 312.9, cuts: [496.4] };

  it("47 p29: « Produit : … » under the zone joins it", () => {
    // FAILS WITH (17/12/2026): framedZone is not a function — « Produit : … » published under the 1×2 table.
    expect(framedZone(zone, frames, runs)).toEqual({ top: 358.2, bottom: 298.7, cuts: [496.4], blocks: true });
  });

  it("a text of the stretched band outside the frames: no family", () => {
    // Failure value: the stretched zone.
    expect(framedZone(zone, frames, [...runs, { x: 600, width: 50, y: 300 }])).toBeUndefined();
  });
});
