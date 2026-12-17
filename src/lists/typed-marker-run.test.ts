import { describe, expect, it } from "vitest";

import { findTypedMarkerRuns, readTypedLead, type TypedBlockLine, type TypedLead } from "./typed-marker-run";

const line = (text: string, left = 58, lead?: string): TypedBlockLine => ({
  text,
  left,
  ...(lead === undefined ? {} : { lead: { text: lead } }),
});
const notContents = (): boolean => false;
const typedOf = (lines: TypedBlockLine[]): { typed?: TypedLead } => {
  const typed = readTypedLead(lines, notContents);
  return typed === undefined ? {} : { typed };
};

describe("readTypedLead", () => {
  it("a bullet or a number glued in its first run, then a blank", () => {
    expect(readTypedLead([line("• Review coverage")], notContents)?.glyph).toBe("•");
    expect(readTypedLead([line("2. Summarize", 58, "2. Summarize")], notContents)?.value).toBe(2);
  });

  it("no typed marker: a marker run of its own (the simple run's), no blank, a letter, a contents entry", () => {
    expect(readTypedLead([line("• Review", 58, "•")], notContents)).toBeUndefined();
    expect(readTypedLead([line("1. Review", 58, "1.")], notContents)).toBeUndefined();
    expect(readTypedLead([line("•Review")], notContents)).toBeUndefined();
    expect(readTypedLead([line("x Review")], notContents)).toBeUndefined();
    expect(readTypedLead([line("1. Introduction ....... 3")], () => true)).toBeUndefined();
  });
});

describe("findTypedMarkerRuns", () => {
  it("consecutive typed bullets at one x: one run", () => {
    const blocks = [{}, typedOf([line("• one")]), typedOf([line("• two")]), {}];
    expect(findTypedMarkerRuns(blocks)).toEqual([{ start: 1, end: 2, isOrdered: false }]);
  });

  it("numbers that follow: an ordered run; a gap in the numbers: none", () => {
    expect(findTypedMarkerRuns([typedOf([line("1. a")]), typedOf([line("2. b")])])).toEqual([
      { start: 0, end: 1, isOrdered: true },
    ]);
    expect(findTypedMarkerRuns([typedOf([line("1. a")]), typedOf([line("3. b")])])).toEqual([]);
  });

  it("wrapped lines flush at the marker, or all on one hanging x: a run; on two x: abstain", () => {
    const flush = [typedOf([line("• a"), line("wrap", 58)]), typedOf([line("• b"), line("wrap", 58.4)])];
    expect(findTypedMarkerRuns(flush)).toHaveLength(1);
    const twoEdges = [typedOf([line("• a"), line("wrap", 58)]), typedOf([line("• b"), line("wrap", 66)])];
    // Failure value: a run of two items, which the one-edge rule refuses.
    expect(findTypedMarkerRuns(twoEdges)).toEqual([]);
    const leftOfMarker = [typedOf([line("• a"), line("wrap", 40)]), typedOf([line("• b"), line("wrap", 40)])];
    expect(findTypedMarkerRuns(leftOfMarker)).toEqual([]);
  });

  it("a lone item, two glyphs, two marker x, the glyph twice in an item: no run", () => {
    expect(findTypedMarkerRuns([typedOf([line("• a")])])).toEqual([]);
    expect(findTypedMarkerRuns([typedOf([line("• a")]), typedOf([line("▪ b")])])).toEqual([]);
    expect(findTypedMarkerRuns([typedOf([line("• a")]), typedOf([line("• b", 70)])])).toEqual([]);
    expect(findTypedMarkerRuns([typedOf([line("• a • c")]), typedOf([line("• b")])])).toEqual([]);
  });
});

describe("dashed items typed in their text (family `./dashed-items.ts`, 17/12/2026)", () => {
  it("« - » or « – » glued in the run or set a space from its text; never before a number, never « − »", () => {
    // FAILS WITH (17/12/2026): « expected undefined to be '-' // Object.is equality », the dash refused by the typed run.
    expect(readTypedLead([line("- sur la Courbe")], notContents)?.glyph).toBe("-");
    expect(readTypedLead([line("- soit par courrier", 73.7, "-")], notContents)?.glyph).toBe("-");
    expect(readTypedLead([line("– une autre")], notContents)?.glyph).toBe("–");
    expect(readTypedLead([line("- 5 % de plus")], notContents)).toBeUndefined();
    expect(readTypedLead([line("−  Formules")], notContents)).toBeUndefined();
    expect(readTypedLead([line("-30-")], notContents)).toBeUndefined();
  });

  it("two dashed items at one x: one run; a lone dash only when it repeats a run of the segment (47 p8)", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: +0, …(1) }, …(1) ] ».
    const dashed = (text: string, wrap?: number): { typed?: TypedLead } =>
      typedOf([line(text, 56.7), ...(wrap === undefined ? [] : [line("suite", wrap)])]);
    const blocks = [dashed("- la production", 64.1), {}, dashed("- que l'autorisation", 64.1), dashed("- qu'il", 64.1)];
    expect(findTypedMarkerRuns(blocks)).toEqual([
      { start: 0, end: 0, isOrdered: false },
      { start: 2, end: 3, isOrdered: false },
    ]);
    expect(findTypedMarkerRuns([dashed("- alone", 64.1), {}])).toEqual([]);
    expect(findTypedMarkerRuns([dashed("- other wrap", 80), {}, dashed("- a", 64.1), dashed("- b", 64.1)])).toEqual([
      { start: 2, end: 3, isOrdered: false },
    ]);
  });
});

describe("typed runs share the loose hanging indent (17/12/2026)", () => {
  it("47-GrandSoissons p14: wrapped lines at 64.1 and 65.2 pt at 10 pt are one wrap edge", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: 1, …(1) } ] ».
    const at = (text: string, wrap: number): { typed?: TypedLead } =>
      typedOf([
        { text, left: 56.7, fontSize: 10 },
        { text: "suite", left: wrap, fontSize: 10 },
      ]);
    expect(findTypedMarkerRuns([at("- la sincérité", 65.2), at("- qu'il a une", 64.1)])).toEqual([
      { start: 0, end: 1, isOrdered: false },
    ]);
    expect(findTypedMarkerRuns([at("- la sincérité", 72), at("- qu'il a une", 64.1)])).toEqual([]);
  });
});
