/** The families the simple bulleted run learned on 17/12/2026 (`./bullet-runs.ts`): a loose hanging indent, flush
 *  bullets and a flush line between two items, « ⮚ » and « · », a dash inside an item, a line left of a tabbed bullet. */
import { describe, expect, it } from "vitest";

import {
  findBulletRuns,
  outdentsUnderTabbedItem,
  readBlockLayout,
  standsBetweenTabbedBulletAndText,
  type BlockLine,
} from "./bullet-runs";
import { readMarker, type ListCandidate } from "./list";

/** One bullet block at 12 pt: bullet run at `marker`, text at `text`, wrapped lines at `wrap`; y goes down the page. */
const bullet = (
  y: number,
  opts: { marker?: number; text?: number; wrap?: number[]; char?: string; line?: string; indented?: boolean } = {},
): ListCandidate => {
  const { marker = 72, text = 90, wrap = [], char = "•", line = "item words", indented = false } = opts;
  const lines: BlockLine[] = [
    { text: `${char} ${line}`, left: marker, y, lead: { text: char, nextLeft: text }, fontSize: 12 },
    ...wrap.map((left, k) => ({ text: "wrapped words", left, y: y - 14 * (k + 1), fontSize: 12 })),
  ];
  return { isIndented: indented, marker: readMarker(lines[0]!.text), ...readBlockLayout(lines) };
};
const plain = (y: number, left: number, indented = false): ListCandidate => ({
  isIndented: indented,
  marker: undefined,
  ...readBlockLayout([{ text: "more words", left, y, fontSize: 12 }]),
});

describe("loose hanging indent: text and wraps within half an em of the level's text x", () => {
  it("40-School-Improvement p2: texts at 86.2 and 90.0, wraps at 86.2 and 90.0, bullets at 72.0: one list", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: 2, …(2) } ] », every item refused by
    // the 1 pt rule.
    const run = [bullet(600, { text: 86.2, wrap: [90] }), bullet(560, { text: 86.2, wrap: [86.2] }), bullet(520)];
    expect(findBulletRuns(run)).toEqual([{ start: 0, end: 2, items: [[0], [1], [2]], isOrdered: false }]);
  });

  it("farther than half an em, or a wrap back near the marker: still refused", () => {
    expect(findBulletRuns([bullet(600, { wrap: [97] }), bullet(560)])).toEqual([]);
    expect(findBulletRuns([bullet(600, { text: 78, wrap: [72] }), bullet(560, { text: 78 })])).toEqual([]);
  });
});

describe("flush bullets: wraps back at a tabbed bullet set at the body margin", () => {
  it("49-GrandSoissons p16: « · » a tab from its text, wraps at the bullet's x, not indented: one list", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: 1, …(2) } ] ».
    const run = [bullet(600, { char: "·", text: 108, wrap: [72] }), bullet(560, { char: "·", text: 108, wrap: [72] })];
    expect(findBulletRuns(run)).toEqual([{ start: 0, end: 1, items: [[0], [1]], isOrdered: false }]);
  });

  it("the same, indented against the body (no prose at the bullet's x): refused", () => {
    const run = [
      bullet(600, { char: "·", text: 108, wrap: [72], indented: true }),
      bullet(560, { char: "·", text: 108, wrap: [72], indented: true }),
    ];
    expect(findBulletRuns(run)).toEqual([]);
  });

  it("a lone « · » is no list, even set a tab from its text", () => {
    expect(findBulletRuns([plain(700, 72), bullet(600, { char: "·", text: 108 })])).toEqual([]);
  });
});

describe("a flush line between two items goes on with the item above", () => {
  it("49-GrandSoissons p4: at the bullet's x, nearer the item above than the next item", () => {
    // FAILS WITH (17/12/2026): « expected [ { start: +0, end: 1, …(2) }, …(1) ] to deeply equal [ { start: +0, end: 3,
    // …(2) } ] », the line a paragraph between two lists.
    const run = [bullet(600, { text: 108 }), bullet(575, { text: 108 }), plain(562, 72), bullet(537, { text: 108 })];
    expect(findBulletRuns(run)).toEqual([{ start: 0, end: 3, items: [[0], [1, 2], [3]], isOrdered: false }]);
  });

  it("after the last item, or as far from the item as from the next one: no continuation", () => {
    expect(findBulletRuns([bullet(600, { text: 108 }), bullet(575, { text: 108 }), plain(562, 72)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
    // Each tabbed item stays a lone list of its own; the line between them is no part of either.
    const evenly = [bullet(600, { text: 108 }), plain(575, 72), bullet(550, { text: 108 })];
    expect(findBulletRuns(evenly)).toEqual([
      { start: 0, end: 0, items: [[0]], isOrdered: false },
      { start: 2, end: 2, items: [[2]], isOrdered: false },
    ]);
  });
});

describe("« ⮚ », and a dash inside an item", () => {
  it("49-GrandSoissons p12: « ⮚ » set a tab from its text opens items", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: 1, …(2) } ] ».
    expect(findBulletRuns([bullet(600, { char: "⮚" }), bullet(580, { char: "⮚" })])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("51-Programme p7: a minus inside a « − » item is the author's text; a dash before an item's capital is not", () => {
    // FAILS WITH (17/12/2026): « expected [] to deeply equal [ { start: +0, end: 1, …(2) } ] », « eiθ − e-iθ » read as
    // a second bullet.
    const euler = bullet(600, { char: "−", line: "Formules d'Euler : sin(θ) = (eiθ − e-iθ)" });
    expect(findBulletRuns([euler, bullet(580, { char: "−" })])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
    const twoColumns = bullet(600, { char: "−", line: "Safe Operations − Delivery of care" });
    expect(findBulletRuns([twoColumns, bullet(580, { char: "−" })])).toEqual([]);
  });

  it("a dash set a tab before a number is a minus sign, never an item", () => {
    // FAILS WITH (17/12/2026): « expected [ { start: +0, end: 1, …(2) } ] to deeply equal [] ».
    expect(findBulletRuns([bullet(600, { char: "−", line: "5 %" }), bullet(580, { char: "−", line: "7 %" })])).toEqual(
      [],
    );
  });
});

describe("a line left of a tabbed bullet is never its wrap", () => {
  it("51-Programme p6: « Démonstrations » at 82.2 under « − Représenter… » at 88.7", () => {
    // FAILS WITH (17/12/2026): « outdentsUnderTabbedItem is not a function ».
    const item: BlockLine = {
      text: "− Représenter",
      left: 88.7,
      y: 217.6,
      lead: { text: "−", nextLeft: 106.5 },
      fontSize: 11,
    };
    expect(outdentsUnderTabbedItem(item, { text: "Démonstrations", left: 82.2, y: 199, fontSize: 11 })).toBe(true);
    expect(outdentsUnderTabbedItem(item, { text: "passage", left: 106.5, y: 199, fontSize: 11 })).toBe(false);
    expect(outdentsUnderTabbedItem(item, { text: "back", left: 88.7, y: 199, fontSize: 11 })).toBe(false);
  });
});

describe("a line between a tabbed bullet and its text is a candidate sub-heading", () => {
  const item: BlockLine = {
    text: "• Nombres complexes",
    left: 70.8,
    y: 594.1,
    lead: { text: "•", nextLeft: 88.8 },
    fontSize: 11,
  };
  const at = (left: number): BlockLine => ({ text: "Contenus", left, y: 575.4, fontSize: 11 });

  it("51-Programme p6: « Contenus » at 85.3 and at 82.2 under « • » at 70.8, its text at 88.8", () => {
    // FAILS WITH (18/12/2026): « standsBetweenTabbedBulletAndText is not a function ».
    expect(standsBetweenTabbedBulletAndText(item, at(85.3))).toBe(true);
    expect(standsBetweenTabbedBulletAndText(item, at(82.2))).toBe(true);
  });

  it("at the item's text, back at its bullet, left of it, or under a plain line: no", () => {
    for (const left of [88.8, 88, 70.8, 60]) expect(standsBetweenTabbedBulletAndText(item, at(left))).toBe(false);
    expect(standsBetweenTabbedBulletAndText({ text: "Nombres", left: 70.8, y: 594.1, fontSize: 11 }, at(82.2))).toBe(
      false,
    );
  });
});
