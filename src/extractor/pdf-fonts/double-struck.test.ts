import { describe, expect, it } from "vitest";

import type { PdfDictionary, PdfValue } from "../pdf-objects/objects";
import { confirmDoubleStruck, foldDoubleStruck, hasDoubleStruck, normalizeKeepingDoubleStruck } from "./double-struck";
import { readTrueTypeCmap } from "./truetype-cmap";

describe("double-struck letters", () => {
  // FAILS WITH (17/12/2026): Error: Cannot find module './double-struck' imported from …/pdf-fonts/double-struck.test.ts
  it("knows the double-struck letters, the letterlike ones included, and nothing else", () => {
    expect(hasDoubleStruck("Ensemble ℂ")).toBe(true);
    expect(hasDoubleStruck("𝕌n")).toBe(true);
    expect(hasDoubleStruck("𝟘")).toBe(true);
    expect(hasDoubleStruck("ℎ 𝑥 ﬁ C")).toBe(false);
  });

  it("keeps a double-struck letter through the NFKC of the published text, and folds all the rest", () => {
    expect(normalizeKeepingDoubleStruck("ﬁn ℂ 𝕌n ℤ² Ａ")).toBe("fin ℂ 𝕌n ℤ2 A");
    expect(normalizeKeepingDoubleStruck("e\u0301")).toBe("é");
  });

  it("folds a double-struck letter to its plain letter when it is not confirmed", () => {
    expect(foldDoubleStruck("ℂ et 𝕌n")).toBe("C et Un");
  });
});

/** A minimal sfnt holding only a `cmap` table with the given subtables (OpenType `cmap`, formats 4 and 12). */
function sfnt(subtables: { platform: number; encoding: number; body: number[] }[]): Uint8Array {
  const u16 = (v: number): number[] => [(v >> 8) & 255, v & 255];
  const u32 = (v: number): number[] => [...u16(Math.floor(v / 65536)), ...u16(v & 65535)];
  const headerSize = 4 + 8 * subtables.length;
  let offset = headerSize;
  const records: number[] = [];
  for (const table of subtables) {
    records.push(...u16(table.platform), ...u16(table.encoding), ...u32(offset));
    offset += table.body.length;
  }
  const cmap = [...u16(0), ...u16(subtables.length), ...records, ...subtables.flatMap((table) => table.body)];
  const directory = [...u32(0x00010000), ...u16(1), ...u16(16), ...u16(0), ...u16(0)];
  const record = [0x63, 0x6d, 0x61, 0x70, ...u32(0), ...u32(12 + 16), ...u32(cmap.length)];
  return new Uint8Array([...directory, ...record, ...cmap]);
}

const u16 = (v: number): number[] => [(v >> 8) & 255, v & 255];
const u32 = (v: number): number[] => [...u16(Math.floor(v / 65536)), ...u16(v & 65535)];

/** Format 4, one segment [start, end] with an idDelta, plus the closing 0xFFFF segment. */
const format4 = (start: number, end: number, delta: number): number[] => {
  const segX2 = 4;
  return [
    ...u16(4),
    ...u16(16 + 4 * segX2),
    ...u16(0),
    ...u16(segX2),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...u16(end),
    ...u16(0xffff),
    ...u16(0),
    ...u16(start),
    ...u16(0xffff),
    ...u16(delta & 0xffff),
    ...u16(1),
    ...u16(0),
    ...u16(0),
  ];
};

/** Format 12, one group [start, end] → startGlyph. */
const format12 = (start: number, end: number, glyph: number): number[] => [
  ...u16(12),
  ...u16(0),
  ...u32(28),
  ...u32(0),
  ...u32(1),
  ...u32(start),
  ...u32(end),
  ...u32(glyph),
];

describe("readTrueTypeCmap", () => {
  it("reads the glyph of a BMP code point (format 4) and of a supplementary one (format 12)", () => {
    const font = sfnt([
      { platform: 3, encoding: 1, body: format4(0x2102, 0x2102, 1319 - 0x2102) },
      { platform: 3, encoding: 10, body: format12(0x1d54c, 0x1d54c, 2428) },
    ]);
    const glyphOf = readTrueTypeCmap(font);
    expect(glyphOf?.(0x2102)).toBe(1319);
    expect(glyphOf?.(0x1d54c)).toBe(2428);
    expect(glyphOf?.(0x43)).toBeUndefined();
  });

  it("says nothing of a program it cannot read: no cmap, cut bytes, a symbol subtable only", () => {
    expect(readTrueTypeCmap(new Uint8Array([0, 1, 0, 0]))).toBeUndefined();
    expect(
      readTrueTypeCmap(sfnt([{ platform: 3, encoding: 1, body: format4(0x41, 0x41, 1) }]).slice(0, 40))?.(0x41),
    ).toBeUndefined();
    expect(
      readTrueTypeCmap(sfnt([{ platform: 3, encoding: 0, body: format4(0xf041, 0xf041, 1) }]))?.(0xf041),
    ).toBeUndefined();
  });
});

describe("readTrueTypeCmap on a hostile program", () => {
  /** A cmap of `records` Unicode records, all pointing at ONE format-12 table of `groups` groups none of which maps
   *  U+2102. */
  const pointingAtOne = (records: number, groups: number): Uint8Array => {
    const tableAt = 4 + 8 * records;
    const table = [...u16(12), ...u16(0), ...u32(16 + 12 * groups), ...u32(0), ...u32(groups)];
    for (let group = 0; group < groups; group += 1)
      table.push(...u32(0x30000 + 2 * group), ...u32(0x30000 + 2 * group), ...u32(5));
    const cmap = [...u16(0), ...u16(records)];
    for (let record = 0; record < records; record += 1) cmap.push(...u16(3), ...u16(10), ...u32(tableAt));
    cmap.push(...table);
    const directory = [...u32(0x00010000), ...u16(1), ...u16(16), ...u16(0), ...u16(0)];
    const entry = [0x63, 0x6d, 0x61, 0x70, ...u32(0), ...u32(12 + 16), ...u32(cmap.length)];
    return new Uint8Array([...directory, ...entry, ...cmap]);
  };

  it("65 535 records pointing at one table of 2 000 groups, ten lookups of one letter: under 1 s", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 35899.416099999995 to be less than 1000 — 36 s: every lookup
    // walked the one table once per record.
    const glyphOf = readTrueTypeCmap(pointingAtOne(65_535, 2000));
    const started = performance.now();
    for (let painted = 0; painted < 10; painted += 1) expect(glyphOf?.(0x2102)).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(1000);
  }, 120_000);

  it("tries the first eight distinct Unicode subtables only", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 1319 to be undefined — every subtable was tried.
    const misses = Array.from({ length: 8 }, () => ({ platform: 3, encoding: 1, body: format4(0x41, 0x41, 1) }));
    const font = sfnt([...misses, { platform: 3, encoding: 1, body: format4(0x2102, 0x2102, 1319 - 0x2102) }]);
    expect(readTrueTypeCmap(font)?.(0x2102)).toBeUndefined();
    expect(readTrueTypeCmap(font)?.(0x41)).toBe(0x42);
  });
});

describe("confirmDoubleStruck: two readings must agree", () => {
  const program = sfnt([{ platform: 3, encoding: 1, body: format4(0x2102, 0x2102, 1319 - 0x2102) }]);
  const name = (value: string): PdfValue => ({ kind: "name", value });
  const fontFile: PdfValue = { kind: "stream", dictionary: new Map(), start: 0, length: program.length };
  const type0 = (cidFont: Record<string, PdfValue>): PdfDictionary =>
    new Map<string, PdfValue>([
      ["Subtype", name("Type0")],
      ["Encoding", name("Identity-H")],
      ["DescendantFonts", { kind: "array", items: [{ kind: "dict", entries: new Map(Object.entries(cidFont)) }] }],
    ]);
  const reader = {
    resolve: (value: PdfValue | undefined) => value,
    resolveDictionary: (value: PdfValue | undefined) => (value?.kind === "dict" ? value.entries : undefined),
    readStreamBytes: () => program,
  };
  const withProgram = type0({
    Subtype: name("CIDFontType2"),
    FontDescriptor: { kind: "dict", entries: new Map([["FontFile2", fontFile]]) },
  });
  const textOf = (code: number): string | undefined => (code === 1319 || code === 7 ? "ℂ" : "a");

  it("keeps ℂ when the program maps U+2102 to the glyph the code paints", () => {
    expect(confirmDoubleStruck(reader, withProgram, textOf)(1319)).toBe("ℂ");
  });

  it("folds ℂ to C when the program maps U+2102 to another glyph", () => {
    expect(confirmDoubleStruck(reader, withProgram, textOf)(7)).toBe("C");
  });

  it("folds ℂ to C when there is no program, or a /CIDToGIDMap stream, and never touches other text", () => {
    const noProgram = type0({ Subtype: name("CIDFontType2") });
    expect(confirmDoubleStruck(reader, noProgram, textOf)(1319)).toBe("C");
    const mapped = type0({
      Subtype: name("CIDFontType2"),
      CIDToGIDMap: fontFile,
      FontDescriptor: { kind: "dict", entries: new Map([["FontFile2", fontFile]]) },
    });
    expect(confirmDoubleStruck(reader, mapped, textOf)(1319)).toBe("C");
    expect(confirmDoubleStruck(reader, withProgram, textOf)(2)).toBe("a");
  });

  it("reads each code once, however often it is painted", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 200 to be 2 // Object.is equality — each painted glyph read its
    // code again, and looked its letters up in the program again.
    let reads = 0;
    const counted = (code: number): string | undefined => {
      reads += 1;
      return textOf(code);
    };
    const confirmed = confirmDoubleStruck(reader, withProgram, counted);
    for (let painted = 0; painted < 100; painted += 1) expect([confirmed(1319), confirmed(7)]).toEqual(["ℂ", "C"]);
    expect(reads).toBe(2);
  });
});
