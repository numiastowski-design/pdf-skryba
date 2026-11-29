/** Where a cut is legal inside a word of a language: the Knuth-Liang algorithm over the hyph-utf8 tables of TeX.
 *  The tables are the de facto international standard: Unicode UAX #14 only says where a LINE may break and leaves
 *  hyphenation to the language. Deterministic and frozen in the repository; no service is called.
 *  Decides whether « left-right » at a junction is a legal hyphenation point of the joined word; the minima are the
 *  official ones of each table's header, not calibrated here.
 *  Not here: whether a hyphen IS a layout cut, which needs the junction and the document (`./cut-word.ts`). */

import type { LabelLanguage } from "doc-ir/internal";
import { EXCEPTIONS as EN_EXCEPTIONS, PATTERNS as EN_PATTERNS } from "./hyphenation-en";
import { EXCEPTIONS as FR_EXCEPTIONS, PATTERNS as FR_PATTERNS } from "./hyphenation-fr";

interface HyphenationTable {
  /** Pattern letters → inter-letter values (length letters+1), Liang's digits. */
  readonly patterns: ReadonlyMap<string, readonly number[]>;
  readonly longestPatternLength: number;
  /** Exception word (hyphens removed, lower case) → the set of its legal cut offsets; EMPTY SET = never cut. */
  readonly exceptions: ReadonlyMap<string, ReadonlySet<number>>;
  readonly leftMin: number;
  readonly rightMin: number;
}

/** One pattern token (« ab4c ») → its letters and Liang digits (length letters + 1). */
const parsePatternToken = (token: string): [string, number[]] => {
  const letters = token.replace(/\d/gu, "");
  const values = new Array<number>(letters.length + 1).fill(0);
  let position = 0;
  for (const character of token) {
    if (character >= "0" && character <= "9") values[position] = Number(character);
    else position += 1;
  }
  return [letters, values];
};

/** One exception token (« as-so-ciate », or « present » with no cut) → the word and its legal cut offsets. */
const parseExceptionToken = (token: string): [string, Set<number>] => {
  const cuts = new Set<number>();
  let offset = 0;
  for (const piece of token.toLowerCase().split("-").slice(0, -1)) {
    offset += piece.length;
    cuts.add(offset);
  }
  return [token.toLowerCase().replaceAll("-", ""), cuts];
};

const splitTokens = (joined: string): string[] => joined.split(" ").filter((token) => token !== "");

const parseTable = (tokens: string, exceptionTokens: string, leftMin: number, rightMin: number): HyphenationTable => {
  const patterns = new Map<string, readonly number[]>(splitTokens(tokens).map(parsePatternToken));
  let longestPatternLength = 1;
  for (const letters of patterns.keys())
    if (letters.length > longestPatternLength) longestPatternLength = letters.length;
  const exceptions = new Map<string, ReadonlySet<number>>(splitTokens(exceptionTokens).map(parseExceptionToken));
  return { patterns, longestPatternLength, exceptions, leftMin, rightMin };
};

/** The official typesetting minima are each table's own (their file headers), never tuned here. */
const TABLES: Record<LabelLanguage, () => HyphenationTable> = {
  fr: () => parseTable(FR_PATTERNS, FR_EXCEPTIONS, 2, 2),
  en: () => parseTable(EN_PATTERNS, EN_EXCEPTIONS, 2, 3),
};
const tableCache = new Map<LabelLanguage, HyphenationTable>();
/** The table of a language, parsed on first use. */
const loadTable = (language: LabelLanguage): HyphenationTable => {
  const cached = tableCache.get(language);
  if (cached !== undefined) return cached;
  const table = TABLES[language]();
  tableCache.set(language, table);
  return table;
};

/** Liang's overlay: every pattern matching a substring of the dotted word raises its digits; maxima win. */
const computeLiangValues = (table: HyphenationTable, dotted: string): number[] => {
  const values = new Array<number>(dotted.length + 1).fill(0);
  for (let start = 0; start < dotted.length; start++) {
    const stop = Math.min(start + table.longestPatternLength, dotted.length);
    for (let end = start + 1; end <= stop; end++) {
      const patternValues = table.patterns.get(dotted.slice(start, end));
      if (patternValues === undefined) continue;
      for (const [index, value] of patternValues.entries())
        if (value > values[start + index]!) values[start + index] = value;
    }
  }
  return values;
};

/** The legal cut offsets of a word: its exception entry, or else Liang's odd values over the dotted word. */
const findLegalCuts = (table: HyphenationTable, word: string): Set<number> => {
  const exception = table.exceptions.get(word);
  if (exception !== undefined) return new Set(exception);
  const values = computeLiangValues(table, `.${word}.`);
  const cuts = new Set<number>();
  // Value index p of the dotted word sits BEFORE its p-th character; the cut after `offset` letters is p = offset + 1.
  for (let offset = 1; offset < word.length; offset++) if (values[offset + 1]! % 2 === 1) cuts.add(offset);
  return cuts;
};

/** Whether « left-right » is a legal hyphenation point of the joined word, under the language's official minima.
 *  Case is the sentence's, not the word's: the pieces are lowered before the table is read. */
export const buildLegalCutTest = (language: LabelLanguage): ((left: string, right: string) => boolean) => {
  const table = loadTable(language);
  return (left, right) =>
    left.length >= table.leftMin &&
    right.length >= table.rightMin &&
    findLegalCuts(table, `${left}${right}`.toLowerCase()).has(left.length);
};
