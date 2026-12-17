import { describe, expect, it } from "vitest";

import { STAT_CARDS } from "./stat-cards";

/** dgf-587c284cc386 p1 as measured (17/12/2026): six grey panels, three by two. */
const dgf = {
  rows: 2,
  columns: 3,
  spreadPt: 0.9,
  columnGapPt: 11.2,
  rowGapPt: 11.2,
  textOutsidePanels: 0,
  opensOnNumber: true,
  numberSizeRatio: 2.74,
};

describe("family « stat cards »: panels in a grid, each opening on a large number", () => {
  it("dgf p1: six cards", () => {
    // FAILS WITH (17/12/2026): Cannot find module './stat-cards' — no family: the cards were read line by line
    // across the panels of a row.
    expect(STAT_CARDS.applies(dgf)).toBe(true);
  });

  it("no family: one row, touching panels (the shaded cells of a table), text between the panels", () => {
    // Failure value of each: true.
    expect(STAT_CARDS.applies({ ...dgf, rows: 1 })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, columns: 1 })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, rowGapPt: 1.9 })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, columnGapPt: 5.5 })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, textOutsidePanels: 1 })).toBe(false);
  });

  it("no family: panels of unequal sizes, a panel opening on a word or on a number of body size", () => {
    expect(STAT_CARDS.applies({ ...dgf, spreadPt: 4.4 })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, opensOnNumber: false })).toBe(false);
    expect(STAT_CARDS.applies({ ...dgf, numberSizeRatio: 1.01 })).toBe(false);
  });
});
