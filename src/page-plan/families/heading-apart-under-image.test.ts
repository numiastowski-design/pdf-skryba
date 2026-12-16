/** The condition of the caption family « heading apart under an image », on synthetic facts: each fact can refuse. */
import { describe, expect, it } from "vitest";

import type { CaptionFacts } from "./index";
import { HEADING_APART_UNDER_IMAGE } from "./heading-apart-under-image";

/** 06-sshrcs p42 as measured on 16/12/2026: « New in 2023-24 », 12.96 pt on an 11 pt body, read as a heading, its top
 *  11.41 pt under the pictogram (0.88 of its size). */
const P42: CaptionFacts = {
  lines: 1,
  strong: true,
  sameFaceLinesElsewhere: 0,
  gapSizes: 0.88,
  aboveBody: true,
  readAsHeading: true,
};

describe("heading apart under an image: the condition", () => {
  it("holds the specimen's facts, and the closest of the five (p49, 6.82 pt: 0.53 of its size)", () => {
    // FAILS WITH (16/12/2026): Error: Cannot find module './heading-apart-under-image' — no such family yet.
    expect(HEADING_APART_UNDER_IMAGE.applies(P42)).toBe(true);
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, gapSizes: 0.53 })).toBe(true);
  });

  it("keeps a caption that stands right under its image (06-sshrcs p8: 0.5 pt into it; sd-2479793 p1: 2 pt, 0.25 size)", () => {
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, gapSizes: -0.05 })).toBe(false);
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, gapSizes: 0.25 })).toBe(false);
  });

  it("keeps today's caption when the two readings of a heading disagree", () => {
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, aboveBody: false })).toBe(false);
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, readAsHeading: false })).toBe(false);
  });

  it("keeps a caption of more than one line", () => {
    expect(HEADING_APART_UNDER_IMAGE.applies({ ...P42, lines: 2 })).toBe(false);
  });
});
