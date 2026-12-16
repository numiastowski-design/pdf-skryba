/** The condition of the family « signature block » (`./signature-block.ts`), on the measures of 08-tbs page 5 (its first
 *  block) and on the rules that must make no block. */
import { describe, expect, it } from "vitest";

import { GRID_SQUARE_PT } from "../pdf-grid-rows";
import type { GridFacts, GridRowFacts, GridRule } from "./index";
import { SIGNATURE_BLOCK } from "./signature-block";

const row = (y: number, ...pieces: [number, number][]): GridRowFacts => ({
  pieces: pieces.map(([left, right]) => ({ left, right })),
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
      { first: 1, last: 6, rowStarts: [2], columnStarts: [340.5] },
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

  it("abstains when a row's pieces do not start on the rules' left edges: the two readings disagree", () => {
    const shifted = row(577.3, [78, 156.6], [380, 403.6]);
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
      { first: 0, last: 2, rowStarts: [1], columnStarts: [340.5] },
    ]);
    const indented = row(543.6, [120, 200]);
    expect(SIGNATURE_BLOCK.tables(facts([signed, named, titles[0]!, indented]))).toEqual([
      { first: 0, last: 2, rowStarts: [1], columnStarts: [340.5] },
    ]);
  });
});
