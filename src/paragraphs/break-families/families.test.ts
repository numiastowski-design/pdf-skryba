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

/** A line at baseline `y`, for the families that read the lines around the pair. */
const at = (y: number, left: number, right: number, text: string, firstWordWidth = 20, fontSize = 11.04): Line => ({
  ...line(left, right, text, fontSize, firstWordWidth),
  y,
});

describe("family « paragraph narrower than its segment »: a paragraph's lines are measured against each other", () => {
  // 55-PA p3: the paragraph « The Privacy Act (PA) protects … » ends its lines at 537.9, 530.7, 526.6, 509.7 and 411.4;
  // the segment's margin is 575.2, set by a later paragraph that runs wider. « the » is 15.3 pt.
  const paragraph = [
    at(
      669.5,
      72,
      537.9,
      "The Privacy Act (PA) protects the privacy of Canadian citizens and permanent residents against",
    ),
    at(
      656.6,
      72,
      530.7,
      "the unauthorized use and disclosure of personal information about them held by a government",
      15.3,
    ),
    at(
      643.9,
      72,
      526.6,
      "institution. It also provides individuals with a right of access to that information and the right to",
      49.7,
    ),
    at(
      631.2,
      72,
      509.7,
      "correct inaccurate personal information. In addition, the PA legislates how the government",
      33.7,
    ),
    at(618.3, 72, 411.4, "collects, stores, disposes of, uses and discloses personal information.", 39.9),
  ];
  const pairAt = (segment: readonly Line[], index: number, marginRight: number): BreakFacts =>
    facts(segment[index - 1]!, segment[index]!, { marginRight, segment, index });

  it("a line that fills the measure of its own paragraph goes on (55-PA p3, p34)", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected undefined to be 'paragraph narrower than its segment'
    for (const index of [1, 2, 3, 4]) {
      const verdict = familyDecidingBreak(pairAt(paragraph, index, 575.2));
      expect(verdict?.name).toBe("paragraph narrower than its segment");
      expect(verdict?.breaks).toBe(false);
    }
    // 55-PA p34: « Section 1: … and the Privacy » 30.8 → 520.0, then « Act » (17.8 pt) alone, the segment's margin 557.8.
    const heading = [
      at(596.7, 30.8, 377.2, "Reporting period: 2021-04-01 to 2022-03-31"),
      at(
        571.4,
        30.8,
        520.0,
        "Section 1: Capacity to Receive Requests under the Access to Information Act and the Privacy",
      ),
      at(558.8, 30.8, 48.6, "Act", 17.8),
      at(
        533.5,
        30.8,
        557.8,
        "Enter the number of weeks your institution was able to receive ATIP requests through the",
      ),
    ];
    expect(familyDecidingBreak(pairAt(heading, 2, 557.8))?.name).toBe("paragraph narrower than its segment");
  });

  it("leaves short lines, a line short of its paragraph's measure, a measure at the margin and a lone pair of short lines", () => {
    // Failure value: the family named for each.
    const short = [at(700, 72, 160, "Jean Dupont"), at(687.3, 72, 130, "Director", 40)];
    const ending = [...paragraph.slice(0, 4), at(618.3, 72, 300, "Annual Report, to the Commissioner.", 30)];
    const atMargin = [paragraph[0]!, at(656.6, 72, 575.2, "the unauthorized use and disclosure", 15.3)];
    expect(familyDecidingBreak(pairAt(short, 1, 575.2))).toBeUndefined();
    // « collects, … information. » (411.4) then a line of the next paragraph at the same pitch: 98 pt short of 509.7.
    expect(familyDecidingBreak(pairAt([...paragraph, at(605.6, 72, 500, "Next one", 30)], 5, 575.2))).toBeUndefined();
    expect(familyDecidingBreak(pairAt(ending, 4, 575.2))?.name).toBe("paragraph narrower than its segment");
    expect(familyDecidingBreak(pairAt(atMargin, 1, 575.2))).toBeUndefined();
  });

  it("leaves a stack with one long line besides the pair, a line opening on a symbol or a clause number, and a lone pair of words", () => {
    // Review of 17/12/2026, after the corpus comparison. Failure value: the family named for each.
    // FAILS WITH (17/12/2026): AssertionError: expected { …(4) } to be undefined — the address joined.
    // 08-tbs p5, an address: « Acting … Information Management » 487.3, « Senior Official », « Information Management …
    // Corporate Services Sector » 462.1, « Treasury Board of Canada Secretariat » (« Treasury » 45 pt), margin 520.
    const address = [
      at(700, 72, 487.3, "Acting Executive Director and Chief Information Officer, and Information Management"),
      at(687.3, 72, 142.4, "Senior Official", 33),
      at(674.6, 72, 462.1, "Information Management and Technology Directorate, Corporate Services Sector", 60),
      at(661.9, 72, 250.2, "Treasury Board of Canada Secretariat", 45),
    ];
    expect(familyDecidingBreak(pairAt(address, 3, 520))).toBeUndefined();
    // 49-GrandSoissons p12: an item « ⮚ Délibération … » under a long line; 10-lpc p16 « 4.12 The Authority may: ».
    const opening = (text: string): Line[] => [...paragraph.slice(0, 4), at(618.3, 72, 300, text, 7)];
    expect(
      familyDecidingBreak(pairAt(opening("⮚ Délibération du __/__/___ effective à compter du"), 4, 575.2)),
    ).toBeUndefined();
    expect(familyDecidingBreak(pairAt(opening("4.12 The Authority may:"), 4, 575.2))).toBeUndefined();
    // 06-sshrcs p6: « Key changes implemented in the 2023-24 competition cycle » then « New funding opportunities: ».
    const pair = [
      at(600, 72, 327.4, "Key changes implemented in the 2023-24 competition cycle"),
      at(585.5, 72, 167.1, "New funding opportunities:", 20),
    ];
    expect(familyDecidingBreak(pairAt(pair, 1, 520))).toBeUndefined();
  });
});

describe("family « one sentence per line »: a segment whose long lines all end a sentence sets one per line", () => {
  // 21-Encadre p1: every line of the body is one sentence, drawn at one pitch without composing; the widest line
  // (445.6) set the margin and glued the line under it.
  const segment = [
    at(770, 72, 227.6, "Bilan du trimestre", 30, 20),
    at(730, 72, 411.3, "Le trimestre se termine avec une activite en hausse sur tous les sites.", 12.2, 11),
    at(715, 72, 445.6, "Les demandes traitees progressent sans degradation des delais de reponse.", 17.7, 11),
    at(700, 72, 409.2, "Les effectifs sont restes stables et aucun recrutement n'a ete reporte.", 17.7, 11),
    at(685, 72, 442.5, "Le budget de fonctionnement est consomme conformement au previsionnel.", 12.2, 11),
  ];

  it("each line of such a segment opens a paragraph (21-Encadre p1, 20-Sommaire p1)", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected undefined to be 'one sentence per line'
    const verdict = familyDecidingBreak(facts(segment[2]!, segment[3]!, { marginRight: 445.6, segment, index: 3 }));
    expect(verdict?.name).toBe("one sentence per line");
    expect(verdict?.breaks).toBe(true);
  });

  it("leaves a segment with one long line going on, and a single pair", () => {
    // Failure value: the family named.
    const composed = [
      ...segment.slice(0, 3),
      at(700, 72, 409.2, "Les effectifs sont restes stables et aucun"),
      segment[4]!,
    ];
    const verdict = familyDecidingBreak(
      facts(composed[1]!, composed[2]!, { marginRight: 445.6, segment: composed, index: 2 }),
    );
    expect(verdict?.name).not.toBe("one sentence per line");
    const single = segment.slice(0, 3);
    expect(
      familyDecidingBreak(facts(single[1]!, single[2]!, { marginRight: 445.6, segment: single, index: 2 }))?.name,
    ).not.toBe("one sentence per line");
  });
});

describe("family « stacked facts »: labels of one shape, a colon closing them", () => {
  it("« Status row: … » then « Certificate row: … » open two paragraphs (signed_verified p1)", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected undefined to be 'stacked facts'
    const verdict = familyDecidingBreak(
      facts(
        line(50, 334.2, 'Status row: GREEN check, "Status: Signature verified".'),
        line(50, 372, 'Certificate row: GREEN check, "Certificate: Trusted (pdf-sign-ca)".', 11, 49.5),
        { marginRight: 372 },
      ),
    );
    expect(verdict?.name).toBe("stacked facts");
  });

  it("leaves a sentence whose colon comes after more words, and two labels of different shapes", () => {
    // Failure value: 'stacked facts'.
    const long = facts(line(50, 334, "The reasons are these: one"), line(50, 372, "The reasons are those: two"));
    const shapes = facts(line(50, 334, "Status row: GREEN"), line(50, 372, "Certificate: GREEN"));
    for (const pair of [long, shapes]) expect(familyDecidingBreak(pair)?.name).not.toBe("stacked facts");
  });
});

describe("the families of 18/12/2026", () => {
  it("« stacked facts » leaves a line ending on a comma: its sentence goes on (55-PA p19)", () => {
    // FAILS WITH: the family named « stacked facts » — « 4,383 in 2017-2018; … requests, » then « 24,038 in total, … ».
    const pair = facts(
      line(72, 510.5, "4,383 in 2017-2018; 4,168 in 2018-2019. Most of these requests,", 11.04),
      line(72, 434.2, "24,038 in total, were beyond the legislated timelines", 11.04, 33.8),
    );
    expect(familyDecidingBreak(pair)?.name).not.toBe("stacked facts");
  });

  it("« labelled figures »: two lines ending on a colon and a figure, at one left or at one right", () => {
    // Failure value: undefined.
    const left = facts(
      line(61.7, 171.4, "Date de télétransmission : 29/09/2022", 6, 12.7),
      line(61.7, 172.8, "Date de réception préfecture : 29/09/2022", 6, 12.7),
      { marginRight: 172.8 },
    );
    const right = facts(
      line(351, 525, "Confirmed committee members: 1,030"),
      line(307, 525, "Completed self-identification questionnaires: 592"),
      { marginRight: 525 },
    );
    for (const pair of [left, right]) expect(familyDecidingBreak(pair)?.name).toBe("labelled figures");
  });

  it("« labelled figures » leaves a sentence that ends on words, and lines that share no edge", () => {
    // Failure value: 'labelled figures'.
    const words = facts(line(72, 530, "The total is as follows: 592"), line(72, 400, "members: 12 of them new"));
    const edges = facts(line(72, 530, "Members: 1,030"), line(90, 400, "Rate: 57.5%"));
    for (const pair of [words, edges]) expect(familyDecidingBreak(pair)?.name).not.toBe("labelled figures");
  });

  it("« open bracket »: the bracket closes on the next line, which opens on a small letter", () => {
    // Failure value: undefined, and the general rule cuts (26.9 pt for « every », 75 pt of room).
    const verdict = familyDecidingBreak(
      facts(
        line(50, 297, "(Green only because this is the top-level card AND", 11),
        line(50, 262.8, "every signature in the document is verified.)", 11, 26.9),
        { marginRight: 372 },
      ),
    );
    expect(verdict?.name).toBe("open bracket");
    expect(verdict?.breaks).toBe(false);
  });

  it("« open bracket » leaves a bracket already closed, one the next line does not close, and a capital", () => {
    // Failure value: 'open bracket'.
    const closed = facts(line(50, 297, "(see the annex)"), line(50, 262, "every signature)"));
    const never = facts(line(50, 297, "(see the annex"), line(50, 262, "every signature (all)"));
    const capital = facts(line(50, 297, "(see the annex"), line(50, 262, "Every signature)"));
    for (const pair of [closed, never, capital]) expect(familyDecidingBreak(pair)?.name).not.toBe("open bracket");
  });

  it("« code line »: a reference alone on its line, under a line that stops short of the body's edge", () => {
    // Failure value: undefined, and the general rule joins (109.7 pt of code, 19.7 pt of room).
    const stamp = line(61.7, 153.1, "Accusé de réception en préfecture", 6);
    const code = line(61.7, 171.4, "002-240200477-20220922-22_02823-DE", 6, 109.7);
    const verdict = familyDecidingBreak(facts(stamp, code, { marginRight: 172.8, bodyTextRight: 553.9 }));
    expect(verdict?.name).toBe("code line");
  });

  it("« code line » leaves a code under a full line, a year, and a code followed by words", () => {
    // Failure value: 'code line'.
    const known = { marginRight: 540, bodyTextRight: 540 };
    const full = facts(
      line(72, 520, "the request was filed under the number"),
      line(72, 180, "002-2402-DE", 10, 108),
      known,
    );
    const year = facts(line(72, 150, "Rapport annuel"), line(72, 92, "2022", 10, 20), known);
    const words = facts(line(72, 150, "Filed under"), line(72, 300, "002-2402-DE and archived", 10, 60), known);
    for (const pair of [full, year, words]) expect(familyDecidingBreak(pair)?.name).not.toBe("code line");
  });
});
