/** The ADVANCE of a glyph, in thousandths of an em (ISO 32000-1 §9.6.2.1 `/Widths` and `/FirstChar`, §9.8.1
 *  `/MissingWidth`, §9.7.4.3 `/W` and `/DW`).
 *  Decides: that a width nothing declares is an ABSTENTION (`undefined`), never a zero and never an average —
 *  a wrong advance moves every glyph after it, which is how words get glued or split; that a CID font's default
 *  is `/DW`, or 1000 when it has none (§9.7.4.3); and that `/W` mixes its two forms (`c [w w w]` and
 *  `cFirst cLast w`) in one array, which is what real files do.
 *  The abstention does not hold for a Type0 font: a composite font gives at least its descendant's `/DW`, because the
 *  caller reads an abstention as 0, which would stack every letter of a line on one point. Simple fonts still abstain.
 *  THE 14 STANDARD FONTS may have no `/Widths`: their metrics are read BY glyph NAME in `./glyph-data.ts` (§9.6.2.2),
 *  with the aliases that producers write (Arial → Helvetica) and the subset prefix removed (§9.6.4).
 *  WHAT WE RETURN, for a Type 3 font as for the others: the value of `/Widths` AS IS, in glyph space; the caller
 *  scales it by `/FontMatrix` (`extractor/glyph-positions.ts`), and scaling here too would double the multiplication.
 *  NOT here: the text a code paints (`./font-text.ts`), the positions (`extractor/glyph-positions.ts`), the font
 *  programs. */

import type { PdfDictionary, PdfValue } from "../pdf-objects/objects";
import { readEncodingChoice, type FontReader } from "./font-text";
import { MAX_CID_WIDTH_ENTRIES } from "./bounds";
import { chargeTableEntries, type TableBudget } from "./table-budget";
import { STANDARD_METRICS } from "./glyph-data";
import { findCidTable } from "./predefined-cmaps";
import { encodingNames, standardFontOf } from "./names";

/** §9.7.4.3: the default advance of a CID font that declares no `/DW`. */
const DEFAULT_CID_WIDTH = 1000;

/** A finite number, references followed; `undefined` for anything else. */
const readNumber = (reader: FontReader, value: PdfValue | undefined): number | undefined => {
  const resolved = reader.resolve(value);
  return resolved?.kind === "number" && Number.isFinite(resolved.value) ? resolved.value : undefined;
};

/** §9.6.6.1: the built-in encoding of the two symbolic standard fonts; `undefined` for the others. */
const readBuiltInEncoding = (standardFont: string): string | undefined => {
  if (standardFont === "Symbol") return "SymbolEncoding";
  if (standardFont === "ZapfDingbats") return "ZapfDingbatsEncoding";
  return undefined;
};

/** §9.6.2.2: a STANDARD font carries no `/Widths` — its metrics are a known datum, read BY GLYPH NAME, so the
 *  encoding in force decides which width a code gets. */
function readStandardWidths(
  reader: FontReader,
  font: PdfDictionary,
  standardFont: string,
): (code: number) => number | undefined {
  const metrics = STANDARD_METRICS.get(standardFont);
  // Symbol and ZapfDingbats have their own built-in encoding (§9.6.6.1); the others fall back on Standard. The
  // encoding is read by `font-text.ts`, the same reading for the text and for the advance, so that both name the
  // same glyph.
  const names = encodingNames(readEncodingChoice(reader, font, readBuiltInEncoding(standardFont)));
  return (code) => {
    const name = code >= 0 && code < 256 ? (names[code] as string) : "";
    return name === "" ? undefined : metrics?.get(name);
  };
}

/** §9.6.2.1: `/Widths` is indexed from `/FirstChar`; `/MissingWidth` answers for a code outside it. */
function readSimpleWidths(reader: FontReader, font: PdfDictionary): (code: number) => number | undefined {
  const firstChar = readNumber(reader, font.get("FirstChar")) ?? 0;
  const widths = reader.resolve(font.get("Widths"));
  const descriptor = reader.resolveDictionary(font.get("FontDescriptor"));
  const missingWidth = readNumber(reader, descriptor?.get("MissingWidth"));
  if (widths?.kind !== "array") {
    // No `/Widths` at all: a standard font answers from its metrics, anything else abstains.
    const baseFont = reader.resolve(font.get("BaseFont"));
    const standardFont = standardFontOf(baseFont?.kind === "name" ? baseFont.value : undefined);
    if (standardFont !== undefined) return readStandardWidths(reader, font, standardFont);
    return () => missingWidth;
  }

  const table = widths.items.map((item) => readNumber(reader, item));
  return (code) => {
    const index = code - firstChar;
    const width = index >= 0 && index < table.length ? table[index] : undefined;
    return width ?? missingWidth;
  };
}

type ResolvedValue = ReturnType<FontReader["resolve"]>;

/** The `/W` table under construction, and what is left of its entry budget. */
interface WidthTable {
  readonly table: Map<number, number>;
  budget: number;
  /** The last CID an entry may concern: 65 535 by default (§9.7.4.2); for a predefined CMap whose table we hold, the
   *  last CID it reaches. */
  readonly highest: number;
}

/** Places one advance, unless the CID is out of reach or the budget is spent. */
function placeWidth(state: WidthTable, cid: number, width: number): void {
  // §9.7.4.2: a CID fits in two bytes; outside this range, nothing is placed. For a predefined CMap whose table we
  // hold, nothing beyond the last CID that table reaches either: such an entry is DEAD, no code can ask for it, and
  // paying for it would refuse documents (`/W [0 65535 w]`, fourteen bytes, places 65 536 advances).
  if (cid < 0 || cid > state.highest || state.budget <= 0) return;
  state.budget -= 1;
  state.table.set(cid, width);
}

/** The form `c [w w w]`: one width per CID from `c`. */
function placeWidthList(
  reader: FontReader,
  state: WidthTable,
  start: number,
  list: readonly (PdfValue | undefined)[],
): void {
  for (const [offset, width] of list.entries()) {
    const value = readNumber(reader, width);
    if (value !== undefined) placeWidth(state, start + offset, value);
  }
}

/** The form `cFirst cLast w`: one width for a whole range of CIDs. */
function placeWidthRange(state: WidthTable, first: number, last: number, width: number): void {
  const from = Math.max(first, 0);
  const to = Math.min(last, state.highest);
  for (let cid = from; cid <= to && state.budget > 0; cid += 1) placeWidth(state, cid, width);
}

/** One entry of `/W` starting at `index`; returns where the next one starts. */
function readWidthEntry(reader: FontReader, items: readonly ResolvedValue[], index: number, state: WidthTable): number {
  const first = items[index];
  if (first?.kind !== "number" || !Number.isInteger(first.value)) return index + 1;
  const second = items[index + 1];
  if (second?.kind === "array") {
    placeWidthList(reader, state, first.value, second.items);
    return index + 2;
  }
  const third = items[index + 2];
  if (second?.kind === "number" && third?.kind === "number" && Number.isInteger(second.value)) {
    placeWidthRange(state, first.value, second.value, third.value);
    return index + 3;
  }
  return index + 1;
}

/** The widths of a descendant font, by descendant DICTIONARY (the reader returns one object per indirect object):
 *  several Type0 fonts naming the same descendant read and charge its `/W` once, as `/ToUnicode` is read once per
 *  object. The inner key is the CID ceiling, because it changes the table: one descendant named by an `Identity-H`
 *  font and by a `UniCNS-UCS2-H` one does not hold the same entries. */
const WIDTHS_OF_DESCENDANT = new WeakMap<PdfDictionary, Map<number, (code: number) => number | undefined>>();

/** §9.7.4.3: the `/W` advances of a descendant font, read once per descendant and CID ceiling. */
function readCidWidthsOnce(
  reader: FontReader,
  descendant: PdfDictionary,
  budget: TableBudget | undefined,
  highest = 65_535,
): (code: number) => number | undefined {
  let byCeiling = WIDTHS_OF_DESCENDANT.get(descendant);
  const known = byCeiling?.get(highest);
  if (known !== undefined) return known;
  const widths = readCidWidths(reader, descendant, budget, highest);
  if (byCeiling === undefined) {
    byCeiling = new Map();
    WIDTHS_OF_DESCENDANT.set(descendant, byCeiling);
  }
  byCeiling.set(highest, widths);
  return widths;
}

/** §9.7.4.3: `/W` mixes `c [w w w]` and `cFirst cLast w`; anything else in it is ignored, never guessed. */
function readCidWidths(
  reader: FontReader,
  descendant: PdfDictionary,
  budget: TableBudget | undefined,
  highest: number,
): (code: number) => number | undefined {
  const defaultWidth = readNumber(reader, descendant.get("DW")) ?? DEFAULT_CID_WIDTH;
  const widthArray = reader.resolve(descendant.get("W"));
  // ONE ENTRY BUDGET FOR THE WHOLE ARRAY, not per range (`MAX_CID_WIDTH_ENTRIES`): otherwise the cost is the file size
  // MULTIPLIED by 65 536. And the ranges are clipped to the CID space before the loop: a NEGATIVE START
  // (`-100000000 0 1`, twenty bytes) would otherwise iterate a hundred million times.
  const state: WidthTable = { table: new Map<number, number>(), budget: MAX_CID_WIDTH_ENTRIES, highest };

  if (widthArray?.kind === "array") {
    const items = widthArray.items.map((item) => reader.resolve(item));
    let index = 0;
    while (index < items.length) index = readWidthEntry(reader, items, index, state);
  }
  // The table is kept with the font, for the whole document: its entries are charged to the document's budget.
  chargeTableEntries(budget, state.table.size);

  return (code) => state.table.get(code) ?? defaultWidth;
}

/** The advance of each code of a Type0 font, through its descendant font (§9.7.4.3).
 *  `/W` IS INDEXED BY CID, NOT BY CODE, and the code equals the CID only for `Identity-H/V`. For any other CMap the CID
 *  comes from the CMap (§9.7.5, §9.7.6.2): we hold Adobe's table for TWO predefined collections
 *  (`./cns-cmap-data.ts`, `./jis-cmap-data.ts`) and read the exact CID there; for every other CMap — the legacy
 *  mixed-byte ones, the GB and KS collections, an embedded CMap — `/W` is not read, because returning the advance of
 *  ANOTHER glyph glues or splits words with no refusal to show for it. Those fall back on `/DW`. */
function readType0Widths(
  reader: FontReader,
  font: PdfDictionary,
  budget: TableBudget | undefined,
): (code: number) => number | undefined {
  const encoding = reader.resolve(font.get("Encoding"));
  const isIdentity = encoding?.kind === "name" && encoding.value.startsWith("Identity");
  const descendants = reader.resolve(font.get("DescendantFonts"));
  const descendant = descendants?.kind === "array" ? reader.resolveDictionary(descendants.items[0]) : undefined;
  // An unreadable descendant (absent, empty, not a dictionary) is no reason to abstain: the caller reads an
  // abstention as 0 and stacks every letter on one point. §9.7.4.3 gives 1000 when the file says nothing: the
  // chosen bias, ugly and visible.
  if (descendant === undefined) return () => DEFAULT_CID_WIDTH;
  if (isIdentity) return readCidWidthsOnce(reader, descendant, budget);
  const encodingName = encoding?.kind === "name" ? encoding.value : "";
  return readPredefinedCmapWidths(reader, descendant, encodingName, budget);
}

/** The advance of each code of a Type0 font whose CMap is not `Identity`.
 *  `/W` IS UNUSABLE WITHOUT THE CID, BUT `/DW` IS USABLE: §9.7.4.3 makes `/DW` the default advance of EVERY CID the
 *  font does not list. It is the font's OWN declaration, never another glyph's advance, so the reason for not reading
 *  `/W` does not reach it. Evenly spaced letters are ugly where the real advances vary; stacked letters are WRONG, and
 *  the bias is chosen: ugly and visible rather than wrong and invisible. */
function readPredefinedCmapWidths(
  reader: FontReader,
  descendant: PdfDictionary,
  encodingName: string,
  budget: TableBudget | undefined,
): (code: number) => number | undefined {
  const defaultWidth = readNumber(reader, descendant.get("DW")) ?? DEFAULT_CID_WIDTH;
  // `/W` is not read without the table: reading it charges the document's table budget, so a few fonts declaring
  // `/W [0 65535 1000]` would refuse a document that `/DW` alone publishes. The table is resolved here, once, not for
  // each code a page paints.
  const cidTable = findCidTable(encodingName);
  if (cidTable === undefined) return () => defaultWidth;
  // With the table of a predefined CMap, the code gives the CID, the CID gives `/W`, and the advance is exact.
  const widthOfCid = readCidWidthsOnce(reader, descendant, budget, cidTable.highest);
  return (code) => {
    const cid = cidTable.mapCodeToCid(code);
    return cid === undefined ? defaultWidth : widthOfCid(cid);
  };
}

/** The advance of each code of this font, read once; the function it returns is pure. */
export function readFontWidths(
  reader: FontReader,
  font: PdfDictionary,
  budget?: TableBudget,
): (code: number) => number | undefined {
  const subtype = reader.resolve(font.get("Subtype"));
  if (subtype?.kind === "name" && subtype.value === "Type0") return readType0Widths(reader, font, budget);
  return readSimpleWidths(reader, font);
}
