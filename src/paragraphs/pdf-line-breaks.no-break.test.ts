/** A line opening on a no-break group (`./no-break-group.ts`): the question « would the next word have fitted? » is
 *  asked of the whole group when the sentence goes on — 14-policing-fr p35, « …reçus des » then « 45 services de police
 *  visés. » (16/12/2026), measured: room 62.7 pt, « 45 » 13.4 pt, « 45 services » 60.8 pt, spare 0.45 em = 5.4 pt. */
import { describe, expect, it } from "vitest";

import type { Line } from "../model";
import { isDeliberateBreak } from "./pdf-line-breaks";

const MARGIN = 561.1;
const line = (text: string, right: number, extra: Partial<Line> = {}): Line => ({
  y: 700,
  fontSize: 12,
  text,
  runs: [{ text, isBold: false }],
  left: 72,
  right,
  firstWordWidth: 13.4,
  maxInnerGap: 0,
  ...extra,
});
const above = line("Au total, 10 767 rapports … Ceux-ci ont été reçus des", 498.3);
const below = line("45 services de police visés.", 218.1, { firstGroupWidth: 60.8 });

describe("isDeliberateBreak — a no-break group that would not have fitted", () => {
  it("🔴 « reçus des » then « 45 services »: the group did not fit, the sentence goes on", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected true to be false — the first word « 45 » alone was asked,
    // 13.4 pt in 62.7 pt of room, and the sentence was cut in two paragraphs.
    expect(isDeliberateBreak(above, below, MARGIN)).toBe(false);
  });

  it("a line above that ends its sentence keeps the first word's question: a real paragraph may open on a number", () => {
    expect(isDeliberateBreak({ ...above, text: "Ceux-ci ont été reçus." }, below, MARGIN)).toBe(true);
  });

  it("a list marker is never a no-break group: « 2. Les services » after « 1. … » keeps its own question", () => {
    const item = line("2. Les services de police", 300, { firstWordWidth: 10, firstGroupWidth: 60.8 });
    expect(isDeliberateBreak(above, item, MARGIN)).toBe(true);
  });

  it("a line set further right than the line above is not its wrap: the first word decides", () => {
    expect(isDeliberateBreak(above, { ...below, left: 90 }, MARGIN)).toBe(true);
  });

  it("without a group, the first word decides as before", () => {
    const { firstGroupWidth: _dropped, ...plain } = below;
    expect(isDeliberateBreak(above, plain, MARGIN)).toBe(true);
  });
});

describe("isDeliberateBreak — a short line above is a deliberate break, whatever follows", () => {
  it("🔴 an address: « CS 10029 » then « 51722 REIMS CEDEX » (47-GrandSoissons p23) stay two lines", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected false to be true — « 51722 REIMS » (60.2 pt) did not fit the
    // 52.8 pt left after « CS 10029 », a line filling 0.45 of its width: the two address lines were joined.
    const street = { ...line("CS 10029", 100.1), left: 56.7 };
    const town = { ...line("51722 REIMS CEDEX", 152.9), left: 56.7, firstWordWidth: 26.9, firstGroupWidth: 60.2 };
    expect(isDeliberateBreak(street, town, 152.9)).toBe(true);
  });
});
