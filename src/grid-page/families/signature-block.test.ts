/** The condition of the family « signature block » (`./signature-block.ts`), on the measures of 08-tbs page 5 (its first
 *  block) and on the rules that must make no block. */
import { describe, expect, it } from "vitest";

import { GRID_SQUARE_PT } from "../pdf-grid-rows";
import type { GridFacts, GridRowFacts, GridRule } from "./index";
import { SIGNATURE_BLOCK } from "./signature-block";

const row = (y: number, ...pieces: [number, number][]): GridRowFacts => ({
  pieces: pieces.map(([left, right]) => ({ left, right, underscores: 0 })),
  y,
  size: 12,
  firstWordWidth: 30,
});

/** 08-tbs page 5, its first block, as measured (16/12/2026). */
const heading = row(713.9, [78, 171.6]);
const signed = row(627.8, [78, 168.7], [340.3, 509.9]);
const named = row(577.3, [78, 156.6], [340.3, 363.9]);
const titles = [row(560.5, [78, 499.7]), row(543.6, [78, 146.2]), row(526.8, [78, 474.1]), row(509.8, [78, 259.7])];
const nextSigned = row(425.7, [78, 168.7], [340.3, 509.9]);
const lines: GridRule[] = [
  { y: 609, left: 78, right: 269.3 },
  { y: 609, left: 340.5, right: 531.8 },
];

const facts = (rows: readonly GridRowFacts[], rules: readonly GridRule[] = lines): GridFacts => ({
  rows,
  square: GRID_SQUARE_PT,
  textRight: 522.1,
  rules,
});

describe("signature block: two short rules side by side between two rows of two pieces standing on their edges", () => {
  it("reads the rows above and under the rules and the title lines under them as one table of two columns", () => {
    // FAILS WITH (16/12/2026): Cannot find module './signature-block' — no such family yet.
    expect(SIGNATURE_BLOCK.tables(facts([heading, signed, named, ...titles, nextSigned]))).toEqual([
      { first: 1, last: 6, rowStarts: [2], columnStarts: [340.5], ruleRows: [] },
    ]);
  });

  it("a single rule (a footnote separator) makes no block", () => {
    expect(SIGNATURE_BLOCK.tables(facts([signed, named], [lines[0]!]))).toEqual([]);
  });

  it("a rule pair right under a line of text (two underlines, 0.14 em under it) makes no block", () => {
    const underlined = row(610.7, [78, 269.3], [340.5, 531.8]);
    expect(SIGNATURE_BLOCK.tables(facts([underlined, named]))).toEqual([]);
  });

  it("rules that touch (the cell borders of a table, joined into one) make no block", () => {
    const touching: GridRule[] = [
      { y: 609, left: 78, right: 340.5 },
      { y: 609, left: 340.5, right: 531.8 },
    ];
    expect(SIGNATURE_BLOCK.tables(facts([signed, named], touching))).toEqual([]);
  });

  it("short marks (tick marks, check boxes, crop marks) make no block", () => {
    const ticks: GridRule[] = [
      { y: 609, left: 78, right: 90 },
      { y: 609, left: 340.5, right: 352 },
    ];
    expect(SIGNATURE_BLOCK.tables(facts([signed, named], ticks))).toEqual([]);
  });

  it("a third rule at the same height makes no block: two columns only", () => {
    const three = [...lines, { y: 609, left: 560, right: 600 }];
    expect(SIGNATURE_BLOCK.tables(facts([signed, named], three))).toEqual([]);
  });

  it("abstains when a row's pieces do not stand on their lines: the two readings disagree", () => {
    // The second piece must start within the right line's reach (since the typed lines, 16/12/2026: « Date » stands
    // 36 pt into its line); 540 is past the line's end, 531.8.
    const shifted = row(577.3, [78, 156.6], [540, 563.6]);
    expect(SIGNATURE_BLOCK.tables(facts([signed, shifted]))).toEqual([]);
    const lone = row(577.3, [78, 156.6]);
    expect(SIGNATURE_BLOCK.tables(facts([signed, lone]))).toEqual([]);
  });

  it("abstains when the row under the rules stands too far below them", () => {
    const far = row(560, [78, 156.6], [340.3, 363.9]);
    expect(SIGNATURE_BLOCK.tables(facts([signed, far]))).toEqual([]);
  });

  it("ends the block at the white before the next block, and at a line that starts on neither edge", () => {
    expect(SIGNATURE_BLOCK.tables(facts([signed, named, titles[0]!, nextSigned]))).toEqual([
      { first: 0, last: 2, rowStarts: [1], columnStarts: [340.5], ruleRows: [] },
    ]);
    const indented = row(543.6, [120, 200]);
    expect(SIGNATURE_BLOCK.tables(facts([signed, named, titles[0]!, indented]))).toEqual([
      { first: 0, last: 2, rowStarts: [1], columnStarts: [340.5], ruleRows: [] },
    ]);
  });
});

/** 10-pcoopen page 4, its first block, as measured (16/12/2026): the signature lines are typed underscores. */
const typed = (y: number, ...runs: [number, number, number][]): GridRowFacts => ({
  pieces: runs.map(([left, right, underscores]) => ({ left, right, underscores })),
  y,
  size: 10,
  firstWordWidth: 30,
});
const at10 = (y: number, ...pieces: [number, number][]): GridRowFacts => ({ ...row(y, ...pieces), size: 10 });
const approvals = at10(707.6, [78, 155.6]);
const originally = at10(665.5, [78, 150.4]);
const underscores = typed(641.1, [78, 331.7, 51], [366.1, 490.4, 25]);
const signer = at10(628.9, [78, 158.2], [402.1, 421.7]);
const offices = [
  at10(616.7, [78, 152.1]),
  at10(604.4, [78, 336.2]),
  at10(592.3, [78, 185.1]),
  at10(580.1, [78, 156.6]),
];
const nextOriginally = at10(555.6, [78, 150.4]);
const typedFacts = (rows: readonly GridRowFacts[]): GridFacts => ({
  rows,
  square: GRID_SQUARE_PT,
  textRight: 490.4,
  rules: [],
});

describe("signature block, typed: a row of two runs of underscores is the same evidence as two drawn rules", () => {
  it("reads « Original signed by », the underscores, the signer and « Date », the title lines, as one table", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected [] to deeply equal [ { first: 1, last: 7, …(3) } ] — only
    // drawn rules were read.
    expect(
      SIGNATURE_BLOCK.tables(typedFacts([approvals, originally, underscores, signer, ...offices, nextOriginally])),
    ).toEqual([{ first: 1, last: 7, rowStarts: [2], columnStarts: [366.1], ruleRows: [2] }]);
  });

  it("short runs of underscores (the empty cells of a table, 4 of them) make no block", () => {
    const short = typed(641.1, [78, 100, 4], [366.1, 390, 4]);
    expect(SIGNATURE_BLOCK.tables(typedFacts([originally, short, signer]))).toEqual([]);
  });

  it("a run beside a word (a form's « Name: ______ ») is no signature line", () => {
    const labelled = typed(641.1, [78, 331.7, 0], [366.1, 490.4, 25]);
    expect(SIGNATURE_BLOCK.tables(typedFacts([originally, labelled, signer]))).toEqual([]);
  });

  it("abstains when « Date » stands outside the right line's reach", () => {
    const astray = at10(628.9, [78, 158.2], [500, 520]);
    expect(SIGNATURE_BLOCK.tables(typedFacts([originally, underscores, astray]))).toEqual([]);
  });
});

/** 19-pmogo page 5, its first block, as measured (16/12/2026): typed lines with no row above them in the block. */
const heading19 = at10(690.5, [72, 165.7]);
const typed19 = typed(611.7, [72, 325.7, 51], [360.1, 484.4, 25]);
const signer19 = at10(599.5, [72, 133.9], [360.1, 379.7]);
const titles19 = [at10(587.4, [72, 310]), at10(575.1, [72, 194.5]), at10(562.9, [72, 293.2])];
const next19 = typed(489.7, [72, 325.7, 51], [360.1, 484.4, 25]);

describe("signature block, nothing above the lines: the block opens at its lines", () => {
  it("reads the lines, the signer and « Date », the title lines as a table of one row (the row above is 7.9 em away)", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected [] to deeply equal [ { first: 1, last: 5, …(3) } ] — a block
    // needed a row above its lines.
    expect(SIGNATURE_BLOCK.tables(typedFacts([heading19, typed19, signer19, ...titles19, next19]))).toEqual([
      { first: 1, last: 5, rowStarts: [], columnStarts: [360.1], ruleRows: [1] },
    ]);
  });

  it("still abstains when a row stands in reach above the lines but not on them", () => {
    const astrayAbove = at10(630, [200, 300]);
    expect(SIGNATURE_BLOCK.tables(typedFacts([astrayAbove, typed19, signer19]))).toEqual([]);
  });
});
