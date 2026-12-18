/** WHAT THE FAMILIES ARE ASKED WHILE THE READER RUNS: a listener set on each family's condition (the functions of its
 *  object, `./families.ts#StoredFamily.holder`) writes down the facts it is handed and its answer, then hands the
 *  answer back unchanged. The reader runs as it always does; nothing is measured here.
 *  Two readings of a document: WHOLE (every page, as the product reads it), and the first `page` pages against the
 *  first `page - 1` (the calls the page adds). The whole reading is the true one: some decisions wait for the whole
 *  document (an alignment reads the body's text area, a heading the headings after it), and a document cut after the
 *  page decides them otherwise (18/12/2026: 55-PA p3's alignment families held only once p26 was read; 51 p1's
 *  contents entries only with the pages after it). The cut readings only place a call that names neither its page nor
 *  any text of its case (a grid's counts, a chart's shares).
 *  Decides: what a call keeps, and the calls of a case's page. NOT here: which call measures a case (`./measure.ts`). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { extractPdf } from "../../src/extractor/pdf";
import type { StoredFamily } from "./families";
import type { Measure, Zone } from "./schema";

const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures");

/** One question a family's condition was asked. */
export interface Call {
  readonly family: string;
  /** The condition held: `true`, or a non-empty set or list (the families that answer with what they take). */
  readonly holds: boolean;
  /** Family, facts and verdict, digested: two calls with the same key are the same call. The facts themselves are not
   *  kept (they hold the page's lines and blocks: a long document's calls filled 4 GB on 18/12/2026). */
  readonly key: string;
  /** The texts the facts hold, three levels down at most (a block's lines, not their runs): where a specimen's texts
   *  are searched. */
  readonly words: readonly string[];
  /** The page the facts name (`pageIndex`, from 0), when they name one. */
  readonly pageIndex: number | undefined;
  readonly measures: Readonly<Record<string, Measure>>;
  readonly zone: Zone | null;
}

/** Past this depth, the facts are written as « … »: a fact deep in a structure is no measure of the case. */
const MAX_TEXT_DEPTH = 4;
/** Texts deeper than this are the pieces of a line (its runs), the line's own text already kept. */
const MAX_WORDS_DEPTH = 3;

/** The facts as text, keys in their own order (the reader's order is stable), sets and maps as lists, functions and
 *  cycles as markers. */
function factsText(value: unknown, depth = 0, seen = new WeakSet<object>()): string {
  if (typeof value === "function") return '"<fn>"';
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : `"${String(value)}"`;
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (seen.has(value)) return '"<cycle>"';
  if (depth >= MAX_TEXT_DEPTH) return '"…"';
  seen.add(value);
  const inner = (item: unknown): string => factsText(item, depth + 1, seen);
  let text: string;
  if (value instanceof RegExp) text = JSON.stringify(String(value));
  else if (Array.isArray(value)) text = `[${value.map(inner).join(",")}]`;
  else if (value instanceof Set || value instanceof Map) text = `[${[...value].map(inner).join(",")}]`;
  else
    text = `{${Object.entries(value)
      .map(([key, item]) => `${JSON.stringify(key)}:${inner(item)}`)
      .join(",")}}`;
  seen.delete(value);
  return text;
}

/** The texts of the facts, in order. */
function wordsOf(value: unknown, depth = 0, into: string[] = []): string[] {
  if (typeof value === "string") {
    if (value.trim() !== "") into.push(value);
  } else if (value !== null && typeof value === "object" && depth < MAX_WORDS_DEPTH && !(value instanceof RegExp))
    for (const item of value instanceof Map
      ? value.values()
      : Array.isArray(value) || value instanceof Set
        ? value
        : Object.values(value))
      wordsOf(item, depth + 1, into);
  return into;
}

const holds = (answer: unknown): boolean =>
  answer === true || (answer instanceof Set && answer.size > 0) || (Array.isArray(answer) && answer.length > 0);

/** Sets a listener on every function of every family's object; `heard` receives each call; returns the way back. */
export function listen(
  families: readonly StoredFamily[],
  heard: (call: Call) => void,
  measure: (args: readonly unknown[]) => { measures: Record<string, Measure>; zone: Zone | null },
): () => void {
  const undo: (() => void)[] = [];
  for (const family of families) {
    const holder = family.holder as Record<string, unknown>;
    for (const [key, original] of Object.entries(holder)) {
      if (typeof original !== "function") continue;
      const condition = original as (...args: unknown[]) => unknown;
      const listener = (...args: unknown[]): unknown => {
        const answer = condition(...args);
        const verdict = holds(answer);
        const pageIndex = (args[0] as { pageIndex?: unknown } | undefined)?.pageIndex;
        heard({
          family: family.name,
          holds: verdict,
          key: createHash("sha1")
            .update(`${family.name}\u0000${factsText(args)}\u0000${verdict}`)
            .digest("base64"),
          words: wordsOf(args[0]),
          pageIndex: typeof pageIndex === "number" ? pageIndex : undefined,
          ...measure(args),
        });
        return answer;
      };
      holder[key] = listener;
      if (holder[key] !== listener) throw new Error(`${family.name}: its object is frozen, no listener can be set`);
      undo.push(() => {
        holder[key] = original;
      });
    }
  }
  return () => undo.forEach((step) => step());
}

export interface CallReader {
  /** Every call of the whole document. */
  readonly whole: (file: string) => Promise<readonly Call[]>;
  /** The calls the page adds to the pages before it, the document cut after it. */
  readonly page: (file: string, page: number) => Promise<readonly Call[]>;
}

/** The readings of a file, kept while the cases stay on one file (a file has several cases; the next file drops
 *  them). `calls` is where the listener writes. */
export function callReader(calls: Call[]): CallReader {
  const runs = new Map<number, Call[]>();
  let lastFile = "";
  const run = async (file: string, pages: number | undefined): Promise<Call[]> => {
    if (file !== lastFile) runs.clear();
    lastFile = file;
    if (pages === 0) return [];
    const known = runs.get(pages ?? -1);
    if (known !== undefined) return known;
    calls.length = 0;
    await extractPdf(new Uint8Array(readFileSync(join(FIXTURES, file))), "en", {
      pageLimit: 10_000,
      ...(pages === undefined ? {} : { firstPages: pages }),
    });
    const heard = [...calls];
    runs.set(pages ?? -1, heard);
    return heard;
  };
  return {
    whole: (file) => run(file, undefined),
    page: async (file, page) => {
      const before = new Map<string, number>();
      for (const call of await run(file, page - 1)) before.set(call.key, (before.get(call.key) ?? 0) + 1);
      return (await run(file, page)).filter((call) => {
        const left = before.get(call.key) ?? 0;
        if (left === 0) return true;
        before.set(call.key, left - 1);
        return false;
      });
    },
  };
}

/** What a specimen names its case by: a text the facts hold, or a pattern one of them (or all of them, joined) meets. */
export type Locator = string | RegExp;

const folded = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** Whether the call's facts hold the case a locator names. */
export function isNamedBy(call: Call, locator: Locator): boolean {
  if (typeof locator === "string") return call.words.some((word) => folded(word).includes(folded(locator)));
  const texts = [...call.words.map(folded), folded(call.words.join(" "))];
  return texts.some((text) => locator.test(text));
}
