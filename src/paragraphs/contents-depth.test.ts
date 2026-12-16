import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { ListCandidate } from "../lists";
import { nestContentsByDepth } from "./contents-depth";

const entry = (text: string, left: number): { block: IRBlock; candidate: ListCandidate } => ({
  block: { kind: "paragraph", inlines: [{ text }] },
  candidate: { isIndented: false, marker: undefined, left },
});

/** Each paragraph as « depth text », depth counted in nested lists. */
const outline = (blocks: readonly IRBlock[], depth = 0): string[] =>
  blocks.flatMap((block) => {
    if (block.kind === "paragraph") return [`${String(depth)} ${block.inlines.map((inline) => inline.text).join("")}`];
    if (block.kind === "list") return block.items.flatMap((item) => outline(item, depth + 1));
    return [];
  });

const nest = (entries: readonly { block: IRBlock; candidate: ListCandidate }[]) => {
  const out = nestContentsByDepth(
    entries.map((one) => one.block),
    entries.map((one) => one.candidate),
  );
  expect(out.candidates).toHaveLength(out.blocks.length);
  return outline(out.blocks);
};

const dots = " .............. ";

describe("nestContentsByDepth: a table of contents steps right by level (owner, 16/12/2026)", () => {
  it("🔴 nests each deeper entry under the one before it when indent and number agree", () => {
    // FAILS WITH (16/12/2026, before the family): every entry at depth 0, « 1 4.1 Report Type … » read « 0 4.1 … ».
    expect(
      nest([
        entry(`Section 4: Analysis${dots}42`, 72),
        entry(`4.1 Report Type${dots}43`, 84),
        entry(`4.3 Reporting Officer${dots}46`, 84),
        entry(`4.3.1 Length of Service${dots}46`, 96),
        entry(`4.3.2 Rank${dots}47`, 96),
        entry(`4.4 Attire${dots}49`, 84),
        entry(`Section 5: Other${dots}67`, 72),
      ]),
    ).toEqual([
      `0 Section 4: Analysis${dots}42`,
      `1 4.1 Report Type${dots}43`,
      `1 4.3 Reporting Officer${dots}46`,
      `2 4.3.1 Length of Service${dots}46`,
      `2 4.3.2 Rank${dots}47`,
      `1 4.4 Attire${dots}49`,
      `0 Section 5: Other${dots}67`,
    ]);
  });

  it("🔴 an entry whose parent is on the page before takes the first bullet level (owner, 16/12/2026)", () => {
    // FAILS WITH (16/12/2026): « 0 3.1.5 Oversight … 40 ».
    expect(
      nest([
        entry(`3.1.5 Oversight${dots}40`, 96),
        entry(`Section 4: Analysis${dots}42`, 72),
        entry(`4.1 Report Type${dots}43`, 84),
      ]),
    ).toEqual([`1 3.1.5 Oversight${dots}40`, `0 Section 4: Analysis${dots}42`, `1 4.1 Report Type${dots}43`]);
  });

  it("🔴 orphans side by side stay siblings at the first bullet level", () => {
    // FAILS WITH (16/12/2026, 01-use_of_force p5): « 2 5.3.5 Aerosol … » nested under the orphan 5.3.4.
    expect(
      nest([
        entry(`5.3.4 Physical Force${dots}74`, 96),
        entry(`5.3.5 Aerosol${dots}74`, 96),
        entry(`Section 6: Summary${dots}75`, 72),
        entry(`6.1 Findings${dots}76`, 84),
      ]),
    ).toEqual([
      `1 5.3.4 Physical Force${dots}74`,
      `1 5.3.5 Aerosol${dots}74`,
      `0 Section 6: Summary${dots}75`,
      `1 6.1 Findings${dots}76`,
    ]);
  });

  it("🔴 after a deep orphan, a shallower entry climbs back to its own level", () => {
    // FAILS WITH (16/12/2026, review): « 2 4.3.3 B » nested under the orphan 4.3.2.1, deeper than its elder.
    expect(
      nest([
        entry(`4.3.2.1 A${dots}1`, 108),
        entry(`4.3.3 B${dots}2`, 96),
        entry(`4.4 C${dots}3`, 84),
        entry(`Section 5: D${dots}4`, 72),
      ]),
    ).toEqual([`1 4.3.2.1 A${dots}1`, `1 4.3.3 B${dots}2`, `1 4.4 C${dots}3`, `0 Section 5: D${dots}4`]);
    // FAILS WITH (16/12/2026, review): « 2 3.1.6 C », nested under 3.1.5.1.
    expect(
      nest([
        entry(`3.1.5 A${dots}1`, 96),
        entry(`3.1.5.1 B${dots}2`, 108),
        entry(`3.1.6 C${dots}3`, 96),
        entry(`3.2 D${dots}4`, 84),
        entry(`Section 4: E${dots}5`, 72),
      ]),
    ).toEqual([
      `1 3.1.5 A${dots}1`,
      `2 3.1.5.1 B${dots}2`,
      `1 3.1.6 C${dots}3`,
      `1 3.2 D${dots}4`,
      `0 Section 4: E${dots}5`,
    ]);
  });

  it("🔴 an edge takes the level of the group it was gathered in", () => {
    // FAILS WITH (16/12/2026, review): 73.9 gathered with 72 but read level 1 with 75.2, the run abstained.
    expect(
      nest([entry(`Section 1: A${dots}1`, 72), entry(`Section 2: B${dots}2`, 73.9), entry(`2.1 C${dots}3`, 75.2)]),
    ).toEqual([`0 Section 1: A${dots}1`, `0 Section 2: B${dots}2`, `1 2.1 C${dots}3`]);
  });

  it("🔴 a numbered entry so long that two leader dots are left stays in the run", () => {
    // FAILS WITH (16/12/2026, 01-use_of_force p5, « 7.2 Appendix B … .. 81 »): the run cut, 7.3 and 7.4 left flat.
    expect(
      nest([
        entry(`Section 7: Appendices${dots}78`, 72),
        entry("7.2 Appendix B: Summary of the Principles .. 81", 84),
        entry(`7.3 Appendix C${dots}84`, 84),
      ]),
    ).toEqual([
      `0 Section 7: Appendices${dots}78`,
      "1 7.2 Appendix B: Summary of the Principles .. 81",
      `1 7.3 Appendix C${dots}84`,
    ]);
  });

  it("an unnumbered entry on the shallowest edge stays a paragraph among nested ones", () => {
    expect(
      nest([
        entry(`Executive Summary${dots}3`, 72),
        entry(`Section 1: Overview${dots}6`, 72),
        entry(`1.1 Background${dots}7`, 84),
      ]),
    ).toEqual([`0 Executive Summary${dots}3`, `0 Section 1: Overview${dots}6`, `1 1.1 Background${dots}7`]);
  });

  it("abstains when the number and the indent disagree", () => {
    const flat = [
      entry(`Section 4: Analysis${dots}42`, 72),
      entry(`4.1 Report Type${dots}43`, 84),
      entry(`4.3.1 Length of Service${dots}46`, 84),
    ];
    expect(nest(flat)).toEqual(
      flat.map(({ block }) => `0 ${(block as { inlines: { text: string }[] }).inlines[0]!.text}`),
    );
  });

  it("abstains when an unnumbered entry stands deeper than the shallowest edge", () => {
    const flat = [
      entry(`Section 4: Analysis${dots}42`, 72),
      entry(`Report Type${dots}43`, 84),
      entry(`4.2 Team Type${dots}45`, 84),
    ];
    expect(nest(flat).every((line) => line.startsWith("0 "))).toBe(true);
  });

  it("leaves fewer than three entries, and lines without leader dots, as they are", () => {
    expect(nest([entry(`Section 4: Analysis${dots}42`, 72), entry(`4.1 Report Type${dots}43`, 84)])).toEqual([
      `0 Section 4: Analysis${dots}42`,
      `0 4.1 Report Type${dots}43`,
    ]);
    expect(nest([entry("Section 4: Analysis", 72), entry("4.1 Report Type", 84), entry("4.1.1 Rank", 96)])).toEqual([
      "0 Section 4: Analysis",
      "0 4.1 Report Type",
      "0 4.1.1 Rank",
    ]);
  });
});
