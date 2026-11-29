/** A page's content stream read as OPERATORS and their operands (ISO 32000-1 §7.8.2 content streams, §8.9.7 inline
 *  images, §7.2.3 comments).
 *  Decides: where an operand ends and an operator begins (§7.8.2 has no indirect reference here, so a value is
 *  always direct, and a bare word is either `true`, `false`, `null` or an OPERATOR); that an operator we do not
 *  know is kept as it is — this layer reads, it never judges; that an inline image is ONE operator carrying its
 *  dictionary, its binary data skipped and never parsed (§8.9.7: the data ends at a white space, then `EI`, then
 *  a separator — an `EI` glued to other bytes is data, not an end); and the ceilings that make hostile bytes cost
 *  a bounded, linear amount of work.
 *  NOT here: what the operators MEAN (`extractor/pdf-ops.ts` for the operator encoding, `extractor/glyph-positions.ts`
 *  for the text matrices), the resources a name points at, the forms a `Do` draws, the fonts. */

import {
  MAX_CONTENT_NODES,
  MAX_CONTENT_OPERANDS,
  MAX_CONTENT_OPERATORS,
  MAX_INLINE_IMAGE_ENTRIES,
  MAX_TOKEN_BYTES,
} from "./bounds";
import type { PdfDictionary, PdfValue } from "./objects";
import { parseContentValue } from "./parse";
import { PdfObjectsRefusal } from "./refusal";

export interface ContentOperator {
  /** The operator's own letters (`Tj`, `cm`, `BI`), as the stream writes them. */
  readonly operator: string;
  readonly operands: readonly PdfValue[];
}

// §7.2.2 Table 1: the white-space characters, by the standard's own abbreviations.
const NUL = 0x00;
const HT = 0x09;
const LF = 0x0a;
const FF = 0x0c;
const CR = 0x0d;
const SP = 0x20;
const PERCENT_SIGN = 0x25;

/** §7.2.2 Table 1. */
const isWhiteSpace = (byte: number): boolean =>
  byte === SP || byte === LF || byte === CR || byte === HT || byte === FF || byte === NUL;

/** §7.2.2 Table 2 delimiters, which end a keyword as a white space does. */
const isDelimiter = (byte: number): boolean =>
  byte === 0x28 ||
  byte === 0x29 ||
  byte === 0x3c ||
  byte === 0x3e ||
  byte === 0x5b ||
  byte === 0x5d ||
  byte === 0x7b ||
  byte === 0x7d ||
  byte === 0x2f ||
  byte === PERCENT_SIGN;

/** The bytes a VALUE may start with (§7.3): a number, a name, a string, an array, a dictionary. */
const isValueStart = (byte: number): boolean =>
  (byte >= 0x30 && byte <= 0x39) ||
  byte === 0x2b ||
  byte === 0x2d ||
  byte === 0x2e ||
  byte === 0x2f ||
  byte === 0x28 ||
  byte === 0x3c ||
  byte === 0x5b;

/** Past white space and comments (§7.2.3: a comment runs to the end of the line). */
function skipWhiteSpaceAndComments(data: Uint8Array, from: number): number {
  let position = from;
  for (;;) {
    while (position < data.length && isWhiteSpace(data[position] as number)) position += 1;
    if (position >= data.length || data[position] !== PERCENT_SIGN) return position;
    while (position < data.length && data[position] !== LF && data[position] !== CR) position += 1;
  }
}

interface Keyword {
  readonly text: string;
  readonly end: number;
}

/** The run of regular characters at `from`, which is either a bare word operand or an operator. Its length is
 *  capped like the lexer's (`parse.ts`, `MAX_TOKEN_BYTES`): the longest operator of the clause is three bytes,
 *  so binary bytes reaching this path cost a named refusal instead of one multi-megabyte « operator ». */
// TRIED AND LEFT: reading one to three bytes by hand instead of the `Buffer` copy per keyword. The copy costs a fraction
// of a microsecond per operator, at most about a millisecond on a real page, nothing that decides a reading; it would
// only matter for a page near `MAX_CONTENT_OPERATORS`, which is refused anyway.
function readKeyword(data: Uint8Array, from: number): Keyword | undefined {
  let position = from;
  while (position < data.length && !isWhiteSpace(data[position] as number) && !isDelimiter(data[position] as number)) {
    position += 1;
    if (position - from > MAX_TOKEN_BYTES) throw new PdfObjectsRefusal("token-too-long", undefined, from);
  }
  if (position === from) return undefined;
  return { text: Buffer.from(data.subarray(from, position)).toString("latin1"), end: position };
}

/** Where a read ends, and the nodes it makes us retain. */
interface ReadExtent {
  readonly end: number;
  readonly nodes: number;
}

/** §7.3.2 and §7.3.9: the bare words that are values, not operators. */
const BARE_WORDS: Readonly<Record<string, PdfValue>> = {
  true: { kind: "bool", value: true },
  false: { kind: "bool", value: false },
  null: { kind: "null" },
};

/** One key and its value of an inline image dictionary, read at `position` and added to `entries`. */
function readInlineEntry(data: Uint8Array, position: number, entries: Map<string, PdfValue>): ReadExtent {
  if (entries.size >= MAX_INLINE_IMAGE_ENTRIES) throw new PdfObjectsRefusal("inline-image", undefined, position);
  const key = parseContentValue(data, position);
  if (key.value.kind !== "name") throw new PdfObjectsRefusal("inline-image");
  const value = parseContentValue(data, key.end);
  entries.set(key.value.value, value.value);
  return { end: value.end, nodes: key.nodes + value.nodes };
}

/** §8.9.7: the dictionary between `BI` and `ID`, with the NUMBER OF NODES it makes us retain. The whole `BI` counts
 *  as one content node, so both the number of keys (`MAX_INLINE_IMAGE_ENTRIES`) and the weight of the values are
 *  counted here. */
function readInlineImageDict(
  data: Uint8Array,
  from: number,
): { readonly entries: PdfDictionary; readonly dataStart: number; readonly nodes: number } {
  const entries = new Map<string, PdfValue>();
  let nodes = 0;
  let position = from;
  for (;;) {
    position = skipWhiteSpaceAndComments(data, position);
    if (position >= data.length) throw new PdfObjectsRefusal("inline-image");
    if (isValueStart(data[position] as number)) {
      const entry = readInlineEntry(data, position, entries);
      nodes += entry.nodes;
      position = entry.end;
      continue;
    }
    const keyword = readKeyword(data, position);
    if (keyword?.text !== "ID") throw new PdfObjectsRefusal("inline-image");
    // §8.9.7: exactly ONE white-space character separates `ID` from the data — but a CR LF counts as ONE separator,
    // the only tolerance of this reader: a producer that writes CR LF there AND declares `/L` would otherwise make the
    // end of the data fall one byte too early, and a readable page would be refused. A single byte is skipped when it
    // is not a CR LF, without checking whether it is white space: the clause says it is.
    const isCrLf = data[keyword.end] === CR && data[keyword.end + 1] === LF;
    return { entries, dataStart: keyword.end + (isCrLf ? 2 : 1), nodes };
  }
}

/** Where the binary data of an inline image ends: the offset just past its `EI`. */
function findInlineDataEnd(data: Uint8Array, dataStart: number, entries: PdfDictionary): number {
  const declared = entries.get("L") ?? entries.get("Length");
  if (declared?.kind === "number" && Number.isInteger(declared.value) && declared.value >= 0)
    return findDeclaredInlineDataEnd(data, dataStart + declared.value);
  return scanForInlineDataEnd(data, dataStart);
}

/** The `EI` that must follow data of a declared length, `dataEnd` being where that data ends; refused otherwise. */
function findDeclaredInlineDataEnd(data: Uint8Array, dataEnd: number): number {
  const after = skipWhiteSpaceAndComments(data, dataEnd);
  const keyword = readKeyword(data, after);
  if (keyword?.text !== "EI") throw new PdfObjectsRefusal("inline-image");
  return keyword.end;
}

/** §8.9.7: with no declared length, the first white space, `EI` and separator after the data start; refused when
 *  there is none. */
function scanForInlineDataEnd(data: Uint8Array, dataStart: number): number {
  for (let position = dataStart; position + 2 < data.length; position += 1) {
    if (!isWhiteSpace(data[position] as number) || data[position + 1] !== 0x45 || data[position + 2] !== 0x49) continue;
    const after = position + 3;
    if (after === data.length || isWhiteSpace(data[after] as number) || isDelimiter(data[after] as number))
      return after;
  }
  throw new PdfObjectsRefusal("inline-image");
}

/** One operand read at `position`; the refusal says WHERE, since the lexer does not know it is in a content stream. */
function readOperand(data: Uint8Array, position: number, operands: PdfValue[]): ReadExtent {
  checkOperandRoom(operands, position);
  let parsed;
  try {
    parsed = parseContentValue(data, position);
  } catch (error) {
    if (error instanceof PdfObjectsRefusal) throw new PdfObjectsRefusal(error.reason, error.objectNumber, position);
    throw error;
  }
  operands.push(parsed.value);
  // The NUMBER of nodes the operand retains, not 1: `[0 0 0 … 0] TJ` is ONE operand and millions of nodes, and it is
  // what `MAX_CONTENT_NODES` must see.
  return { end: parsed.end, nodes: parsed.nodes };
}

/** One operator, with the operands read so far — or, for `BI`, the inline image read whole (§8.9.7). Returns
 *  where to go on, and the nodes the operator makes us RETAIN beyond itself (an inline image's dictionary). */
function readOperator(
  data: Uint8Array,
  keyword: Keyword,
  operands: readonly PdfValue[],
  ops: ContentOperator[],
): ReadExtent {
  if (ops.length >= MAX_CONTENT_OPERATORS) throw new PdfObjectsRefusal("content-too-long");
  if (keyword.text !== "BI") {
    ops.push({ operator: keyword.text, operands });
    return { end: keyword.end, nodes: 0 };
  }
  const { entries, dataStart, nodes } = readInlineImageDict(data, keyword.end);
  const end = findInlineDataEnd(data, dataStart, entries);
  ops.push({ operator: "BI", operands: [{ kind: "dict", entries }] });
  return { end, nodes };
}

/** Refuses one more operand past `MAX_CONTENT_OPERANDS`. */
function checkOperandRoom(operands: readonly PdfValue[], position: number): void {
  if (operands.length >= MAX_CONTENT_OPERANDS) throw new PdfObjectsRefusal("content-operands", undefined, position);
}

/** What the content stream retains is bounded: see `MAX_CONTENT_NODES`. */
function checkRetainedNodes(nodes: number, position: number): void {
  if (nodes > MAX_CONTENT_NODES) throw new PdfObjectsRefusal("content-too-long", undefined, position);
}

/** The value of a bare word (`true`, `false`, `null`), or `undefined` for any other keyword.
 *  `Object.hasOwn`, never a bare lookup: the token comes from the FILE, and an operator spelled `constructor`
 *  or `__proto__` would otherwise find something on `Object.prototype` and be pushed as if it were a value. */
function readBareWordValue(text: string): PdfValue | undefined {
  return Object.hasOwn(BARE_WORDS, text) ? BARE_WORDS[text] : undefined;
}

/** Every operator of one content stream, in the order it is written. */
export function readContentOperators(data: Uint8Array): readonly ContentOperator[] {
  return tokenizeContent(data).ops;
}

/** The operators of a content stream, and the NODES they retain (operands included): what a cache that keeps them has to price. */
export function tokenizeContent(data: Uint8Array): {
  readonly ops: readonly ContentOperator[];
  readonly nodes: number;
} {
  const ops: ContentOperator[] = [];
  let operands: PdfValue[] = [];
  let position = 0;
  // What we RETAIN, and not what we read: see `MAX_CONTENT_NODES`.
  let nodes = 0;

  while (position < data.length) {
    nodes += 1;
    checkRetainedNodes(nodes, position);
    position = skipWhiteSpaceAndComments(data, position);
    if (position >= data.length) break;

    if (isValueStart(data[position] as number)) {
      const operand = readOperand(data, position, operands);
      nodes += operand.nodes;
      // As for the operator below: a stream may end on its operands, and the loop would exit without looking at what
      // they made it retain.
      checkRetainedNodes(nodes, position);
      position = operand.end;
      continue;
    }

    const keyword = readKeyword(data, position);
    // A lone `]`, `>>` or `}`: the stream is not the grammar of §7.8.2.
    if (keyword === undefined) throw new PdfObjectsRefusal("content-syntax", undefined, position);

    const bareWord = readBareWordValue(keyword.text);
    if (bareWord !== undefined) {
      checkOperandRoom(operands, position);
      operands.push(bareWord);
      position = keyword.end;
      continue;
    }

    const operator = readOperator(data, keyword, operands, ops);
    nodes += operator.nodes;
    // Checked HERE and not at the next turn: an inline image may be the LAST operator of the stream, and the loop
    // would then exit without ever looking at what it made it retain.
    checkRetainedNodes(nodes, position);
    position = operator.end;
    operands = [];
  }

  return { ops, nodes };
}
