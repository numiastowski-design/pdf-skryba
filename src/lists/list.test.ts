import { describe, expect, it } from "vitest";

import { findBulletRuns, readBlockLayout, type BlockLine } from "./bullet-runs";
import {
  findItemTextLeft,
  findListRuns,
  readMarker,
  collectOrderedPieces,
  quantiseIndent,
  type ListCandidate,
} from "./list";

const item = (text: string, indented = true): ListCandidate => ({ isIndented: indented, marker: readMarker(text) });
const prose = (): ListCandidate => ({ isIndented: false, marker: undefined });

describe("le marqueur se LIT, il ne s'interprète pas", () => {
  it("une puce dit « non ordonnée »", () => {
    expect(readMarker("• Développer, ajouter ou connecter")?.kind).toBe("bullet");
    expect(readMarker("– un tiret cadratin")?.kind).toBe("bullet");
  });

  it("un numéro dit « ordonnée », et il porte sa valeur", () => {
    expect(readMarker("1. Introduction")).toMatchObject({ kind: "ordered", value: 1 });
    expect(readMarker("12) Douzième point")).toMatchObject({ kind: "ordered", value: 12 });
  });

  it("a letter or a Roman numeral is a marker the text KEEPS (22/09/2026)", () => {
    // Before: kind "ordered", stripped, and renumbered 1, 2, 3 by the list — the
    // 16 letters of safedocs 0000609 p7 lost once glyph advances are read.
    expect(readMarker("a) premier")?.kind).toBe("letter");
    expect(readMarker("IV. quatrième")?.kind).toBe("letter");
  });

  it("a run of lettered items is NOT ordered: its letters stay in the text, a bullet list carries them", () => {
    const runs = findListRuns([item("a. Purpose"), item("b. Niceties"), item("c. Number of crew?")]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ isOrdered: false });
  });

  it("une phrase ordinaire n'en porte aucun", () => {
    expect(readMarker("Ce paragraphe occupe toute la largeur.")).toBeUndefined();
    expect(readMarker("2026 restera une année")).toBeUndefined();
  });

  it("🔴 A DASH GLUED TO ITS WORD IS NOT A MARKER — written limit, 22/09/2026", () => {
    // Fixture 28 p2 writes its 7 items « -Ensures Safety… » with no blank. They
    // stay 7 paragraphs, one per line: reading the dash is what would let us
    // REMOVE it, and it is a character of the document. See `list.ts#DASH`.
    expect(readMarker("-Ensures Safety of the patient, provider and community")).toBeUndefined();
    expect(readMarker("-30-")).toBeUndefined();
    expect(readMarker("–positive advanced nonsquamous non–small-cell lung cancer.")).toBeUndefined();
  });

  it("🔴 A BULLET PAINTED IN A SYMBOL FONT IS NOT READ — written limit, 22/09/2026", () => {
    // The text layer LIES about it and only the font would tell: safedocs
    // 0000609 gets a private codepoint (Wingdings 0xFC), fixture 25 gets the
    // LETTER « x » (SymbolMT 0x78). Both stay prose, and both already publish
    // one line per item. See the written limits at the top of `list.ts`.
    expect(readMarker(" A valid Passport with at least 6 months remaining")).toBeUndefined();
    expect(readMarker("x Toutes les opérations mentionnées dans cette section")).toBeUndefined();
  });
});

describe("une liste est une SUITE d'items retirés, dont la moitié porte un marqueur", () => {
  it("trois puces retirées ne font PLUS de liste (23/09/2026)", () => {
    expect(findListRuns([prose(), item("• un"), item("• deux"), item("• trois"), prose()])).toEqual([]);
  });

  it("trois LETTRES retirées, elles, font toujours une liste non ordonnée", () => {
    // The witness of the bullets case above: without it, "no list" would not differ from "no run recognised at all".
    const runs = findListRuns([prose(), item("a. un"), item("b. deux"), item("c. trois"), prose()]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ start: 1, end: 3, isOrdered: false });
  });

  it("une suite MIXTE à majorité de puces n'est pas une liste ; l'égalité aussi tombe côté abstention", () => {
    expect(findListRuns([item("• un"), item("• deux"), item("1. trois")])).toEqual([]);
    expect(findListRuns([item("• un"), item("1. deux")])).toEqual([]);
  });

  it("trois numéros font une liste ORDONNÉE, et elle garde son premier numéro", () => {
    const candidates = [item("3. trois"), item("4. quatre"), item("5. cinq")];
    const runs = findListRuns(candidates);
    expect(runs[0]).toMatchObject({ isOrdered: true });
    expect(collectOrderedPieces(candidates, 0, 2)).toEqual([{ kind: "list", first: 3, items: [[0], [1], [2]] }]);
  });

  it("un item ISOLÉ n'est pas une liste", () => {
    expect(findListRuns([prose(), item("a. seul"), prose()])).toEqual([]);
  });

  it("SANS RETRAIT, rien — même avec des marqueurs partout", () => {
    // A dash opening a sentence or a date "12." carries a marker without making a list.
    expect(findListRuns([item("a. un", false), item("b. deux", false), item("c. trois", false)])).toEqual([]);
  });

  it("des lignes retirées SANS marqueur ne suffisent pas non plus", () => {
    // The indent alone catches tables, headings and quotations: both conditions are needed.
    expect(findListRuns([item("une citation", true), item("qui continue", true), item("et finit", true)])).toEqual([]);
  });

  it("la MOITIÉ des items suffit — une continuation ne porte pas de marqueur", () => {
    const runs = findListRuns([item("1. un"), item("suite du premier"), item("2. deux"), item("suite du second")]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ start: 0, end: 3, isOrdered: true });
  });

  it("deux listes séparées par de la prose restent deux listes", () => {
    const runs = findListRuns([item("a. a"), item("b. b"), prose(), item("1. x"), item("2. y")]);
    expect(runs.map((r) => r.isOrdered)).toEqual([false, true]);
  });
});

describe("le retrait est quantifié", () => {
  it("deux lignes à un demi-point d'écart sont au même niveau", () => {
    expect(quantiseIndent(53.8)).toBe(quantiseIndent(54.1));
  });

  it("le corps à 72 et les puces à 54 ne le sont pas — la géométrie de la fixture 29", () => {
    expect(quantiseIndent(72)).not.toBe(quantiseIndent(54));
  });
});

describe("an item's text start is read twice, and the two readings must agree", () => {
  it("agreeing readings give the text start; one reading stands alone", () => {
    expect(findItemTextLeft({ afterMarker: 107.2, secondLine: 107.2 })).toBe(107.2);
    expect(findItemTextLeft({ afterMarker: 107.2 })).toBe(107.2);
    expect(findItemTextLeft({ secondLine: 106.9 })).toBe(106.9);
    expect(findItemTextLeft({})).toBeUndefined();
  });

  it("disagreeing readings abstain — 0000609 p7: the second line is a lettered sub-item, 18 pt further", () => {
    expect(findItemTextLeft({ afterMarker: 88.9, secondLine: 106.9 })).toBeUndefined();
  });
});

describe("an ordered run: an unnumbered block is a continuation or a closing, never an item", () => {
  const numbered = (text: string, left = 72, textLeft = 90): ListCandidate => ({
    isIndented: true,
    marker: readMarker(text),
    left,
    textLeft,
  });
  const unnumbered = (left: number, text = "plain"): ListCandidate => ({
    isIndented: true,
    marker: readMarker(text),
    left,
  });

  it("aligned on the item's text: the item's next paragraph", () => {
    const c = [numbered("1. a"), unnumbered(90), numbered("2. b")];
    expect(collectOrderedPieces(c, 0, 2)).toEqual([{ kind: "list", first: 1, items: [[0, 1], [2]] }]);
  });

  it("a LETTER has no number: aligned on the item's text, it continues the item too", () => {
    const c = [numbered("1. a"), unnumbered(90, "b) sub-point"), numbered("2. b")];
    expect(collectOrderedPieces(c, 0, 2)).toEqual([{ kind: "list", first: 1, items: [[0, 1], [2]] }]);
  });

  it("aligned on the NUMBER: it closes the list", () => {
    const c = [numbered("1. a"), numbered("2. b"), unnumbered(72), numbered("3. c"), numbered("4. d")];
    expect(collectOrderedPieces(c, 0, 4)).toEqual([
      { kind: "list", first: 1, items: [[0], [1]] },
      { kind: "paragraph", index: 2 },
      { kind: "list", first: 3, items: [[3], [4]] },
    ]);
  });

  it("no text reading on the item: nothing can continue it", () => {
    const c: ListCandidate[] = [
      { isIndented: true, marker: readMarker("1. a"), left: 72 },
      unnumbered(90),
      numbered("2. b"),
      numbered("3. c"),
    ];
    expect(collectOrderedPieces(c, 0, 3)).toEqual([
      { kind: "paragraph", index: 0 },
      { kind: "paragraph", index: 1 },
      { kind: "list", first: 2, items: [[2], [3]] },
    ]);
  });

  it("text not right of the number (no hanging indent): nothing can continue it", () => {
    const c = [numbered("1. a", 72, 72), unnumbered(72), numbered("2. b", 72, 72), numbered("3. c", 72, 72)];
    expect(collectOrderedPieces(c, 0, 3)[0]).toEqual({ kind: "paragraph", index: 0 });
  });

  it("a gap or a duplicate: every block stays a paragraph, continuations included", () => {
    const gap = [numbered("1. a"), unnumbered(90), numbered("3. c")];
    expect(collectOrderedPieces(gap, 0, 2)).toEqual([0, 1, 2].map((index) => ({ kind: "paragraph", index })));
    const duplicate = [numbered("1. a"), numbered("1. again")];
    expect(collectOrderedPieces(duplicate, 0, 1)).toEqual([0, 1].map((index) => ({ kind: "paragraph", index })));
  });
});

describe("the simple bulleted run is a list again (14/10/2026)", () => {
  // One bullet block: bullet run at `marker`, text at `text`, optional wrapped lines at `wrap`; y goes down the page.
  const bullet = (
    y: number,
    opts: { marker?: number; text?: number; wrap?: number[]; char?: string; line?: string; fontSize?: number } = {},
  ): ListCandidate => {
    const { marker = 72, text = 90, wrap = [], char = "•", line = "item words", fontSize } = opts;
    const size = fontSize === undefined ? {} : { fontSize };
    const lines: BlockLine[] = [
      { text: `${char} ${line}`, left: marker, y, lead: { text: char, nextLeft: text }, ...size },
      ...wrap.map((left, k) => ({ text: "wrapped words", left, y: y - 12 * (k + 1), ...size })),
    ];
    return { isIndented: false, marker: readMarker(lines[0]!.text), ...readBlockLayout(lines) };
  };
  const plain = (y: number, left: number, text = "more words"): ListCandidate => ({
    isIndented: false,
    marker: undefined,
    ...readBlockLayout([{ text, left, y }]),
  });

  it("two bullets, own run, one marker x and one text x: a list; indentation is not asked", () => {
    expect(findBulletRuns([plain(700, 72), bullet(600), bullet(580), plain(500, 72)])).toEqual([
      { start: 1, end: 2, items: [[1], [2]], isOrdered: false },
    ]);
  });

  it("a wrapped line back at the marker x is not a list", () => {
    expect(findBulletRuns([bullet(600, { wrap: [72] }), bullet(560)])).toEqual([]);
  });

  it("wrapped lines at the item-text x keep it a list", () => {
    expect(findBulletRuns([bullet(600, { wrap: [90, 90.5] }), bullet(560)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("bullets laid out in two columns (fixture 33 p5) are not a list", () => {
    const twoColumns = (y: number) => bullet(y, { line: "Safe Operations ▪ Delivery of care", char: "▪" });
    expect(findBulletRuns([twoColumns(600), twoColumns(580)])).toEqual([]);
  });

  it("markers or texts at different x are not one list", () => {
    expect(findBulletRuns([bullet(600), bullet(580, { marker: 80, text: 98 })])).toEqual([]);
    expect(findBulletRuns([bullet(600), bullet(580, { text: 95 })])).toEqual([]);
  });

  it("a dash run with no tab read, a mixed bullet/dash run and a symbol-font letter are not lists", () => {
    expect(findBulletRuns([bullet(600, { char: "-" }), bullet(580, { char: "-" })])).toEqual([]);
    expect(findBulletRuns([bullet(600, { fontSize: 10 }), bullet(580, { char: "–", fontSize: 10 })])).toEqual([]);
    expect(findBulletRuns([bullet(600, { char: "x" }), bullet(580, { char: "x" })])).toEqual([]);
  });

  it("a bullet glued to its text (no run of its own) is not read", () => {
    const glued = (y: number): ListCandidate => {
      const lines: BlockLine[] = [{ text: "•Comité", left: 72, y }];
      return { isIndented: false, marker: readMarker(lines[0]!.text), ...readBlockLayout(lines) };
    };
    expect(findBulletRuns([glued(600), glued(580)])).toEqual([]);
  });

  it("an unmarked block at the item-text x right under the last item is its tail (spacing measured from the wrapped lines)", () => {
    // Last item: first line y 560, wrapped line y 548 (pitch 12); the tail starts at 536 (gap 12).
    expect(findBulletRuns([bullet(600, { wrap: [90] }), bullet(560, { wrap: [90] }), plain(536, 90)])).toEqual([
      { start: 0, end: 2, items: [[0], [1, 2]], isOrdered: false },
    ]);
  });

  it("a block at the item-text x after a larger gap is a paragraph of its own: the list stays, the block stays out", () => {
    expect(findBulletRuns([bullet(600, { wrap: [90] }), bullet(560, { wrap: [90] }), plain(500, 90)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("items of one line each still have a spacing — the pitch between two items — and the tail is measured against it (05/11/2026)", () => {
    // Until 05/11 the whole list was rejected when no item wrapped (fixture 29: five one-line questions, then a block
    // at the item-text x). The inter-item pitch (20 pt here) is the list's own spacing; 12 pt under the last item is a tail.
    expect(findBulletRuns([bullet(600), bullet(580), plain(568, 90)])).toEqual([
      { start: 0, end: 2, items: [[0], [1, 2]], isOrdered: false },
    ]);
    // Far beyond that spacing, the block is a paragraph of its own and the list stays.
    expect(findBulletRuns([bullet(600), bullet(580), plain(540, 90)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  // Review of 14/10/2026: a block read after a jump UP the page (another column) gave a negative gap, under the limit.
  it("a block at the item-text x but ABOVE the last item (another column) is no tail", () => {
    expect(findBulletRuns([bullet(600, { wrap: [90] }), bullet(560, { wrap: [90] }), plain(700, 90)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("a block elsewhere than the item-text x is no tail and no obstacle", () => {
    expect(findBulletRuns([bullet(600), bullet(580), plain(568, 72)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("Word's arrow bullet « → » opens a simple run like « • » (04-nserc p15, 15/12/2026)", () => {
    expect(findBulletRuns([bullet(600, { char: "→", wrap: [90] }), bullet(560, { char: "→" })])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  it("a lone number « 1. » set apart from its text, with a hanging indent, opens an ORDERED simple run (01-use-of-force p40)", () => {
    // Not indented against the body: the numbers stand at the body's left edge, their text one tab further.
    expect(
      findBulletRuns([
        bullet(600, { char: "1.", text: 108 }),
        bullet(580, { char: "2.", text: 108, wrap: [108, 108] }),
      ]),
    ).toEqual([{ start: 0, end: 1, items: [[0], [1]], isOrdered: true }]);
  });

  it("a contents entry (leader dots and a page number) opens no simple run: 08-tbs p2, 11-pmogo p2, 55-PA p2", () => {
    const entry = (y: number, char: string): ListCandidate => {
      const lines: BlockLine[] = [{ text: `${char} Purpose … 6`, left: 72, y, lead: { text: char, nextLeft: 108 } }];
      return {
        isIndented: false,
        marker: readMarker(lines[0]!.text),
        ...readBlockLayout(lines, (text) => text.endsWith("… 6")),
      };
    };
    expect(findBulletRuns([entry(600, "1."), entry(580, "2.")])).toEqual([]);
  });

  it("a lone number right before a bullet run ends where the bullets start: the bullets stay a list (08-tbs p3)", () => {
    expect(findBulletRuns([bullet(620, { char: "1." }), bullet(600), bullet(580)])).toEqual([
      { start: 1, end: 2, items: [[1], [2]], isOrdered: false },
    ]);
  });

  it("numbers that do not follow, or numbers mixed with bullets, are no simple run", () => {
    expect(findBulletRuns([bullet(600, { char: "1." }), bullet(580, { char: "3." })])).toEqual([]);
    // A number glued in one run with its text is no lone marker.
    expect(findBulletRuns([bullet(600, { char: "1. Foo" }), bullet(580, { char: "2. Bar" })])).toEqual([]);
  });

  it("a single bullet set close to its text is not a list", () => {
    // Marker 72, text 80: 8 pt, under the 10 pt font size.
    expect(findBulletRuns([plain(700, 72), bullet(600, { text: 80, fontSize: 10 }), plain(580, 72)])).toEqual([]);
    // Font size unknown: no tab can be read.
    expect(findBulletRuns([plain(700, 72), bullet(600), plain(580, 72)])).toEqual([]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: 1, end: 1, …(2) } ]
  it("a single bullet set a TAB from its text is an item: a list cut by the page (14-policing fr p54, p70, p71)", () => {
    expect(findBulletRuns([plain(700, 72), bullet(600, { fontSize: 10 }), plain(580, 72)])).toEqual([
      { start: 1, end: 1, items: [[1]], isOrdered: false },
    ]);
    // A lone NUMBER stays a paragraph: an ordered list counts, and one number counts nothing.
    expect(findBulletRuns([plain(700, 72), bullet(600, { char: "1.", fontSize: 10 }), plain(580, 72)])).toEqual([]);
    // A lone DASH too: a scan's noise (« - ROBERT », Dominion-Saw-Works p5) as often as an item.
    // FAILS WITH (16/12/2026): expected [ { start: 1, end: 1, …(2) } ] to deeply equal []
    expect(findBulletRuns([plain(700, 72), bullet(600, { char: "-", fontSize: 10 }), plain(580, 72)])).toEqual([]);
  });

  it("a lone dash that repeats a list of its segment (same glyph, marker x, text x) is an item (282-dsfa p4, 17/12/2026)", () => {
    const dash = (y: number): ListCandidate => bullet(y, { char: "-", marker: 74.7, text: 92.7, fontSize: 11 });
    // FAILS WITH (17/12/2026): expected [ { start: +0, end: 1, …(2) } ] to deeply equal [ { start: +0, end: 1, …(2) }, …(1) ]
    expect(findBulletRuns([dash(730), dash(716), plain(688, 56.6), dash(660), plain(619, 56.6)])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
      { start: 3, end: 3, items: [[3]], isOrdered: false },
    ]);
    // Witnesses: another text x, or no list of its own on the segment, and the lone dash stays a paragraph.
    const elsewhere = bullet(660, { char: "-", marker: 74.7, text: 100, fontSize: 11 });
    expect(findBulletRuns([dash(730), dash(716), plain(688, 56.6), elsewhere])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
    expect(findBulletRuns([plain(688, 56.6), dash(660), plain(619, 56.6)])).toEqual([]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 4, …(2) } ]
  it("an item's wrapped lines cut off as blocks of their own stay in the item, and the run goes on (19-pmogo p8, 14-policing fr p61)", () => {
    // First item: two lines (pitch 12), then two one-line blocks at the item's text x, 12 pt under each other.
    expect(
      findBulletRuns([
        bullet(600, { wrap: [90] }),
        plain(576, 90),
        plain(564, 90),
        bullet(540, { wrap: [90] }),
        plain(516, 90),
      ]),
    ).toEqual([
      {
        start: 0,
        end: 4,
        items: [
          [0, 1, 2],
          [3, 4],
        ],
        isOrdered: false,
      },
    ]);
  });

  it("a block at the item's text x farther than the list's spacing ends the run there", () => {
    expect(findBulletRuns([bullet(600, { wrap: [90] }), plain(540, 90), bullet(520, { wrap: [90] })])).toEqual([]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 1, …(2) } ]
  it("Word's « ➢ » bullet opens a simple run (11-pmogo-cra p19-p30)", () => {
    expect(findBulletRuns([bullet(600, { char: "➢" }), bullet(580, { char: "➢" })])).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
    ]);
  });

  // FAILS WITH (16/12/2026): o: expected [] to deeply equal [ { start: +0, end: 1, …(2) } ]
  it("« o » and the dashes are bullets only when set a tab from their text (19-pmogo p8, 25-13-nsi p1)", () => {
    for (const char of ["o", "−", "–", "-"])
      expect(findBulletRuns([bullet(600, { char, fontSize: 10 }), bullet(580, { char, fontSize: 10 })]), char).toEqual([
        { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
      ]);
    // 8 pt from their text at 10 pt: a word, not a bullet.
    expect(
      findBulletRuns([
        bullet(600, { char: "o", text: 80, fontSize: 10 }),
        bullet(580, { char: "o", text: 80, fontSize: 10 }),
      ]),
    ).toEqual([]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 3, …(3) } ]
  it("a bullet set at or past its item's text nests under it; back at the first x, the outer list goes on (14-policing fr p84)", () => {
    expect(
      findBulletRuns([
        bullet(600, { fontSize: 10 }),
        bullet(580, { char: "o", marker: 90, text: 108, fontSize: 10 }),
        bullet(560, { char: "o", marker: 90, text: 108, fontSize: 10 }),
        bullet(540, { fontSize: 10 }),
      ]),
    ).toEqual([{ start: 0, end: 3, items: [[0], [1], [2], [3]], depths: [0, 1, 1, 0], isOrdered: false }]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 1, …(2) }, …(1) ] (the run abstained on
  // the four items once « o » was read).
  it("a bullet LEFT of the run's first one starts another run: an outer list resuming under the sub-items a page opens on (01-use-of-force p62)", () => {
    const sub = (y: number) => bullet(y, { char: "o", marker: 108, text: 144, fontSize: 12 });
    expect(
      findBulletRuns([
        sub(680),
        sub(650),
        bullet(610, { marker: 72, text: 108, fontSize: 12 }),
        bullet(530, { marker: 72, text: 108, fontSize: 12 }),
      ]),
    ).toEqual([
      { start: 0, end: 1, items: [[0], [1]], isOrdered: false },
      { start: 2, end: 3, items: [[2], [3]], isOrdered: false },
    ]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 2, …(2) } ]
  it("an item whose first word starts right of the others' but whose wrapped line is at their text x is one of them (14-policing fr p74)", () => {
    expect(
      findBulletRuns([
        bullet(600, { wrap: [90] }),
        bullet(570, { text: 93.4, wrap: [90] }),
        bullet(540, { wrap: [90] }),
      ]),
    ).toEqual([{ start: 0, end: 2, items: [[0], [1], [2]], isOrdered: false }]);
    // With no wrapped line to read, the 3.4 pt stand: no list.
    expect(findBulletRuns([bullet(600), bullet(580, { text: 93.4 }), bullet(560)])).toEqual([]);
  });

  it("two glyphs at one level are not one list", () => {
    expect(findBulletRuns([bullet(600), bullet(580, { char: "▪" })])).toEqual([]);
  });

  // FAILS WITH (16/12/2026): expected [] to deeply equal [ { start: +0, end: 1, …(2) } ]
  it("a second bullet of ANOTHER glyph inside an item is text, not a second column (23-inca p5: « … primitive • Sans précision »)", () => {
    expect(
      findBulletRuns([bullet(600, { char: "▪" }), bullet(580, { char: "▪", line: "manquant • Sans précision" })]),
    ).toEqual([{ start: 0, end: 1, items: [[0], [1]], isOrdered: false }]);
  });
});

describe("a lone number before its list (family of 17/12/2026, 38-SOP p6)", () => {
  const numbered = (text: string, left = 56.7, textLeft = 78): ListCandidate => ({
    isIndented: true,
    marker: readMarker(text),
    left,
    textLeft,
  });
  const heading = (): ListCandidate => ({ isIndented: true, marker: undefined, left: 56.7 });

  it("« 7. », a sub-heading, then 8 to 9 at the same number x and text x: a list of one item starting at 7", () => {
    // FAILS WITH (17/12/2026): « expected [ …(3) ] to deeply equal [ …(3) ] », « 7. » a paragraph.
    const c = [numbered("7. The appraiser"), heading(), numbered("8. Once"), numbered("9. The appraisee")];
    expect(collectOrderedPieces(c, 0, 3)).toEqual([
      { kind: "list", first: 7, items: [[0]] },
      { kind: "paragraph", index: 1 },
      { kind: "list", first: 8, items: [[2], [3]] },
    ]);
  });

  it("a number that does not lead into the next list, or set elsewhere: a paragraph", () => {
    const skip = [numbered("6. x"), heading(), numbered("8. Once"), numbered("9. The appraisee")];
    expect(collectOrderedPieces(skip, 0, 3)[0]).toEqual({ kind: "paragraph", index: 0 });
    const elsewhere = [numbered("7. x", 56.7, 90), heading(), numbered("8. Once"), numbered("9. The appraisee")];
    expect(collectOrderedPieces(elsewhere, 0, 3)[0]).toEqual({ kind: "paragraph", index: 0 });
  });
});
