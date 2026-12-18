/**
 * `paragraphsFromLines` on hand-written lines (lot 10B characterisation): which gathered paragraph becomes a heading
 * — by SIZE alone — and how the lines are gathered (size change, vertical gap,
 * junction space). Lists are in `pdf-lists.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { IRBlock } from "doc-ir";
import type { HeadingLevel } from "../headings";

vi.mock("../lists", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lists")>();
  return { ...actual, findListRuns: vi.fn(actual.findListRuns) };
});

import { findListRuns, type ListCandidate } from "../lists";
import type { Line, TextRun } from "../model";
import { paragraphsFromLines } from "./pdf-paragraphs";

const BODY = 12;
const line = (y: number, text: string, extra: Partial<Line> & { bold?: boolean; runs?: TextRun[] } = {}): Line => {
  const { bold = false, runs, ...rest } = extra;
  return {
    y,
    fontSize: BODY,
    text,
    runs: runs ?? [{ text, isBold: bold }],
    left: 72,
    right: 72 + text.length * 6,
    firstWordWidth: 0,
    maxInnerGap: 0,
    ...rest,
  };
};

/**
 * A COLUMN RUNNING ALONGSIDE A PICTURE IS MEASURED AGAINST ITS OWN LINES (12/11/2026: a line significantly shorter
 * than its neighbours beside the picture ends a paragraph, the slack being four characters). The photo narrows the column, so every
 * line there stops short of the segment's margin and `isDeliberateBreak` cut each of them into its own paragraph —
 * the staircase seen on the published page of the newspaper `sd-2479793`.
 */
describe("les lignes qui longent une image se mesurent entre elles (12/11/2026)", () => {
  // Every line here takes its width from its own text (`line`: 6 pt a character from 72), so a character of slack is
  // 6 pt and the rule's four characters are 24 pt. The four first lines run beside the picture, the fifth below it.
  const L1 = "Concerts, spectacles, conferences, ateliers et animations"; // 57 characters, 1 short of the group
  const L2 = "diverses dans leur expression francophone, tel se presente"; // 58, the group's own right edge
  const L3 = "le menu de la 14e Semaine de la langue."; // 39, nineteen characters short: a paragraph ends
  const L4 = "Un feu d'artifice de manifestations mises sur pied autour"; // 57
  const L5 = "Particularite de la Semaine suisse: celebration de deux ecrivains celebres"; // 74, below the picture
  const beside = [
    line(500, L1, { firstWordWidth: 20 }),
    line(488, L2, { firstWordWidth: 20 }),
    line(476, L3, { firstWordWidth: 20 }),
    line(464, L4, { firstWordWidth: 20 }),
  ];
  // One pitch below: this describe is about the line beside the picture, not about a gap (two pitches, 440, would open
  // a paragraph by `pdf-line-breaks.ts#isWideForItsPitch`; the real page of `sd-2479793` has no such gap there).
  const below = line(452, L5, { firstWordWidth: 20 });
  const asidePicture = (l: Line): number | undefined => (beside.includes(l) ? 330 : undefined);

  it("🔴 les lignes collées à l'image font UN paragraphe, et la ligne courte le termine", () => {
    const blocks = paragraphsFromLines([...beside, below], undefined, undefined, undefined, asidePicture);
    expect(kinds(blocks)).toEqual([`paragraph:${L1} ${L2} ${L3}`, `paragraph:${L4} ${L5}`]);
  });

  // The upper line is judged on the obstacle it had: whether it stops short is answered by its own geometry, not
  // by the lower line, which has the page's full width.
  it("🔴 une ligne courte le long de l'image ferme son paragraphe, même si la suivante est sous l'image", () => {
    const short = line(476, L3, { firstWordWidth: 20 }); // 39 characters, nineteen fewer than the group
    const lines = [line(500, L1, { firstWordWidth: 20 }), line(488, L2, { firstWordWidth: 20 }), short, below];
    const aside = (l: Line): number | undefined => (l === below ? undefined : 330);
    expect(kinds(paragraphsFromLines(lines, undefined, undefined, undefined, aside))).toEqual([
      `paragraph:${L1} ${L2} ${L3}`,
      `paragraph:${L5}`,
    ]);
  });

  it("🔴 sans la règle, la même colonne sort en escalier : une ligne, un paragraphe", () => {
    expect(kinds(paragraphsFromLines([...beside, below]))).toEqual([
      `paragraph:${L1}`,
      `paragraph:${L2}`,
      `paragraph:${L3}`,
      `paragraph:${L4}`,
      `paragraph:${L5}`,
    ]);
  });

  // The rule above glued two numbered steps: step 2 butts against the picture, so step 3 passed for its
  // continuation. A marker at the same left edge opens a sibling item, which `startsNewItem` does not see (it asks
  // for an outdent).
  it("🔴 un item numéroté sous l'image ne se colle pas à la ligne qui bute contre l'image", () => {
    const butts = line(500, "2) selectionner le groupe IT service desk du portail", { firstWordWidth: 20 });
    const sibling = line(488, "3) selectionner la raison du signalement et remplir", { firstWordWidth: 20 });
    const aside = (l: Line): number | undefined => (l === butts ? 330 : undefined);
    // Since 17/12/2026 the two steps, numbers typed in their run that follow, are one ordered list from 2
    // (`lists/typed-marker-run.ts`): still two items, never one glued block.
    const [list, ...rest] = paragraphsFromLines([butts, sibling], undefined, undefined, undefined, aside);
    expect(rest).toEqual([]);
    expect(list?.kind === "list" ? { start: list.start, items: list.items.map(kinds) } : list).toEqual({
      start: 2,
      items: [
        ["paragraph:selectionner le groupe IT service desk du portail"],
        ["paragraph:selectionner la raison du signalement et remplir"],
      ],
    });
  });

  it("une ligne courte de MOINS de 4 caractères reste dans son paragraphe", () => {
    const nearly = line(488, "diverses dans leur expression francophone, tel se pres", { firstWordWidth: 20 }); // 54, soit 4 de moins que 58
    const lines = [line(500, L2, { firstWordWidth: 20 }), nearly];
    const aside = (l: Line): number | undefined => (lines.includes(l) ? 330 : undefined);
    expect(kinds(paragraphsFromLines(lines, undefined, undefined, undefined, aside))).toEqual([
      `paragraph:${L2} diverses dans leur expression francophone, tel se pres`,
    ]);
  });
});

const textOf = (block: IRBlock): string => ("inlines" in block ? block.inlines.map((i) => i.text).join("") : "");
const kinds = (blocks: readonly IRBlock[]): string[] =>
  blocks.map((b) => (b.kind === "heading" ? `h${b.level}:${textOf(b)}` : `${b.kind}:${textOf(b)}`));

/** Body lines 12 pt apart with a short bold line standing alone between two bodies: 36 pt above (3 line gaps), 36 below. */
const withTitle = (title: Partial<Line> & { bold?: boolean } = {}): Line[] => [
  line(700, "The first body line is here and goes on and on."),
  line(688, "The second body line is here and goes on and on."),
  line(676, "The third body line is here and goes on and on."),
  line(640, "Mission and values", { bold: true, ...title }),
  line(604, "After the title comes more body text, as usual."),
  line(592, "The last body line is here and goes on and on."),
];

beforeEach(() => {
  vi.mocked(findListRuns).mockClear();
});

/** The candidates the list decision was handed, one per block. */
const candidates = (): readonly ListCandidate[] => vi.mocked(findListRuns).mock.calls.at(-1)![0];

describe("paragraphsFromLines: headings", () => {
  it("lines of one size and a regular gap are one paragraph, joined by a space", () => {
    const lines = withTitle().filter((l) => l.text !== "Mission and values");
    // 676 -> 604 is a gap of 72 pt: six lines of body, two paragraphs.
    expect(kinds(paragraphsFromLines(lines))).toEqual([
      "paragraph:The first body line is here and goes on and on. The second body line is here and goes on and on. The third body line is here and goes on and on.",
      "paragraph:After the title comes more body text, as usual. The last body line is here and goes on and on.",
    ]);
  });

  it("a size that the caller names a heading makes its paragraph a heading of that level", () => {
    const lines = withTitle({ bold: false, fontSize: 20 });
    expect(kinds(paragraphsFromLines(lines, (size) => (size === 20 ? 1 : undefined)))).toContain(
      "h1:Mission and values",
    );
    expect(kinds(paragraphsFromLines(lines, (size) => (size === 20 ? 4 : undefined)))).toContain(
      "h4:Mission and values",
    );
  });

  it("🔴 une ligne courte en GRAS à la taille du corps reste un paragraphe : le chemin par critères est retiré (05/11/2026)", () => {
    // The size alone decides.
    expect(kinds(paragraphsFromLines(withTitle()))).toContain("paragraph:Mission and values");
    const two = [
      line(700, "Note 4. Prêts", { bold: true }),
      line(673, "The body line under the title is here and goes on and on."),
    ];
    expect(kinds(paragraphsFromLines(two)).some((k) => k.startsWith("h"))).toBe(false);
  });

  it("🔴 « 4.1 Scope of the work » en gras à la taille du corps reste un paragraphe : la règle N est retirée (05/11/2026)", () => {
    const inProse = [
      line(700, "The first body line is here and goes on and on and on."),
      line(688, "The second body line is here and goes on and on and on."),
      line(652, "4.1 Scope of the work", { bold: true }),
      line(616, "The third body line is here and goes on and on and on."),
    ];
    expect(kinds(paragraphsFromLines(inProse)).some((k) => k.startsWith("h"))).toBe(false);
  });

  it("a multi-line paragraph of one size is never a heading without a size level", () => {
    const wrapped = [
      line(700, "The first body line is here and goes on and on."),
      line(640, "Mission and values", { bold: true }),
      line(628, "and more of it", { bold: true }),
      line(592, "The last body line is here and goes on and on."),
    ];
    expect(kinds(paragraphsFromLines(wrapped)).some((k) => k.startsWith("h"))).toBe(false);
  });

  it("a sized title of two lines is one heading, whatever lies under it on the page", () => {
    const two = [
      line(700, "Body before it, long enough to be body text."),
      line(640, "Mission and values", { bold: true, fontSize: 20 }),
      line(620, "second title line", { bold: true, fontSize: 20 }),
      line(592, "Body after it, long enough to be body text too."),
    ];
    const level = (s: number): HeadingLevel | undefined => (s === 20 ? 1 : undefined);
    expect(kinds(paragraphsFromLines(two, level))).toContain("h1:Mission and values second title line");
  });
});

describe("paragraphsFromLines: gathering the lines", () => {
  it("a size change opens a paragraph; a gap beyond 2.2 times the size too, a gap of exactly 2.2 does not", () => {
    const size = (y: number, fontSize: number, text: string) => line(y, text, { fontSize });
    expect(kinds(paragraphsFromLines([size(700, 12, "alpha"), size(688, 13, "beta")]))).toEqual([
      "paragraph:alpha",
      "paragraph:beta",
    ]);
    expect(kinds(paragraphsFromLines([size(700, 10, "alpha"), size(678, 10, "beta")]))).toEqual([
      "paragraph:alpha beta",
    ]);
    expect(kinds(paragraphsFromLines([size(700, 10, "alpha"), size(677.9, 10, "beta")]))).toEqual([
      "paragraph:alpha",
      "paragraph:beta",
    ]);
  });

  it("🔴 a gap far wider than the segment's own line pitch opens a paragraph, under 2.2 sizes (policing 14 p72, 10/12/2026)", () => {
    // Body 12 pt set at 15.9 pt; paragraphs 26 pt apart: 2.17 sizes, under the absolute 2.2, but 1.64 line pitches.
    const full = (y: number, word: string) => line(y, `${word} goes on to the right edge of the column here`);
    const lines = [
      full(700, "one"),
      full(684, "two"),
      // The paragraph ends a sentence, as on the page (a sentence that goes on in lowercase is never cut by the pitch).
      line(668, "three goes on to the right edge of the column here."),
      full(642, "four"),
      full(626, "five"),
      full(610, "six"),
    ];
    expect(kinds(paragraphsFromLines(lines)).map((k) => k.split(" ")[0])).toEqual(["paragraph:one", "paragraph:four"]);
  });

  it("a wide gap inside a sentence (no sentence end above, a lowercase word below) stays inside the paragraph (leeds p35, 10/12/2026)", () => {
    // A table cell whose PDF opens 1.5 pitches before its last line: « …infrastructure; and » / « business growth. ».
    const size = { fontSize: 10 };
    const full = (y: number, text: string) => line(y, `${text} goes on to the right edge of the column`, size);
    const cell = [
      full(700, "Seeks partnership to strategically drive"),
      full(688.5, "economic growth; jobs and skills; inward"),
      full(677, "investment; infrastructure; and"),
      line(659.7, "business growth.", size),
    ];
    // Failure value: two paragraphs, cut after « and ».
    expect(kinds(paragraphsFromLines(cell))).toHaveLength(1);
  });

  it("a sentence that ends on a note call (« growth.¹ », « growth.12 », « growth.[3] ») is ended: a wide gap after it opens a paragraph", () => {
    const size = { fontSize: 10 };
    const full = (y: number, text: string) => line(y, `${text} goes on to the right edge of the column`, size);
    for (const end of ["growth.¹", "growth.12", "growth.[3]"]) {
      const lines = [
        full(723, "The partnership seeks to drive economic"),
        full(711.5, "growth in the region and its skills, and"),
        line(700, `and drives business ${end}`, size),
        full(682.7, "see the annex for the figures of the year"),
      ];
      // Failure value: one paragraph, the note call read as a sentence going on.
      expect(kinds(paragraphsFromLines(lines)), end).toHaveLength(2);
    }
  });

  it("an address that starts in lowercase is no word going on: a wide gap before it still opens a paragraph (leeds p38, 10/12/2026)", () => {
    const size = { fontSize: 10 };
    const full = (y: number, text: string) => line(y, `${text} goes on to the right edge of the column`, size);
    const lines = [
      full(734.5, "The projections are described in the two reports"),
      full(723, "of the programme, read on the sites below this"),
      line(711.5, "https://icasp.org.uk/resources/uk-climate-projections/", size),
      line(694.2, "https://www.metoffice.gov.uk/binaries/content/assets/mohippo/pdf/ukcp18/uoe.icasp.v2.pdf", size),
    ];
    // Failure value: the two addresses joined into one paragraph.
    expect(kinds(paragraphsFromLines(lines)).at(-1)).toMatch(/^paragraph:https:\/\/www/u);
  });

  it("🔴 short paragraphs: the pitch is read beside the gap, not on the segment's median (07-moj p25, 17/12/2026)", () => {
    // Paragraphs of two lines, 25.8 pt apart, lines 14.5 pt apart: the median gap of the segment IS the paragraph gap,
    // and « …www.gov.uk/government/publications » glued « Any enquiries… » (2.14 sizes, under 2.2).
    // FAILS WITH (17/12/2026): AssertionError: expected [ 'paragraph:©' ] to deeply equal [ 'paragraph:©', …(3) ].
    const full = (y: number, text: string) => line(y, `${text} goes on to the right edge of the column here`);
    const lines = [
      line(207.1, "© Crown copyright 2025"),
      full(181.3, "This"),
      line(166.8, "where otherwise stated."),
      full(140.9, "Also"),
      full(115.2, "Any"),
      line(100.7, "datalinkingteam@justice.gov.uk"),
    ];
    expect(kinds(paragraphsFromLines(lines)).map((k) => k.split(" ")[0])).toEqual([
      "paragraph:©",
      "paragraph:This",
      "paragraph:Also",
      "paragraph:Any",
    ]);
  });

  it("a gap a little wider than the line pitch, or wide in pitches but narrow in sizes, stays inside the paragraph", () => {
    const full = (y: number, word: string) => line(y, `${word} goes on to the right edge of the column here`);
    // 21 pt after a 16 pt pitch: 1.31 pitches.
    const loose = [full(700, "one"), full(684, "two"), full(668, "three"), full(647, "four"), full(631, "five")];
    expect(kinds(paragraphsFromLines(loose))).toHaveLength(1);
    // A tight pitch of 10 pt and a gap of 16: 1.6 pitches, but 1.33 sizes, an ordinary line gap.
    const tight = [full(700, "one"), full(690, "two"), full(680, "three"), full(664, "four"), full(654, "five")];
    expect(kinds(paragraphsFromLines(tight))).toHaveLength(1);
  });

  it("the junction space goes on the piece before (a bold piece keeps it, the next piece never starts with it); a link continues only with the same link", () => {
    const first = line(700, "plain bold", {
      runs: [
        { text: "plain ", isBold: false },
        { text: "bold", isBold: true },
      ],
    });
    const second = line(688, "next", { runs: [{ text: "next", isBold: false }] });
    const [paragraph] = paragraphsFromLines([first, second]);
    expect(paragraph!.kind === "paragraph" && paragraph.inlines.map((i) => [i.text, i.marks ?? []])).toEqual([
      ["plain ", []],
      ["bold ", ["strong"]],
      ["next", []],
    ]);
    const linked = line(700, "see site", {
      runs: [
        { text: "see ", isBold: false },
        { text: "site", isBold: false, href: "https://a.example/" },
      ],
    });
    const same = line(688, "site again", { runs: [{ text: "site again", isBold: false, href: "https://a.example/" }] });
    const other = line(688, "other", { runs: [{ text: "other", isBold: false }] });
    const hrefs = (lines: Line[]) => {
      const [p] = paragraphsFromLines(lines);
      return p!.kind === "paragraph" ? p.inlines.map((i) => [i.text, i.href]) : [];
    };
    expect(hrefs([linked, same])).toEqual([
      ["see ", undefined],
      ["site site again", "https://a.example/"],
    ]);
    expect(hrefs([linked, other])).toEqual([
      ["see ", undefined],
      ["site", "https://a.example/"],
      [" other", undefined],
    ]);
  });

  it("no lines, no blocks", () => {
    expect(paragraphsFromLines([])).toEqual([]);
  });

  it("the body indent is the most frequent left margin: items indented against it make a list, and the vote is by count", () => {
    const at = (y: number, left: number, text: string): Line => line(y, text, { left, right: left + 200 });
    const lines = [
      at(700, 72, "Body one."),
      at(660, 72, "Body two."),
      at(620, 72, "Body three."),
      at(580, 90, "1. first"),
      at(540, 90, "2. second"),
      at(500, 72, "Body four."),
    ];
    const blocks = paragraphsFromLines(lines);
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "paragraph", "paragraph", "list", "paragraph"]);
    // Majority at 90 instead: the items are the body, the body lines are the ones indented against it, and the indent
    // makes no list. Since 17/12/2026 the numbers typed in their run, which follow, are a list of their own
    // (`lists/typed-marker-run.ts`), and the body lines stay paragraphs.
    const flipped = [
      at(700, 90, "1. first"),
      at(660, 90, "2. second"),
      at(620, 90, "3. third"),
      at(580, 72, "Body one."),
      at(540, 72, "Body two."),
    ];
    expect(paragraphsFromLines(flipped).map((b) => b.kind)).toEqual(["list", "paragraph", "paragraph"]);
  });
});

describe("paragraphsFromLines: what the list decision is told about each block", () => {
  const at = (y: number, left: number, text: string, extra: Partial<Line> = {}): Line =>
    line(y, text, { left, right: left + 200, ...extra });

  it("a block that is not a marker has none, is indented against the body or not, and starts where its first line starts", () => {
    paragraphsFromLines([
      at(700, 72, "Body one."),
      at(660, 72, "Body two."),
      at(620, 72, "Body three."),
      at(580, 100, "Indented body"),
    ]);
    expect(candidates()).toEqual([
      {
        isIndented: false,
        marker: undefined,
        left: 72,
        geometry: { firstLeft: 72, lefts: [72], firstY: 700, lastY: 700 },
      },
      {
        isIndented: false,
        marker: undefined,
        left: 72,
        geometry: { firstLeft: 72, lefts: [72], firstY: 660, lastY: 660 },
      },
      {
        isIndented: false,
        marker: undefined,
        left: 72,
        geometry: { firstLeft: 72, lefts: [72], firstY: 620, lastY: 620 },
      },
      {
        isIndented: true,
        marker: undefined,
        left: 100,
        geometry: { firstLeft: 100, lefts: [100], firstY: 580, lastY: 580 },
      },
    ]);
  });

  it("a block of several lines starts at its leftmost line", () => {
    paragraphsFromLines([
      at(700, 80, "A first line that reaches the right margin", { right: 372 }),
      at(688, 72, "second line that reaches it too", { right: 372 }),
    ]);
    expect(candidates()).toEqual([
      {
        isIndented: false,
        marker: undefined,
        left: 72,
        geometry: { firstLeft: 80, lefts: [80, 72], firstY: 700, lastY: 688, pitch: 12 },
      },
    ]);
  });

  it("a numbered block says where its text starts: after the marker on its line, and on its second line; both must agree", () => {
    const lead = (text: string, nextLeft: number) => ({ lead: { text, nextLeft } });
    const textLefts = (lines: Line[]): (number | undefined)[] => {
      paragraphsFromLines(lines);
      return candidates().map((c) => c.textLeft);
    };
    // Marker and text read on the first line only.
    expect(textLefts([at(700, 90, "1. first", lead("1.", 110))])).toEqual([110]);
    // The marker the line reads is not the one its text starts with: that reading is not used.
    expect(textLefts([at(700, 90, "1. first", lead("1", 110))])).toEqual([undefined]);
    expect(textLefts([at(700, 90, "1. first")])).toEqual([undefined]);
    // Two readings that agree (within the tolerance) give the first; two that differ give nothing.
    expect(textLefts([at(700, 90, "1. first", lead("1.", 110)), at(688, 110, "continued", { right: 372 })])).toEqual([
      110,
    ]);
    expect(textLefts([at(700, 90, "1. first", lead("1.", 110)), at(688, 130, "continued", { right: 372 })])).toEqual([
      undefined,
    ]);
    // The second line alone stands.
    expect(textLefts([at(700, 90, "1. first"), at(688, 110, "continued", { right: 372 })])).toEqual([110]);
  });

  it("only a numbered block reads where its text starts: a bullet or a plain block never does", () => {
    const lead = { lead: { text: "•", nextLeft: 110 } };
    paragraphsFromLines([
      at(700, 90, "• bullet", lead),
      at(660, 90, "plain", { lead: { text: "plain", nextLeft: 120 } }),
    ]);
    expect(candidates().map((c) => [c.marker?.kind, "textLeft" in c])).toEqual([
      ["bullet", false],
      [undefined, false],
    ]);
  });
});

describe("paragraphsFromLines: which pairs of lines are one paragraph", () => {
  const full = (y: number, text: string, extra: Partial<Line> = {}): Line => line(y, text, { right: 372, ...extra });
  const count = (lines: Line[], centredContainerWidth?: Parameters<typeof paragraphsFromLines>[2]): number =>
    paragraphsFromLines(lines, undefined, centredContainerWidth).length;

  it("a line that starts a numbered item after an indented one opens a paragraph; a plain one at the same place does not", () => {
    expect(
      count([full(700, "The text of the paragraph before.", { left: 90 }), full(688, "1. the item", { left: 72 })]),
    ).toBe(2);
    expect(
      count([full(700, "The text of the paragraph before.", { left: 90 }), full(688, "the plain line", { left: 72 })]),
    ).toBe(1);
  });

  it("a break the layout did not force is deliberate; but not after a marker whose next line hangs from it", () => {
    // « foo » ends far from the margin and the next word would have fitted: the author broke the line.
    const deliberate = (first: string) =>
      count([
        line(700, first, { left: 72, right: 150 }),
        full(688, "bar baz", { left: 100, firstWordWidth: 20 }),
        full(676, "wide line", { left: 72 }),
      ]);
    expect(deliberate("plain foo")).toBe(2);
    // A marker followed by a line indented past it: the item and its continuation, never split here.
    expect(deliberate("1. foo")).toBe(1);
  });

  it("two lines centred on each other are two paragraphs, unless the container says the second is a wrap of the first", () => {
    const first = line(700, "A centred title", { left: 100, right: 200 });
    const second = line(688, "wrapped", { left: 120, right: 180, firstWordEstimate: 20 });
    expect(count([first, second])).toBe(2);
    const seen: unknown[][] = [];
    const container = (...args: unknown[]) => {
      seen.push(args);
      return 120;
    };
    // (120 - 100) / 20 = 1 word of room: it fits, so it was wrapped.
    expect(count([first, second], container as never)).toBe(1);
    expect(seen).toEqual([[first, second, [first, second]]]);
    expect(count([first, second], () => 400)).toBe(2);
    expect(count([first, second], () => undefined)).toBe(2);
  });

  it("a bitmap marker keeps its picture, takes no junction space and no neighbour", () => {
    const marker = { sha256: "m1", mimeType: "image/png" as const };
    const marked = line(700, " Absent", {
      runs: [
        { text: "", isBold: false, marker },
        { text: " Absent", isBold: false },
      ],
    });
    const next = line(688, "next line");
    const [paragraph] = paragraphsFromLines([marked, next]);
    expect(paragraph!.kind === "paragraph" && paragraph.inlines).toEqual([
      { text: "", image: marker },
      { text: " Absent next line" },
    ]);
    const endsWithMarker = line(700, "badge", {
      runs: [
        { text: "badge", isBold: false },
        { text: "", isBold: false, marker },
      ],
    });
    const [joined] = paragraphsFromLines([endsWithMarker, next]);
    expect(joined!.kind === "paragraph" && joined.inlines).toEqual([
      { text: "badge" },
      { text: "", image: marker },
      { text: " next line" },
    ]);
  });
});

describe("paragraphsFromLines: a contents line ends its paragraph", () => {
  const full = (y: number, text: string): Line => line(y, text, { right: 372 });
  const count = (lines: Line[]): number => paragraphsFromLines(lines).length;

  it("a line ending in leader dots and a page number is the last of its paragraph", () => {
    expect(
      count([
        full(700, "1 Introduction ........ 5"),
        full(688, "2 Method ........ 7"),
        full(676, "3 Results ........ 9"),
      ]),
    ).toBe(3);
    expect(count([full(700, "Annexe A . . . . . . iv"), full(688, "Annexe B . . . . . . v")])).toBe(2);
    expect(count([full(700, "Preface …… 3"), full(688, "Summary …… 4")])).toBe(2);
  });

  it("dots with no page number after them, a number with no dots and three dots do not end a paragraph", () => {
    expect(count([full(700, "The text goes on and on and then ........"), full(688, "continues here.")])).toBe(1);
    expect(count([full(700, "In 2024 the total reached 5"), full(688, "and went on from there.")])).toBe(1);
    expect(count([full(700, "He waited... 5"), full(688, "and went on from there.")])).toBe(1);
  });

  it("🔴 an entry whose leader Word shortened to three dots, then a full contents line: two entries (10-lpc p3, 17/12/2026)", () => {
    // « Part I: … (TUPE) ... 19 » nearly fills its line, so Word leaves three dots; the next entry has its full leader.
    // FAILS WITH (17/12/2026): AssertionError: expected 1 to be 2.
    expect(
      count([
        full(700, "Part I: Transfer of Undertakings (TUPE) ... 19"),
        full(688, "SECTION 5: TENDER EVALUATION ........ 20"),
      ]),
    ).toBe(2);
    // A prose line ending in an ellipsis and a number, before a prose line, stays one paragraph.
    expect(count([full(700, "He waited... 5"), full(688, "minutes and went on from there.")])).toBe(1);
  });
});

describe("a line that opens with a note number opens a paragraph (05/11/2026)", () => {
  // Federal Register `sd-4133285` p1, foot of column 2: « 6 See id. and Section 19(a) of the Exchange Act. » fills
  // its line to the margin, so « 7 Id. » below it read as a wrap and the two notes came out as one paragraph.
  // The number is the line's first `sup` run (`pdf-lines.ts#isRaisedCall`), and that alone decides.
  const note = (y: number, number: string, text: string, right: number): Line =>
    line(y, `${number} ${text}`, {
      runs: [
        { text: number, isBold: false, isSuperscript: true },
        { text: ` ${text}`, isBold: false },
      ],
      right,
    });

  it("🔴 two one-line notes, the first filling its line, are two paragraphs", () => {
    const blocks = paragraphsFromLines([
      note(700, "6", "See id. and Section 19(a) of the Exchange Act.", 380),
      note(688, "7", "Id.", 240),
      note(676, "8", "See supra note 4.", 290),
    ]);
    expect(blocks.map(textOf)).toEqual([
      "6 See id. and Section 19(a) of the Exchange Act.",
      "7 Id.",
      "8 See supra note 4.",
    ]);
  });

  it("a call INSIDE a line decides nothing: the wrap below it still joins", () => {
    const first = line(700, "the Commission noted4 that the", {
      runs: [
        { text: "the Commission noted", isBold: false },
        { text: "4", isBold: false, isSuperscript: true },
        { text: " that the", isBold: false },
      ],
      right: 380,
    });
    expect(paragraphsFromLines([first, line(688, "proceedings would continue", { right: 240 })])).toHaveLength(1);
  });
});

describe("paragraphsFromLines: a line opened by a drawn bullet (06/12/2026)", () => {
  // The Canva booklet p5: « 🚀Entrepreneuriat : grandir et réussir ensemble » then « 🌍Inclusion : … », two values of a
  // list whose bullets are painted dots. The first word of the second line would not have fitted at the end of the
  // first (a narrow column), so the typographer's question says « wrap » and the two values became one sentence.
  const first = line(348.4, "Entrepreneuriat : grandir et réussir ensemble", {
    left: 69.8,
    right: 336.1,
    fontSize: 11,
  });
  const second = (extra: Partial<Line>): Line =>
    line(333.4, "Inclusion : respecter et célébrer la diversité", {
      left: 69.8,
      right: 320.8,
      fontSize: 11,
      firstWordWidth: 66,
      ...extra,
    });

  it("the line its dot opens starts a paragraph, though its first word would not have fitted", () => {
    expect(paragraphsFromLines([first, second({ opensWithDrawnBullet: true })]).map(textOf)).toEqual([
      "Entrepreneuriat : grandir et réussir ensemble",
      "Inclusion : respecter et célébrer la diversité",
    ]);
  });

  it("without the dot, the same pair is one paragraph (failure value of 4.3.0 before the rule)", () => {
    expect(paragraphsFromLines([first, second({})])).toHaveLength(1);
  });
});

describe("paragraphsFromLines: a drop cap opens a paragraph (the owner, 06/12/2026: « une lettrine est toujours la 1re lettre d'un paragraphe »)", () => {
  // The newspaper `sd-2479793` p1: « C’est devenu un ri- » under a full line of the same column.
  const above = line(484.7, "le 13 et le 22 mars 2009, dans toute la Suisse", {
    left: 207.6,
    right: 312.4,
    fontSize: 9,
  });
  const opened = (extra: Partial<Line>): Line =>
    line(475.2, "C’est devenu un ri-", { left: 207.2, right: 312.4, fontSize: 9, firstWordWidth: 30, ...extra });

  it("the line its drop cap opens starts a paragraph", () => {
    expect(paragraphsFromLines([above, opened({ opensWithDropCap: true })])).toHaveLength(2);
  });

  it("without the drop cap, the same pair is one paragraph", () => {
    expect(paragraphsFromLines([above, opened({})])).toHaveLength(1);
  });
});

/**
 * AN ITEM'S MARKER LINE THAT STOPS SHORT goes on after a line break inside the item (`pdf-line-breaks.ts#stopsShortAfterMarker`,
 * 10/12/2026). Real geometry: toolkit 03 p7, « 1. Leaders » ending at 125.3 then its text from 90 to 534.6; the Word
 * holds the label and the text as two paragraphs of one item, the page published « Leaders Leaders set the vision ».
 */
describe("a short marker line ends with a line break inside its item (toolkit 03 p7, 10/12/2026)", () => {
  const at = (y: number, text: string, left: number, right: number, firstWordWidth: number): Line =>
    line(y, text, { left, right, firstWordWidth, fontSize: 11 });

  it("🔴 « 1. Leaders » then its text: one item, the label kept on its own line", () => {
    const lines = [
      at(480.9, "1. Leaders", 72, 125.3, 8.5),
      at(467.5, "Leaders set the vision, champion the change, and ensure alignment across their", 90, 534.6, 35.3),
      at(454.0, "organizations. Their visible support drives engagement.", 90, 481.9, 60),
      at(434.7, "2. Managers", 71.9, 134.9, 8.5),
      at(421.3, "Managers act as front-line change agents. By understanding how new processes affect", 89.7, 534.8, 45),
    ];
    const json = JSON.stringify(paragraphsFromLines(lines));
    expect(json).toContain("Leaders\\nLeaders set the vision");
    expect(paragraphsFromLines(lines).map((block) => block.kind)).toEqual(["list"]);
  });

  it("abstains when the next line does not reach past the first word: a margin out to the page number decides nothing (23-inca p10)", () => {
    const lines = [
      at(
        560,
        "Le nombre de séjours complets sur l’année correspond au nombre de RHA et un peu plus loin",
        76.8,
        538.7,
        20,
      ),
      at(
        533.1,
        "• Des informations relatives aux personnes : une personne hospitalisée plusieurs fois n’est",
        77,
        490.5,
        5,
      ),
      at(519.8, "comptée qu’une seule fois (ex. âge, sexe).", 94.8, 281.5, 38),
    ];
    expect(JSON.stringify(paragraphsFromLines(lines))).not.toContain("\\n");
  });

  it("🔴 a short line under a short marker line, the whole of it fitting in the room left, is a line of its own (51-Programme p6, 17/12/2026)", () => {
    // « • Nombres complexes : point de vue algébrique » ends at 329.7, the margin is 524.5; « Contenus » (85.3 → 136.1)
    // would have fitted whole in the 195 pt left: a sub-heading, not the item's wrap.
    // FAILS WITH (17/12/2026): AssertionError: expected '[{"kind":"paragraph","inlines":[{"tex…' to contain
    // 'algébrique\nContenus' — the two lines joined by a space.
    const lines = [
      at(594.1, "• Nombres complexes : point de vue algébrique", 70.8, 329.7, 5),
      at(575.4, "Contenus", 85.3, 136.1, 50.9),
      at(560.9, "Ensemble des nombres complexes. Partie réelle et partie imaginaire. Opérations.", 88.7, 524.5, 50),
    ];
    expect(JSON.stringify(paragraphsFromLines(lines))).toContain("algébrique\\nContenus");
  });

  it("🔴 at the pitch, a marker line ending on a colon is followed by a line break when all of the next line would have fitted; two steps are two lines (31-Guide p1, 18/12/2026)", () => {
    // Failure value: « … : cliquez sur « J’ai déjà un compte » saisissez votre e-mail… », spaces at both junctions.
    const bulleted = (item: Line): Line => ({ ...item, lead: { text: "•", nextLeft: 78.6 } });
    const lines = [
      bulleted(at(353.2, "• si vous avez déjà un compte sur demarches-simplifiees.fr :", 60.6, 364.1, 11.8)),
      at(340.6, "cliquez sur « J’ai déjà un compte »", 78.1, 246.8, 34.2),
      at(327.9, "saisissez votre e-mail et votre mot de passe", 78.1, 292, 44.6),
      bulleted(at(315.3, "• si vous vous connectez pour la 1ère fois et que vous n’avez pas de", 60.6, 547.1, 11.8)),
      at(302.6, "compte France Connect : cliquez sur le bouton", 78.6, 522.8, 40),
    ];
    const json = JSON.stringify(paragraphsFromLines(lines));
    expect(json).toContain("demarches-simplifiees.fr :\\ncliquez sur « J’ai déjà un compte »\\n");
    expect(json).toContain("pas de compte France Connect");
  });

  it("🔴 the same short line under a bullet set a tab from its text, at neither, is a paragraph (51-Programme p6, 18/12/2026)", () => {
    const under = (left: number, y = 575.4): IRBlock[] =>
      paragraphsFromLines([
        {
          ...at(594.1, "• Nombres complexes : point de vue algébrique", 70.8, 329.7, 5),
          lead: { text: "•", nextLeft: 88.8 },
        },
        at(y, "Contenus", left, left + 50.8, 50.9),
        at(
          y - 14.5,
          "Ensemble des nombres complexes. Partie réelle et partie imaginaire. Opérations.",
          88.7,
          524.5,
          50,
        ),
        at(y - 29, "Conjugaison. Propriétés algébriques des nombres complexes, et leurs opérations.", 88.7, 524.5, 50),
      ]);
    // FAILS WITH (18/12/2026): AssertionError: expected '{"kind":"paragraph","inlines":[{"text…' to contain '"Contenus"'
    expect(JSON.stringify(under(85.3)[1])).toContain('"Contenus"');
    // At the item's text: a line of the item. At the pitch: its wrap (a loose hanging indent, 40-School-Improvement).
    expect(JSON.stringify(under(88.8))).toContain("algébrique\\nContenus");
    expect(JSON.stringify(under(85.3, 579.6))).toContain("algébrique Contenus");
  });

  it("a marker line's wrap at the segment's pitch stays a space, however much room the margin leaves (55-PA p16, 17/12/2026)", () => {
    // « ▪ … information obtained in » ends at 482.2, the segment's margin 572.8 is set wider than the list's own measure;
    // « confidence; » (56.4 pt) sits at the pitch, 12.7 pt below. Failure value: 'in\nconfidence;'.
    // FAILS WITH (17/12/2026): AssertionError: expected '[{"kind":"list","ordered":false,"item…' to contain
    // 'obtained in confidence;' — a line break inside the item.
    const lines = [
      at(664.6, "▪ Section 26 was invoked in 3 cases (1%) where information will be published;", 90.5, 572.8, 5),
      at(651.9, "▪ Section 21 was invoked in 21 cases (16%) to protect information obtained in", 90.5, 482.2, 5),
      at(639.2, "confidence;", 108.1, 164.5, 56.5),
      at(
        626.5,
        "▪ Section 22 was invoked in 57 cases (43%) to protect information about law enforcement;",
        90.5,
        560.4,
        5,
      ),
    ];
    expect(JSON.stringify(paragraphsFromLines(lines))).toContain("obtained in confidence;");
  });
});

/**
 * TWO FLUSH LINES EACH OPENING A MARKER OF ONE KIND ARE TWO ITEMS (`pdf-line-breaks.ts#startsNewItem`, 10/12/2026).
 * Real geometry: accessibility plan 04 p28, a glossary « → NSERC : Natural Sciences and Engineering Research Council
 * of Canada » then « → PSES : Public Service Employee Survey », every entry one line from x 54.1; the longest entry
 * sets the segment's margin, so the deliberate-break rule found no room and glued the next entry to it.
 */
describe("flush sibling items each opening a marker (04 p28, 10/12/2026)", () => {
  const at = (y: number, text: string, right: number): Line =>
    line(y, text, { left: 54.1, right, firstWordWidth: 9, fontSize: 9 });

  it("🔴 « → NSERC : … of Canada » then « → PSES : … »: two entries", () => {
    const lines = [
      at(454.0, "→ NSERC : Natural Sciences and Engineering Research Council of Canada", 362.0),
      at(434.5, "→ PSES : Public Service Employee Survey", 231.1),
    ];
    expect(JSON.stringify(paragraphsFromLines(lines))).not.toContain("Canada → PSES");
  });

  it("a flush line opening with a number under a line WITHOUT a marker stays its continuation", () => {
    const lines = [
      at(454.0, "The two reports were published together by the commission in", 362.0),
      at(434.5, "2019. They describe the same survey", 231.1),
    ];
    expect(JSON.stringify(paragraphsFromLines(lines))).toContain("commission in 2019. They");
  });
});
