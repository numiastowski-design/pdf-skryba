/**
 * Word sets a roman numbering RIGHT-aligned: « iv. » starts left of « v. », their texts start on one x (10-lpc p7,
 * 17/12/2026: « iv. » at 108.7 pt, « v. » at 111.1 pt, both texts at 128.7 pt). The item after a wider marker then reads
 * « indented », neither outdented nor flush, and was glued under the item before it.
 */
import { describe, expect, it } from "vitest";

import type { Line } from "../extractor/pdf";
import { startsNewItem } from "./pdf-line-breaks";

const itemLine = (marker: string, markerLeft: number, textLeft: number, text: string, y: number): Line => ({
  y,
  fontSize: 11,
  text: `${marker} ${text}`,
  runs: [{ text: `${marker} ${text}`, isBold: false }],
  left: markerLeft,
  right: 400,
  firstWordWidth: 0,
  maxInnerGap: 0,
  lead: { text: marker, nextLeft: textLeft },
});

describe("startsNewItem: a right-aligned marker", () => {
  it("🔴 « v. » after « iv. », both texts at one x, opens an item", () => {
    const iv = itemLine("iv.", 108.7, 128.7, "Specification of Requirements;", 196.7);
    const v = itemLine("v.", 111.1, 128.7, "Arrangements for the receipt and evaluation of Tenders; and", 173.9);
    // FAILS WITH (17/12/2026): AssertionError: expected false to be true
    expect(startsNewItem(iv, v)).toBe(true);
  });

  it("the texts on two different x: no item (the sub-item of a wider level stays a matter for the other rules)", () => {
    const iv = itemLine("iv.", 108.7, 128.7, "Specification of Requirements;", 196.7);
    expect(startsNewItem(iv, itemLine("v.", 111.1, 140.0, "Arrangements", 173.9))).toBe(false);
  });

  it("two markers of different kinds: no item", () => {
    const iv = itemLine("iv.", 108.7, 128.7, "Specification of Requirements;", 196.7);
    expect(startsNewItem(iv, itemLine("•", 111.1, 128.7, "Arrangements", 173.9))).toBe(false);
  });

  it("a marker glued to its text in one run (no lead of its own): unchanged, no item", () => {
    const iv = itemLine("iv.", 108.7, 128.7, "Specification of Requirements;", 196.7);
    const { lead: _lead, ...glued } = itemLine("v.", 111.1, 128.7, "Arrangements", 173.9);
    expect(startsNewItem(iv, glued)).toBe(false);
  });
});
