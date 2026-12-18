/** THE MEASURES OF THE SPECIMEN STORE: each case re-read by the reader, the facts its family's condition read on the
 *  case's page written as its measures. Nothing is measured here: the reader runs unchanged, and a listener set on the
 *  family's condition (the functions of its object, `./families.ts#StoredFamily.holder`) writes down what it is asked
 *  and what it answers. The family's own facts, never a second reading of the page.
 *  The page of a call: the reader is run on the first `page` pages, then on the first `page - 1`; the calls of the
 *  page are those of the first run the second does not make (same facts, same verdict). A reading that changes an
 *  earlier page once a later one is read (a document-wide pass) lets that earlier page's calls in: where the facts
 *  name their page (`pageIndex`), the others are dropped; elsewhere the bias is accepted and written here.
 *  Decides: which call measures a case, how facts become measures and a zone. NOT here: the families (`src/**`), the
 *  shape of a line (`./schema.ts`). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { extractPdf } from "../../src/extractor/pdf";
import { WRITTEN_CASES, type MeasureRange } from "./cases";
import { STORED_FAMILIES, type CaseIdentity, type StoredFamily } from "./families";
import { byCodePoint, roundMeasure, type Measure, type SpecimenLine, type Zone } from "./schema";

const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures");

/** One question a family's condition was asked while the reader ran. */
interface Call {
  readonly family: string;
  /** The condition held: `true`, or a non-empty set or list (the families that answer with what they take). */
  readonly holds: boolean;
  /** Family, facts and verdict, digested: two calls with the same key are the same call. The facts themselves are not
   *  kept (they hold the page's lines and blocks: a long document's calls filled 4 GB on 18/12/2026). */
  readonly key: string;
  /** The facts as text, kept for a call that holds only: what a specimen's texts are searched in. */
  readonly text: string | undefined;
  readonly measures: Readonly<Record<string, Measure>>;
  readonly zone: Zone | null;
}

/** Past this depth, the facts are written as « … »: a fact deep in a structure is no measure of the case. */
const MAX_TEXT_DEPTH = 4;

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

const holds = (answer: unknown): boolean =>
  answer === true || (answer instanceof Set && answer.size > 0) || (Array.isArray(answer) && answer.length > 0);

/** Sets a listener on every function of every family's object; returns the calls heard and the way back. */
function listen(families: readonly StoredFamily[]): { calls: Call[]; restore: () => void } {
  const calls: Call[] = [];
  const undo: (() => void)[] = [];
  for (const family of families) {
    const holder = family.holder as Record<string, unknown> | undefined;
    if (holder === undefined) continue;
    for (const [key, original] of Object.entries(holder)) {
      if (typeof original !== "function") continue;
      const condition = original as (...args: unknown[]) => unknown;
      const heard = (...args: unknown[]): unknown => {
        const answer = condition(...args);
        const verdict = holds(answer);
        const text = factsText(args);
        calls.push({
          family: family.name,
          holds: verdict,
          key: createHash("sha1").update(`${family.name}\u0000${text}\u0000${verdict}`).digest("base64"),
          text: verdict ? text : undefined,
          measures: callMeasures(args),
          zone: zoneOf(args[0]),
        });
        return answer;
      };
      holder[key] = heard;
      if (holder[key] !== heard) throw new Error(`${family.name}: its object is frozen, no listener can be set`);
      undo.push(() => {
        holder[key] = original;
      });
    }
  }
  return { calls, restore: () => undo.forEach((step) => step()) };
}

/** The calls of one page of one file, through two runs of the reader (kept while the cases stay on one file: a file
 *  has several cases, and the next file's cases drop them). */
function pageReader(calls: Call[]): (file: string, page: number) => Promise<Call[]> {
  const runs = new Map<string, Call[]>();
  let lastFile = "";
  const run = async (file: string, pages: number): Promise<Call[]> => {
    if (file !== lastFile) runs.clear();
    lastFile = file;
    if (pages === 0) return [];
    const known = runs.get(`${file}#${pages}`);
    if (known !== undefined) return known;
    calls.length = 0;
    await extractPdf(new Uint8Array(readFileSync(join(FIXTURES, file))), "en", {
      firstPages: pages,
      pageLimit: 10_000,
    });
    const heard = [...calls];
    runs.set(`${file}#${pages}`, heard);
    return heard;
  };
  return async (file, page) => {
    const before = new Map<string, number>();
    for (const call of await run(file, page - 1)) before.set(call.key, (before.get(call.key) ?? 0) + 1);
    return (await run(file, page)).filter((call) => {
      const left = before.get(call.key) ?? 0;
      if (left > 0) {
        before.set(call.key, left - 1);
        return false;
      }
      const pageIndex = call.measures["pageIndex"];
      return typeof pageIndex !== "number" || pageIndex === page - 1;
    });
  };
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Set) &&
  !(value instanceof Map);

const countOf = (value: unknown): number | undefined =>
  Array.isArray(value) ? value.length : value instanceof Set || value instanceof Map ? value.size : undefined;

/** The measures of one value under `name`: a number or a yes/no as is, a list by its count, an object by its fields
 *  (one level down when `nested`); text and functions left out. */
function measuresOf(name: string, value: unknown, into: Record<string, Measure>, nested: boolean): void {
  const count = countOf(value);
  if (typeof value === "number") {
    if (Number.isFinite(value)) into[name] = roundMeasure(value);
  } else if (typeof value === "boolean") into[name] = value;
  else if (count !== undefined) into[`${name}.count`] = count;
  else if (nested && isPlainObject(value))
    for (const [key, item] of Object.entries(value)) measuresOf(`${name}.${key}`, item, into, false);
}

/** The measures of a call: the fields of its facts, one level of nesting, and each further argument as `argN`, a word
 *  included. */
export function callMeasures(args: readonly unknown[]): Record<string, Measure> {
  const measures: Record<string, Measure> = {};
  const [facts, ...more] = args;
  if (isPlainObject(facts)) for (const [key, value] of Object.entries(facts)) measuresOf(key, value, measures, true);
  more.forEach((value, index) => {
    // A further argument is what the caller already decided (the alignment the general rule read): a word, kept.
    if (typeof value === "string") measures[`arg${index + 1}`] = value;
    else measuresOf(`arg${index + 1}`, value, measures, false);
  });
  return measures;
}

const numbers = (value: Record<string, unknown>, keys: readonly string[]): number[] | undefined => {
  const found = keys.map((key) => value[key]);
  return found.every((item): item is number => typeof item === "number" && Number.isFinite(item)) ? found : undefined;
};

/** The box a value names: edges (`left`, `bottom`, `right`, `top`), extents (`xMin`…, `x0`…), or a line (`left`,
 *  `right`, its baseline `y` and `fontSize`: the band from the baseline up by its size). */
function boxOf(value: unknown): Zone | undefined {
  if (!isPlainObject(value)) return undefined;
  const extents =
    numbers(value, ["left", "bottom", "right", "top"]) ??
    numbers(value, ["xMin", "yMin", "xMax", "yMax"]) ??
    numbers(value, ["x0", "y0", "x1", "y1"]);
  if (extents !== undefined) {
    const [x0, y0, x1, y1] = extents as [number, number, number, number];
    return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
  }
  const line = numbers(value, ["left", "right", "y", "fontSize"]);
  if (line === undefined) return undefined;
  const [left, right, y, size] = line as [number, number, number, number];
  return { x0: left, y0: y, x1: right, y1: y + size };
}

/** The place the facts name: their own box, or the union of the boxes of their fields (a pair of lines); `null` when
 *  they name none. */
export function zoneOf(facts: unknown): Zone | null {
  const boxes = [boxOf(facts), ...(isPlainObject(facts) ? Object.values(facts).map(boxOf) : [])].filter(
    (box): box is Zone => box !== undefined,
  );
  if (boxes.length === 0) return null;
  const union = boxes.reduce((all, box) => ({
    x0: Math.min(all.x0, box.x0),
    y0: Math.min(all.y0, box.y0),
    x1: Math.max(all.x1, box.x1),
    y1: Math.max(all.y1, box.y1),
  }));
  return {
    x0: roundMeasure(union.x0),
    y0: roundMeasure(union.y0),
    x1: roundMeasure(union.x1),
    y1: roundMeasure(union.y1),
  };
}

/** The texts a specimen names its case by, beyond its identity: a table's first cell, a chart's alt text, a block's
 *  words. A call whose facts hold one of them is the case's own. */
function locatorsOf(specimen: CaseIdentity): string[] {
  const texts: string[] = [];
  for (const [key, value] of Object.entries(specimen)) {
    if (key === "file" || key === "date" || key === "why") continue;
    if (typeof value === "string" && value.trim() !== "") texts.push(value);
    if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim() !== "") texts.push(value[0]);
  }
  return texts.map((text) => JSON.stringify(text).slice(1, -1));
}

const inRange = (measure: Measure | undefined, wanted: MeasureRange): boolean => {
  if (typeof wanted === "boolean" || typeof wanted === "number") return measure === wanted;
  return (
    typeof measure === "number" &&
    (wanted.min === undefined || measure >= wanted.min) &&
    (wanted.max === undefined || measure <= wanted.max)
  );
};

/** The call that measures a case, among the page's calls of its family with its verdict: the first whose measures
 *  fall in `where` (a written case); else the first whose facts hold one of the specimen's texts; else the
 *  `ordinal`-th (the n-th specimen of one family on one page takes the n-th call), the first past the end. */
function pickCall(
  calls: readonly Call[],
  locators: readonly string[],
  ordinal: number,
  where: Readonly<Record<string, MeasureRange>> | undefined,
): Call | undefined {
  if (where !== undefined)
    return calls.find((call) => Object.entries(where).every(([name, wanted]) => inRange(call.measures[name], wanted)));
  const named = calls.find((call) => locators.some((text) => call.text?.includes(text) === true));
  return named ?? calls[ordinal] ?? calls[0];
}

interface Case {
  readonly family: StoredFamily;
  readonly identity: CaseIdentity;
  readonly expected: string;
  readonly source: SpecimenLine["source"];
  readonly where?: Readonly<Record<string, MeasureRange>>;
}

function casesOf(families: readonly StoredFamily[]): Case[] {
  const byName = new Map(families.map((family) => [family.name, family]));
  return [
    ...families.flatMap((family) => [
      ...family.specimens.map((identity) => ({
        family,
        identity,
        expected: family.appliesTo(identity) ? family.name : "none",
        source: "family" as const,
      })),
      ...family.nearMisses.map((identity) => ({ family, identity, expected: "none", source: "rejected" as const })),
    ]),
    ...WRITTEN_CASES.map((written) => {
      const family = byName.get(written.family);
      if (family === undefined) throw new Error(`a written case names no family of the store: ${written.family}`);
      return {
        family,
        identity: { file: written.pdf, page: written.page, date: written.date, why: written.why },
        expected: written.expected,
        source: written.source,
        ...(written.where === undefined ? {} : { where: written.where }),
      };
    }),
  ];
}

/** Every line of the store: every case of `./families.ts` and `./cases.ts`, re-read by the reader. */
export async function specimenLines(families: readonly StoredFamily[] = STORED_FAMILIES): Promise<SpecimenLine[]> {
  const { calls, restore } = listen(families);
  try {
    const callsOfPage = pageReader(calls);
    const ordinals = new Map<string, number>();
    const lines: SpecimenLine[] = [];
    // A written case or a near miss the family is never asked about: no line can say what it is.
    const unmeasured: string[] = [];
    // By file, in a stable order: the reader's runs of one file serve all its cases, then are dropped.
    const cases = casesOf(families)
      .map((found, index) => ({ found, index }))
      .sort((a, b) => byCodePoint(a.found.identity.file, b.found.identity.file) || a.index - b.index)
      .map(({ found }) => found);
    for (const { family, identity, expected, source, where } of cases) {
      const verdict = expected === family.name;
      const slot = `${family.name}#${identity.file}#${identity.page}#${source}`;
      const ordinal = ordinals.get(slot) ?? 0;
      ordinals.set(slot, ordinal + 1);
      const heard =
        family.holder === undefined
          ? []
          : (await callsOfPage(identity.file, identity.page)).filter(
              (call) => call.family === family.name && call.holds === verdict,
            );
      const picked = pickCall(heard, locatorsOf(identity), ordinal, where);
      if (source !== "family" && picked === undefined)
        unmeasured.push(`${family.name}, ${identity.file} p${identity.page}`);
      lines.push({
        pdf: identity.file,
        page: identity.page,
        zone: picked?.zone ?? null,
        decision: family.decision,
        family: family.name,
        expected,
        source,
        date: identity.date,
        why: identity.why,
        instances: heard.length,
        measures: picked?.measures ?? {},
      });
    }
    if (unmeasured.length > 0)
      throw new Error(`no call of the family on the page is the case: ${unmeasured.join("; ")}`);
    return lines;
  } finally {
    restore();
  }
}
