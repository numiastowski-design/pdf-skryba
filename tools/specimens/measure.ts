/** THE MEASURES OF THE SPECIMEN STORE: each case re-read by the reader, the facts its family's condition read on the
 *  case written as its measures: the family's own facts, heard while the reader runs (`./calls.ts`), never a second
 *  reading of the page.
 *  Decides: which call measures a case, how facts become measures and a zone. NOT here: the families (`src/**`), the
 *  readings (`./calls.ts`), the shape of a line (`./schema.ts`). */
import { callReader, isNamedBy, listen, type Call, type CallReader, type Locator } from "./calls";
import { WRITTEN_CASES, type MeasureRange } from "./cases";
import { STORED_FAMILIES, type CaseIdentity, type StoredFamily } from "./families";
import { byCodePoint, roundMeasure, type Measure, type SpecimenLine, type Zone } from "./schema";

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

/** Shorter texts name nothing: a page number, a digit of a note call. */
const MIN_LOCATOR_LENGTH = 4;

/** What a specimen names its case by, beyond its identity: a table's first cell, a chart's alt text, a block's words,
 *  a block's pattern. */
function locatorsOf(specimen: CaseIdentity): Locator[] {
  const found: Locator[] = [];
  const take = (value: unknown): void => {
    if (value instanceof RegExp) found.push(value);
    else if (typeof value === "string" && value.trim().length >= MIN_LOCATOR_LENGTH) found.push(value);
  };
  for (const [key, value] of Object.entries(specimen)) {
    if (key === "file" || key === "date" || key === "why") continue;
    if (Array.isArray(value)) value.forEach(take);
    else take(value);
  }
  return found;
}

const inRange = (measure: Measure | undefined, wanted: MeasureRange): boolean => {
  if (typeof wanted === "boolean" || typeof wanted === "number") return measure === wanted;
  return (
    typeof measure === "number" &&
    (wanted.min === undefined || measure >= wanted.min) &&
    (wanted.max === undefined || measure <= wanted.max)
  );
};

interface Case {
  readonly family: StoredFamily;
  readonly identity: CaseIdentity;
  readonly expected: string;
  readonly source: SpecimenLine["source"];
  readonly where?: Readonly<Record<string, MeasureRange>>;
}

/** The calls that may be the case, all of its family and with its verdict, in the WHOLE reading when the facts tell
 *  the page: those that name the case's page (`pageIndex`), else those whose texts the specimen names; else those the
 *  page adds to the pages before it (`./calls.ts`). */
async function poolOf(reader: CallReader, { family, identity, expected }: Case): Promise<Call[]> {
  const verdict = expected === family.name;
  const mine = (call: Call): boolean => call.family === family.name && call.holds === verdict;
  const whole = (await reader.whole(identity.file)).filter(mine);
  if (whole.some((call) => call.pageIndex !== undefined))
    return whole.filter((call) => call.pageIndex === identity.page - 1);
  const locators = locatorsOf(identity);
  const named = whole.filter((call) => locators.some((locator) => isNamedBy(call, locator)));
  if (named.length > 0) return named;
  return (await reader.page(identity.file, identity.page)).filter(mine);
}

/** The call that measures a case, in its pool: the first whose measures fall in `where` (a written case); else the
 *  first whose texts the specimen names; else the `ordinal`-th (the n-th specimen of one family on one page takes the
 *  n-th call), the first past the end. */
function pickCall(pool: readonly Call[], { identity, where }: Case, ordinal: number): Call | undefined {
  if (where !== undefined)
    return pool.find((call) => Object.entries(where).every(([name, wanted]) => inRange(call.measures[name], wanted)));
  const locators = locatorsOf(identity);
  const named = pool.find((call) => locators.some((locator) => isNamedBy(call, locator)));
  return named ?? pool[ordinal] ?? pool[0];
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
  const calls: Call[] = [];
  const restore = listen(
    families,
    (call) => calls.push(call),
    (args) => ({
      measures: callMeasures(args),
      zone: zoneOf(args[0]),
    }),
  );
  try {
    const reader = callReader(calls);
    const ordinals = new Map<string, number>();
    const lines: SpecimenLine[] = [];
    // A written case or a near miss the family is never asked about: no line can say what it is.
    const unmeasured: string[] = [];
    // By file, in a stable order: the readings of one file serve all its cases, then are dropped.
    const cases = casesOf(families)
      .map((found, index) => ({ found, index }))
      .sort((a, b) => byCodePoint(a.found.identity.file, b.found.identity.file) || a.index - b.index)
      .map(({ found }) => found);
    for (const found of cases) {
      const { family, identity, expected, source } = found;
      const slot = `${family.name}#${identity.file}#${identity.page}#${source}`;
      const ordinal = ordinals.get(slot) ?? 0;
      ordinals.set(slot, ordinal + 1);
      const pool = await poolOf(reader, found);
      const picked = pickCall(pool, found, ordinal);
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
        instances: pool.length,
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
