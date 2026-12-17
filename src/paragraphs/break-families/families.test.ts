/** The families of a line break on their measured facts (`./index.ts`). Each case names its failure value, distinct
 *  from the expected one. */
import { describe, expect, it } from "vitest";

import type { Line } from "../../model";
import { familyDecidingBreak, type BreakFacts } from "./index";

const line = (left: number, right: number, text: string, fontSize = 9.96, firstWordWidth = 20): Line => ({
  y: 700,
  fontSize,
  text,
  runs: [{ text, isBold: false }],
  left,
  right,
  firstWordWidth,
  firstWordEstimate: firstWordWidth,
  maxInnerGap: 0,
});

const facts = (previous: Line, next: Line, more: Partial<BreakFacts> = {}): BreakFacts => ({
  previous,
  line: next,
  marginRight: 540,
  containerWidth: () => undefined,
  bodyTextRight: undefined,
  ...more,
});

describe("family « stacked facts »: lines opening with a figure or a label of one shape are items", () => {
  it("two percentages at one left open two paragraphs (06-sshrcs p8)", () => {
    // « 21.5% Assistant Professor » 323.2 → 428.0, « 10.3% Other » 323.2 → 374.2. Failure value: undefined.
    const verdict = familyDecidingBreak(
      facts(line(323.2, 428.0, "21.5% Assistant Professor"), line(323.2, 374.2, "10.3% Other", 9.96, 25)),
    );
    expect(verdict?.name).toBe("stacked facts");
    expect(verdict?.breaks).toBe(true);
  });

  it("two labels of one shape at one left open two paragraphs (06-sshrcs p8)", () => {
    // Failure value: undefined.
    expect(
      familyDecidingBreak(
        facts(
          line(323.2, 533.6, "English: speak 99%, read 99%, write 99%, aural 98%"),
          line(323.2, 540.5, "French: speak 68.5%, read 84%, write 60%, aural 81%"),
        ),
      )?.name,
    ).toBe("stacked facts");
  });

  it("leaves prose, different shapes, and lines at different lefts", () => {
    // Failure value: the family named for each.
    const prose = facts(line(72, 530, "The Secretariat is located in the"), line(72, 400, "National Capital Region"));
    const shapes = facts(line(72, 530, "21.5% Assistant Professor"), line(72, 400, "39% Associate Professor"));
    const lefts = facts(line(72, 530, "21.5% Assistant Professor"), line(90, 400, "10.3% Other"));
    const words = facts(line(72, 530, "English speak"), line(72, 400, "French speak"));
    for (const pair of [prose, shapes, lefts, words]) expect(familyDecidingBreak(pair)).toBeUndefined();
  });
});

describe("family « centred wrap in its container »: the centred rule's wrap is final", () => {
  // 01-use-of-force p43: « Figure 1: Report » 82.8 → 159.9, « Type Question » 86.8 → 156.0, « Type » 21.3 pt, in a frame
  // 98.9 pt wide; the page's margin 537.7.
  const previous = line(82.8, 159.9, "Figure 1: Report");
  const next = line(86.8, 156.0, "Type Question", 9.96, 21.3);

  it("a centred pair whose next word did not fit in its frame goes on", () => {
    // Failure value: undefined (the left-margin rule then cuts it).
    const verdict = familyDecidingBreak(facts(previous, next, { marginRight: 537.7, containerWidth: () => 98.9 }));
    expect(verdict?.name).toBe("centred wrap in its container");
    expect(verdict?.breaks).toBe(false);
  });

  it("leaves a centred pair whose next word fitted, one with no container, and an uncentred pair", () => {
    // Failure value: the family named for each.
    expect(familyDecidingBreak(facts(previous, next, { containerWidth: () => 300 }))).toBeUndefined();
    expect(familyDecidingBreak(facts(previous, next))).toBeUndefined();
    expect(
      familyDecidingBreak(facts(line(72, 300, "words"), line(72, 200, "words"), { containerWidth: () => 98.9 })),
    ).toBeUndefined();
  });
});

describe("family « margin past the text area »: lines inside the area are measured against its edge", () => {
  // 07-gba-plus p7: « 4 Page 8 … Open Government » 72.0 → 526.6, « Portal (canada.ca) » 72.0 → 151.3 (« Portal » 25.7 pt);
  // the margin 577.4, set by a figure caption; the body text area's right edge 540.
  const previous = line(72, 526.6, "4 Page 8 GC HR and Pay – AI Virtual Assistant - Open Government");
  const next = line(72, 151.3, "Portal (canada.ca)", 9.96, 25.7);

  it("a line that wraps against the area's edge goes on", () => {
    // Failure value: undefined (against 577.4 the break is deliberate: 50.8 pt of room for 25.7).
    const verdict = familyDecidingBreak(facts(previous, next, { marginRight: 577.4, bodyTextRight: 540 }));
    expect(verdict?.name).toBe("margin past the text area");
    expect(verdict?.breaks).toBe(false);
  });

  it("leaves a margin inside the area, an unknown area, a short line and a line past the area", () => {
    // Failure value: the family named for each.
    expect(familyDecidingBreak(facts(previous, next, { marginRight: 538, bodyTextRight: 540 }))).toBeUndefined();
    expect(familyDecidingBreak(facts(previous, next, { marginRight: 577.4 }))).toBeUndefined();
    expect(
      familyDecidingBreak(facts(line(72, 400, "short"), next, { marginRight: 577.4, bodyTextRight: 540 })),
    ).toBeUndefined();
    expect(
      familyDecidingBreak(facts(line(72, 560, "wide"), next, { marginRight: 577.4, bodyTextRight: 540 })),
    ).toBeUndefined();
  });
});

describe("family « label-value lines »: a label closed by a colon, its value in the other weight, line after line", () => {
  /** A line « label value », the label and the value in the given weights. */
  const labelled = (left: number, label: string, value: string, labelBold = false, valueBold = true): Line => ({
    ...line(left, left + 200, `${label} ${value}`),
    runs: [
      { text: `${label} `, isBold: labelBold },
      { text: value, isBold: valueBold },
    ],
  });

  it("two such lines at one left open two paragraphs (12-orn p102)", () => {
    // « Parent Table: ORN_ROAD_CLASS » then « Primary Key(s): EVENT_ID ». Failure value: undefined.
    // FAILS WITH (16/12/2026): expected undefined to be 'label-value lines' // Object.is equality
    const verdict = familyDecidingBreak(
      facts(labelled(36, "Parent Table:", "ORN_ROAD_CLASS"), labelled(36, "Primary Key(s):", "EVENT_ID")),
    );
    expect(verdict?.name).toBe("label-value lines");
    expect(verdict?.breaks).toBe(true);
  });

  it("leaves one weight, a long label, a lone label line and lines at different lefts", () => {
    // Failure value: the family named for each.
    const oneWeight = facts(
      labelled(36, "Parent Table:", "ORN_ROAD_CLASS", false, false),
      labelled(36, "Primary Key(s):", "EVENT_ID", false, false),
    );
    const longLabel = facts(
      labelled(36, "The reasons we give here:", "first"),
      labelled(36, "Primary Key(s):", "EVENT_ID"),
    );
    const prose = facts(line(36, 500, "a sentence that wraps onto"), labelled(36, "Primary Key(s):", "EVENT_ID"));
    const lefts = facts(labelled(36, "Parent Table:", "ORN"), labelled(54, "Primary Key(s):", "EVENT_ID"));
    for (const pair of [oneWeight, longLabel, prose, lefts]) expect(familyDecidingBreak(pair)).toBeUndefined();
  });
});

describe("family « numbered clauses »: a clause number set apart, after a clause that ended, opens a paragraph", () => {
  /** A line opening on `label` set as a run of its own, its text starting at `textLeft`. */
  const clause = (left: number, right: number, label: string, rest: string, textLeft: number): Line => ({
    ...line(left, right, `${label} ${rest}`, 12, 23.4),
    lead: { text: label, nextLeft: textLeft },
  });

  it("« 4.29 » after « …remedy the COI. » (10-lpc p18), « (c) » after « …information; » (p14), « 4.15.1 » after « …circumstances: » (p16)", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected undefined to be 'numbered clauses' — no family, and the general
    // rule found no room for « 4.29 » (23.4 pt) in the 10.3 pt left.
    const pairs = [
      facts(line(144, 513.3, "remedy the COI."), clause(72, 522.9, "4.29", "In the event a Tender is accepted,", 108)),
      facts(
        line(157.1, 511, "(b) for the provision of false, inaccurate or misleading information;"),
        clause(157.1, 523.2, "(c)", "that fails to respond", 178.3),
      ),
      facts(
        line(90, 517.6, "contractors in the following circumstances:"),
        clause(108, 523.1, "4.15.1", "disclosure is for", 144),
      ),
    ];
    for (const pair of pairs) {
      expect(familyDecidingBreak(pair)?.name).toBe("numbered clauses");
      expect(familyDecidingBreak(pair)?.breaks).toBe(true);
    }
  });

  it("leaves a clause going on, a number inside the run of its line, and a plain number", () => {
    // Failure value: the family named for each.
    const goesOn = facts(
      line(72, 523, "the rate set out in paragraph"),
      clause(72, 400, "4.29", "of the Contract.", 108),
    );
    const sameRun = facts(
      line(72, 523, "The rate rose in 2026."),
      line(72, 400, "4.29 per cent of workers were paid it."),
    );
    const plain = facts(line(72, 523, "The rate rose in 2026."), clause(72, 400, "2027", "saw it fall.", 104));
    for (const pair of [goesOn, sameRun, plain]) expect(familyDecidingBreak(pair)).toBeUndefined();
  });
});
