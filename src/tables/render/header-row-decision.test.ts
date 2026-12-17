import { describe, expect, it } from "vitest";

import { BLACK_OR_MIXED, type HeaderFacts, type RowWeight } from "../detect/header-row";
import { headerRowsOf } from "./header-row-decision";

const regular = (count: number): RowWeight => ({ bold: 0, normal: count, unknown: 0 });
const bold = (count: number): RowWeight => ({ bold: count, normal: 0, unknown: 0 });
const facts = (fills: string[], weights: RowWeight[], colours?: string[][]): HeaderFacts => ({
  fills,
  weights,
  colours: colours ?? fills.map(() => [BLACK_OR_MIXED]),
});
/** A grid of cells, each written as its text ("" an empty cell). */
const grid = (...rows: string[][]): { text: string }[][][] =>
  rows.map((row) => row.map((text) => (text ? [{ text }] : [])));

const body = grid(["a", "b"], ["c", "d"], ["e", "f"]);

describe("headerRowsOf: the first row is a header only when the page marks it", () => {
  it("a first row in regular weight on the body's fill, its first cell written: no header (25-13-nsi p7, 16/12/2026)", () => {
    // FAILS WITH (16/12/2026): expected 1 to be +0 // Object.is equality — every first row was a header.
    expect(headerRowsOf(undefined, facts(["none", "none", "none"], [regular(3), regular(5), regular(4)]), body)).toBe(
      0,
    );
  });

  it("a table of ONE row has no header: a header heads rows below it (25-13-nsi p6, 16/12/2026)", () => {
    // FAILS WITH (16/12/2026): expected 1 to be +0 // Object.is equality
    expect(headerRowsOf(undefined, facts(["none"], [bold(3)]), grid(["a", "b"]))).toBe(0);
  });

  it("a bold first row over a regular body is a header", () => {
    // Expected 1; the failure value is 0.
    expect(headerRowsOf(undefined, facts(["none", "none", "none"], [bold(3), regular(5), regular(4)]), body)).toBe(1);
  });

  it("a first row filled in a colour no body row has is a header, bold or not", () => {
    expect(
      headerRowsOf(undefined, facts(["#d9d9d9", "none", "none"], [regular(3), regular(5), regular(4)]), body),
    ).toBe(1);
  });

  it("a first row filled like a body row (banded rows) is no header by its fill", () => {
    // FAILS WITH (16/12/2026): expected 1 to be +0 // Object.is equality
    expect(
      headerRowsOf(undefined, facts(["#d9d9d9", "none", "#d9d9d9"], [regular(3), regular(5), regular(4)]), body),
    ).toBe(0);
  });

  it("a table bold through and through cannot set its header apart by weight: it abstains (16-2024-12 p8, 16/12/2026)", () => {
    // Expected 1 (the reading of old); the failure value is 0, which a first draft gave and took 16-2024-12 p8's header.
    expect(headerRowsOf(undefined, facts(["none", "none", "none"], [bold(3), bold(5), bold(4)]), body)).toBe(1);
  });

  it("a first row in a colour no body word has is a header (19-pmogo p12, a blue header, 16/12/2026)", () => {
    const colours = [["#1f497d"], [BLACK_OR_MIXED], [BLACK_OR_MIXED]];
    // Expected 1; the failure value is 0, no fill and no bold marking it.
    expect(
      headerRowsOf(undefined, facts(["none", "none", "none"], [regular(3), regular(5), regular(4)], colours), body),
    ).toBe(1);
  });

  it("the header block a merge ties is judged whole: an empty first strip over a bold row (55-PA p12, 16/12/2026)", () => {
    const merge = { cells: [{ row: 0, col: 0, colspan: 1, rowspan: 2 }], ownerAt: [] };
    const weights = [{ bold: 0, normal: 0, unknown: 0 }, bold(5), regular(4)];
    // Expected 2; the failure value is 0, which a first draft gave, reading the empty first row alone.
    expect(
      headerRowsOf(merge, facts(["#f0f0f0", "#f0f0f0", "#f0f0f0"], weights), grid(["", ""], ["a", "b"], ["c", "d"])),
    ).toBe(2);
  });

  it("a first-row merge spanning every row ties no block: the first row alone is judged (38-SOP p8, 16/12/2026)", () => {
    const merge = { cells: [{ row: 0, col: 0, colspan: 1, rowspan: 3 }], ownerAt: [] };
    // FAILS WITH (16/12/2026): expected 3 to be 1 // Object.is equality — every row a header.
    expect(headerRowsOf(merge, facts(["#d2a7e1", "#f4e9f7", "#f4e9f7"], [bold(3), regular(5), regular(4)]), body)).toBe(
      1,
    );
  });

  it("a first row drawn stroked throughout, the fake bold of a font without one, is a header (10-lpc p45, 16/12/2026)", () => {
    const stroked = (text: string): { text: string; isStroked: boolean }[] => [{ text, isStroked: true }];
    const cells = [
      [stroked("Meeting/report"), stroked("Content")],
      ...grid(["Project set-up", "Project scope"], ["Meeting", "Monthly"]),
    ];
    // FAILS WITH (16/12/2026): expected +0 to be 1 // Object.is equality
    expect(headerRowsOf(undefined, facts(["none", "none", "none"], [regular(2), regular(4), regular(2)]), cells)).toBe(
      1,
    );
  });

  it("an empty corner over labelled rows and columns is a header (crosstab, 14-policing p59, 16/12/2026)", () => {
    const crosstab = grid(["", "<12", "12-17"], ["Noires", "1,2 %", "8,1 %"], ["Blanches", "0,1 %", "5,2 %"]);
    // Expected 1 (the reading of old, kept by the corner); the failure value is 0, no fill and no bold marking it.
    expect(
      headerRowsOf(undefined, facts(["none", "none", "none"], [regular(2), regular(3), regular(3)]), crosstab),
    ).toBe(1);
  });

  it("an empty first cell beside ONE written cell is a continued row, not a corner (07-moj p12, p14, 17/12/2026)", () => {
    // A table of two columns continued from the previous page: its first row's label cell is empty, its text cell holds
    // the end of the row above. One column label over a column of row labels heads nothing a crosstab would.
    const continued = grid(
      ["", "It may be that there are researchers"],
      ["Data protection training", "It is important for us"],
    );
    // FAILS WITH (17/12/2026): expected 1 to be +0 // Object.is equality — the corner reading marked the continued row.
    expect(headerRowsOf(undefined, facts(["none", "none"], [regular(6), regular(9)]), continued)).toBe(0);
  });

  it("a first row whose weight is unknown abstains: the reading of old, a header", () => {
    const unknown: RowWeight = { bold: 0, normal: 0, unknown: 3 };
    expect(headerRowsOf(undefined, facts(["none", "none", "none"], [unknown, regular(5), regular(4)]), body)).toBe(1);
  });

  it("no facts (a grid read without the page): the reading of old, a header", () => {
    expect(headerRowsOf(undefined, undefined, body)).toBe(1);
  });

  it("a marked header keeps the height its merges read", () => {
    const merge = {
      cells: [
        { row: 0, col: 0, colspan: 1, rowspan: 2 },
        { row: 0, col: 1, colspan: 1, rowspan: 1 },
      ],
      ownerAt: [],
    };
    expect(
      headerRowsOf(
        merge,
        facts(["#d9d9d9", "#d9d9d9", "none"], [bold(2), bold(1), regular(4)]),
        grid(["a", "b"], ["", "c"], ["e", "f"]),
      ),
    ).toBe(2);
  });
});
