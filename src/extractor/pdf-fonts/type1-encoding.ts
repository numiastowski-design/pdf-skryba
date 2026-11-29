/** The BUILT-IN encoding of a Type 1 font program, read from the CLEARTEXT portion of that program
 *  (Adobe, *Adobe Type 1 Font Format*, §2.3 for the cleartext/`eexec` split, §10 for the `/Encoding` array;
 *  ISO 32000-1 §9.6.6.1 for when a PDF font has no `/Encoding` of its own).
 *  WHY IT EXISTS: a SYMBOLIC Type 1 font with no `/Encoding` dictionary carries its encoding nowhere else, so
 *  `./names.ts` abstains and the text is lost — a LaTeX document set in Computer Modern subsets loses its whole body.
 *  THE NARROWNESS IS THE POINT: we read the PostScript header UP TO `eexec` and not one byte beyond. The glyph
 *  outlines stay closed, so no glyph is ever interpreted, and nothing is decrypted.
 *  Decides: the 256 glyph NAMES a program declares; that reading stops at `eexec` (`./bounds.ts#TYPE1_CLEARTEXT_LIMIT`
 *  bounds a program that has none); that a code outside 0-255 is ignored rather than growing the array; and that
 *  anything we cannot read is an ABSTENTION (`undefined`), never a fallback — a wrong encoding would invent words,
 *  which is worse than losing them.
 *  NOT here: what a name means (`./names.ts#textOfGlyphName`), the `/Encoding` DICTIONARY of a PDF font
 *  (`./names.ts#encodingNames`), `/ToUnicode` (`./to-unicode.ts`), the widths, the outlines — which we never read. */

import { TYPE1_CLEARTEXT_LIMIT } from "./bounds";
import { STANDARD_ENCODING } from "./glyph-data";

const NOTDEF = ".notdef";

/** The encodings a Type 1 header may name. Only this one: the others (`ExpertEncoding`…) have no table here, and
 *  naming one we do not hold is an abstention, not an excuse to apply Standard. */
const NAMED_ENCODINGS: Readonly<Record<string, readonly string[]>> = { StandardEncoding: STANDARD_ENCODING };

/** `/Encoding` followed by a bare name and `def`, the whole clause (§10): `/Encoding StandardEncoding def`. */
const NAMED_CLAUSE = /^\s+([A-Za-z]+)\s+def/;

/** One entry of a custom array: `dup <code> /<name> put`. A PostScript name stops at a white space or a delimiter. */
const DUP_ENTRY = /dup\s+(-?\d+)\s*\/([^\s/()<>[\]{}%]+)\s+put/g;

/** The portion of the program we are allowed to read: up to `eexec`, and never more than the ceiling. */
function readCleartextPortion(program: Uint8Array): string {
  const head = program.subarray(0, Math.min(program.length, TYPE1_CLEARTEXT_LIMIT));
  // latin1: the cleartext portion of a Type 1 program is ASCII (§2.3), and latin1 maps every byte to one character,
  // so no byte can be lost or merged on the way in.
  const text = Buffer.from(head).toString("latin1");
  const eexecAt = text.indexOf("eexec");
  return eexecAt < 0 ? text : text.slice(0, eexecAt);
}

/** The 256 glyph names a Type 1 program declares, or `undefined` when it declares none we can read. */
export function readBuiltInType1Encoding(program: Uint8Array): readonly string[] | undefined {
  const cleartext = readCleartextPortion(program);
  const encodingAt = cleartext.indexOf("/Encoding");
  if (encodingAt < 0) return undefined;
  const afterEncoding = cleartext.slice(encodingAt + "/Encoding".length);

  const named = NAMED_CLAUSE.exec(afterEncoding);
  if (named !== null) return readNamedEncoding(named[1]!);
  return readCustomEncoding(afterEncoding);
}

/** §10: the table of an encoding the program names (`/Encoding StandardEncoding def`); `undefined` when we hold none.
 *  `Object.hasOwn`, never a bare lookup: the name comes from the FILE, and `/Encoding toString def` would otherwise find
 *  a function inherited from `Object.prototype` (the same guard as `../pdf-objects/streams.ts#findStreamFilter`). */
function readNamedEncoding(name: string): readonly string[] | undefined {
  if (!Object.hasOwn(NAMED_ENCODINGS, name)) return undefined;
  return [...NAMED_ENCODINGS[name]!];
}

/** §10: the 256 names a custom `/Encoding` array places with its `dup <code> /<name> put` lines; `undefined` when it
 *  places none. */
function readCustomEncoding(afterEncoding: string): readonly string[] | undefined {
  const names: string[] = Array.from({ length: 256 }, () => NOTDEF);
  let placed = 0;
  DUP_ENTRY.lastIndex = 0;
  for (let match = DUP_ENTRY.exec(afterEncoding); match !== null; match = DUP_ENTRY.exec(afterEncoding)) {
    const code = Number(match[1]);
    if (!Number.isInteger(code) || code < 0 || code > 255) continue;
    // A later `put` on the same code wins, as the language says.
    names[code] = match[2]!;
    placed += 1;
  }
  return placed === 0 ? undefined : names;
}
