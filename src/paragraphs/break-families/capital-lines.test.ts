/** The family « capital lines » on its measured facts (`./capital-lines.ts`). */
import { describe, expect, it } from "vitest";

import type { Line } from "../../model";
import { CAPITAL_LINES } from "./capital-lines";
import type { BreakFacts } from "./index";

const line = (left: number, right: number, text: string, firstWordWidth = 40): Line => ({
  y: 700,
  fontSize: 8,
  text,
  runs: [{ text, isBold: true }],
  left,
  right,
  firstWordWidth,
  firstWordEstimate: firstWordWidth,
  maxInnerGap: 0,
});

// 47-GrandSoissons p25 (17/12/2026): the letterhead's three lines, the segment's margin their widest (229.0 pt), the
// body text area's right edge 538.6 pt.
const facts = (previous: Line, next: Line, bodyTextRight: number | null = 538.6): BreakFacts => ({
  previous,
  line: next,
  marginRight: 229.0,
  containerWidth: () => undefined,
  bodyTextRight: bodyTextRight ?? undefined,
});
const caisse = line(56.7, 221.1, "CAISSE DES DÉPÔTS ET CONSIGNATIONS");
const direction = line(56.7, 229.0, "DIRECTION REGIONALE HAUTS-DE-FRANCE", 52);
const delegation = line(56.7, 140.9, "Délégation de AMIENS", 47);

describe("family « capital lines »: a line in capitals that stops where the next word would have fitted ends", () => {
  it("47 p25: the letterhead's three lines are three paragraphs", () => {
    // FAILS WITH (17/12/2026): Cannot find module './capital-lines' — the three lines joined into one paragraph.
    expect(CAPITAL_LINES.applies(facts(caisse, direction))).toBe(true);
    expect(CAPITAL_LINES.applies(facts(direction, delegation))).toBe(true);
    expect(CAPITAL_LINES.breaks).toBe(true);
  });

  it("leaves a line with small letters, a line going on in small letters, a full line, and no known text area", () => {
    // Failure value: true for each.
    expect(CAPITAL_LINES.applies(facts(delegation, caisse))).toBe(false);
    expect(CAPITAL_LINES.applies(facts(caisse, line(56.7, 140, "de la direction")))).toBe(false);
    expect(CAPITAL_LINES.applies(facts(line(56.7, 530, "CAISSE DES DÉPÔTS ET CONSIGNATIONS"), direction))).toBe(false);
    expect(CAPITAL_LINES.applies(facts(caisse, direction, null))).toBe(false);
  });

  it("06-sshrcs p27: a title in capitals wrapped at its full measure goes on", () => {
    // The document has landscape pages: its body text area reaches 734.6 pt, past the portrait pages' text.
    // FAILS WITH (17/12/2026): expected true to be false — « …SCHOLARSHIP » / « PROGRAM » cut in two paragraphs.
    const scholarship = line(
      64.9,
      543.1,
      "CANADA MORTGAGE AND HOUSING CORPORATION (CMHC)–SSHRC HOUSING RESEARCH SCHOLARSHIP",
    );
    expect(CAPITAL_LINES.applies(facts(scholarship, line(64.9, 114.1, "PROGRAM", 49.1), 734.6))).toBe(false);
  });
});
