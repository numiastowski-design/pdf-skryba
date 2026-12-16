/** The condition of the family « pictogram note », on synthetic facts: each measured fact, on its own, can refuse. */
import { describe, expect, it } from "vitest";

import { PICTOGRAM_NOTE, type PictogramNoteFacts } from "./pictogram-note";

/** 06-sshrcs p23 as measured on 16/12/2026: the yellow pictogram, 48.95 x 49.55 pt, and its note of two lines whose top
 *  reaches 0.94 pt above the pictogram's. */
const P23: PictogramNoteFacts = {
  pictureWidth: 48.95,
  pictureHeight: 49.55,
  declaredWidth: 48.95,
  noteLines: 2,
  noteBaselines: 2,
  overshoot: 0.94,
};

describe("pictogram note: the condition", () => {
  it("holds the specimen's facts", () => {
    // FAILS WITH (16/12/2026): Error: Cannot find module './pictogram-note' — no such family yet.
    expect(PICTOGRAM_NOTE.applies(P23)).toBe(true);
  });

  it("refuses a picture larger than a pictogram (the 100 pt picture of a built page, a 107 pt logo)", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, pictureWidth: 100, pictureHeight: 100, declaredWidth: 100 })).toBe(false);
  });

  it("refuses a picture far from square (the 107 x 43 pt banner logo of 40-School p1, at a pictogram's size)", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, pictureWidth: 70, pictureHeight: 28, declaredWidth: 70 })).toBe(false);
  });

  it("refuses a note of more than two lines (the survey callouts of 06-sshrcs, four to six lines)", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, noteLines: 4, noteBaselines: 4 })).toBe(false);
  });

  it("refuses a note that runs past the pictogram's height (06-sshrcs p24: 19.25 pt below)", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, overshoot: 19.25 })).toBe(false);
    expect(PICTOGRAM_NOTE.applies({ ...P23, overshoot: 7.5 })).toBe(false);
  });

  it("abstains when the two readings of the picture's width disagree, or have no second one", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, declaredWidth: 60 })).toBe(false);
    expect(PICTOGRAM_NOTE.applies({ ...P23, declaredWidth: undefined })).toBe(false);
  });

  it("abstains when the two readings of the note's lines disagree", () => {
    expect(PICTOGRAM_NOTE.applies({ ...P23, noteLines: 2, noteBaselines: 3 })).toBe(false);
  });
});
