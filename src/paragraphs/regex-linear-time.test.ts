/**
 * Hostile input for the lowercase-opening test of `changesSize` (`./pdf-line-breaks.ts#OPENS_LOWERCASE`), quadratic
 * until the review of 12/12/2026: two overlapping blank loops backtracked against each other when no lowercase letter
 * followed. Measured before the fix: 40 000 blanks then « A », 703 ms; 120 000 blanks, several seconds. The bound is
 * that of `letter-spacing/regex-linear-time.test.ts` (2 000 ms, its two populations written there).
 */
import { describe, expect, it } from "vitest";

import type { Line } from "../model";
import { nestContentsByDepth } from "./contents-depth";
import { changesSize } from "./pdf-line-breaks";

const LIMIT_MS = 2_000;
const line = (text: string, fontSize: number, endFontSize: number): Line => ({
  y: 0,
  fontSize,
  endFontSize,
  text,
  runs: [],
  left: 0,
  right: 100,
  firstWordWidth: 0,
  maxInnerGap: 0,
});

describe("changesSize — a line opening with a long blank, no lowercase letter after", () => {
  it("decides in linear time", () => {
    const start = performance.now();
    const isCut = changesSize(line("label", 12, 14), line(`${" ".repeat(120_000)}A`, 14, 14));
    expect(isCut).toBe(true);
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
  });
});

describe("nestContentsByDepth — an entry opening with a long dotted number, no blank after", () => {
  it("reads its section number in linear time", () => {
    // Dotted digits, then one long run of digits: either shape would make a looser number pattern backtrack.
    const entries = [`${"1.".repeat(50_000)}x ........ 3`, `${"1".repeat(50_000)}x ........ 3`, "1 x ........ 3"].map(
      (text, at) => ({ left: 72 + 12 * at, text }),
    );
    const start = performance.now();
    const out = nestContentsByDepth(
      entries.map(({ text }) => ({ kind: "paragraph", inlines: [{ text }] })),
      entries.map(({ left }) => ({ isIndented: false, marker: undefined, left })),
    );
    expect(out.blocks).toHaveLength(3);
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
  });
});
