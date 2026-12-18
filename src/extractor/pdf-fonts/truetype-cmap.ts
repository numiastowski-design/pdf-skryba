/** Which glyph an embedded TrueType program's own `cmap` gives a Unicode code point (OpenType spec, `cmap` table,
 *  formats 4 and 12; sfnt table directory). Read for one purpose only: a second reading of what a glyph IS, beside the
 *  font's `/ToUnicode` (`./double-struck.ts`). No outline is read, and nothing else of the program.
 *  Decides: which subtables count — the Unicode ones only, (3,1) and (3,10) of Windows and every (0,*) — and that a
 *  program we cannot read says nothing (`undefined`), never a glyph. A (3,0) symbol subtable maps private-use codes, not
 *  characters: it is not read.
 *  NOT here: where the program comes from and how a code becomes a glyph id (`./double-struck.ts`). */

/** The glyph a code point maps to in the program's Unicode subtables, or `undefined`. */
export type CmapLookup = (codePoint: number) => number | undefined;

interface Subtable {
  readonly at: number;
  readonly format: number;
}

/** The distinct Unicode subtables tried, at most, in record order (17/12/2026, a bound against a hostile program: a cmap
 *  may list 65 535 records, all pointing at one large table, and each lookup walked it once per record; real fonts
 *  carry two to four Unicode subtables). Records pointing at a subtable already kept are skipped. */
const MAX_CMAP_SUBTABLES = 8;
/** The segments and groups one program's lookups may walk in all (18/12/2026, a bound against a hostile program: 50 000
 *  groups walked for each of 2 000 code points took 26 s); past it, a code point has no glyph. A real text face holds a
 *  few hundred segments. */
const MAX_CMAP_STEPS = 10_000_000;

/** The `cmap` lookup of an sfnt program, or `undefined` when it has no readable Unicode subtable. Each code point is
 *  looked up once: the answer is kept for the next glyph that paints it. */
export function readTrueTypeCmap(bytes: Uint8Array): CmapLookup | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number): number | undefined => (at >= 0 && at + 2 <= bytes.length ? view.getUint16(at) : undefined);
  const u32 = (at: number): number | undefined => (at >= 0 && at + 4 <= bytes.length ? view.getUint32(at) : undefined);
  const cmapAt = findTable(bytes, u16, u32, "cmap");
  if (cmapAt === undefined) return undefined;
  const count = u16(cmapAt + 2) ?? 0;
  const subtables: Subtable[] = [];
  for (let i = 0; i < count && subtables.length < MAX_CMAP_SUBTABLES; i++) {
    const record = cmapAt + 4 + 8 * i;
    const platform = u16(record);
    const encoding = u16(record + 2);
    const offset = u32(record + 4);
    if (platform === undefined || encoding === undefined || offset === undefined) break;
    const isUnicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    const format = u16(cmapAt + offset);
    const at = cmapAt + offset;
    if (isUnicode && (format === 4 || format === 12) && !subtables.some((table) => table.at === at))
      subtables.push({ at, format });
  }
  if (subtables.length === 0) return undefined;
  const known = new Map<number, number | undefined>();
  const steps = { left: MAX_CMAP_STEPS };
  return (codePoint) => {
    if (known.has(codePoint)) return known.get(codePoint);
    let found: number | undefined;
    for (const table of subtables) {
      const glyph =
        table.format === 4
          ? lookupFormat4(table.at, codePoint, u16, steps)
          : lookupFormat12(table.at, codePoint, u32, steps);
      if (glyph !== undefined && glyph !== 0) {
        found = glyph;
        break;
      }
    }
    known.set(codePoint, found);
    return found;
  };
}

/** The offset of a table in the sfnt directory (`numTables` at 4, 16-byte records from 12). */
function findTable(
  bytes: Uint8Array,
  u16: (at: number) => number | undefined,
  u32: (at: number) => number | undefined,
  tag: string,
): number | undefined {
  const count = u16(4) ?? 0;
  for (let i = 0; i < count; i++) {
    const record = 12 + 16 * i;
    if (record + 16 > bytes.length) return undefined;
    const name = String.fromCharCode(bytes[record]!, bytes[record + 1]!, bytes[record + 2]!, bytes[record + 3]!);
    if (name === tag) return u32(record + 8);
  }
  return undefined;
}

/** Format 4: segments of BMP code points, each with `idDelta` and `idRangeOffset`. */
function lookupFormat4(
  at: number,
  codePoint: number,
  u16: (at: number) => number | undefined,
  steps: { left: number },
): number | undefined {
  if (codePoint > 0xffff) return undefined;
  const segments = (u16(at + 6) ?? 0) / 2;
  const ends = at + 14;
  const starts = ends + 2 * segments + 2;
  const deltas = starts + 2 * segments;
  const rangeOffsets = deltas + 2 * segments;
  for (let i = 0; i < segments && steps.left-- > 0; i++) {
    const end = u16(ends + 2 * i);
    if (end === undefined) return undefined;
    if (codePoint > end) continue;
    const start = u16(starts + 2 * i);
    const delta = u16(deltas + 2 * i);
    const rangeOffset = u16(rangeOffsets + 2 * i);
    if (start === undefined || delta === undefined || rangeOffset === undefined || codePoint < start) return undefined;
    if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
    const glyph = u16(rangeOffsets + 2 * i + rangeOffset + 2 * (codePoint - start));
    return glyph === undefined || glyph === 0 ? undefined : (glyph + delta) & 0xffff;
  }
  return undefined;
}

/** Format 12: groups of code points mapped to consecutive glyphs. */
function lookupFormat12(
  at: number,
  codePoint: number,
  u32: (at: number) => number | undefined,
  steps: { left: number },
): number | undefined {
  const groups = u32(at + 12) ?? 0;
  for (let i = 0; i < groups && steps.left-- > 0; i++) {
    const group = at + 16 + 12 * i;
    const start = u32(group);
    const end = u32(group + 4);
    const glyph = u32(group + 8);
    if (start === undefined || end === undefined || glyph === undefined) return undefined;
    if (codePoint >= start && codePoint <= end) return glyph + (codePoint - start);
  }
  return undefined;
}
