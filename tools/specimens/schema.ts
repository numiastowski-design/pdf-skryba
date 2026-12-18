/** THE SPECIMEN STORE (decided by the owner on 17/12/2026, `drive2confluence/docs/TRAJECTOIRE.md`, « Entre les deux »):
 *  every case a decision was taught on, one line per case in `specimens/<decision>.jsonl`, ready for the small embedded
 *  model the families will one day train. A line holds the case's identity (written by hand, or read from a family's
 *  own specimens) and the measures the reader takes on it (written by `./generate.ts`, never by hand).
 *  Development only: nothing under `tools/` is published (`package.json#files`).
 *  Decides: the shape of a line and its text (key order, rounding). NOT here: the measuring (`./measure.ts`). */

/** A box in PDF points, the PDF's own space (y up). */
export interface Zone {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Where the case comes from: a family's specimen (a positive case), a false case refused during a sweep (a negative
 *  case), a defect the owner validated in review with the decision expected. */
export type SpecimenSource = "family" | "rejected" | "review";

/** A measure: a number or a yes/no the family's condition reads, or the word its caller hands it with the facts (the
 *  alignment the general rule read). */
export type Measure = number | boolean | string;

export interface SpecimenLine {
  /** Under `fixtures/`. */
  readonly pdf: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The place the measures were taken on, when the family's facts carry one; `null` when they hold no place (a count,
   *  a share, a list of lines without heights). For a pair of lines: the band from the lower baseline to the upper one
   *  plus its font size. */
  readonly zone: Zone | null;
  /** The kind of decision, the name of the file the line is in. */
  readonly decision: string;
  /** The family the case speaks of: the one that decides it, or the one that refused it. */
  readonly family: string;
  /** The right decision: the family's name when it must apply, `none` when it must not (a near miss, a refused case, a
   *  specimen a family keeps to show what it must leave alone). */
  readonly expected: string;
  readonly source: SpecimenSource;
  /** YYYY-MM-DD, when the case was decided. */
  readonly date: string;
  readonly why: string;
  /** How many times the family's condition gave this verdict on the page: the measures are those of the first one that
   *  matched the case (`./measure.ts#pickCall`). 0: the condition never gave it there, and the measures are empty. */
  readonly instances: number;
  /** The facts the family's condition read, by name, nested facts as « outer.inner », a list by its count
   *  (« lines.count »). The text of the page is left out. */
  readonly measures: Readonly<Record<string, Measure>>;
}

/** Measures keep three decimals: past them, a difference is noise of the arithmetic, not of the page. */
export const roundMeasure = (value: number): number => Math.round(value * 1000) / 1000;

/** Text order by code point: the same on every machine, whatever its locale. */
export const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** One line of a `.jsonl` file: fixed key order, measures sorted by name, so that a regeneration that changes nothing
 *  changes no byte. */
export function lineText(line: SpecimenLine): string {
  const measures = Object.fromEntries(Object.entries(line.measures).sort(([a], [b]) => byCodePoint(a, b)));
  return JSON.stringify({
    pdf: line.pdf,
    page: line.page,
    zone: line.zone,
    decision: line.decision,
    family: line.family,
    expected: line.expected,
    source: line.source,
    date: line.date,
    why: line.why,
    instances: line.instances,
    measures,
  });
}

/** The order of the lines in a file: by family, PDF, page, source, then expected decision and reason. */
export function compareLines(a: SpecimenLine, b: SpecimenLine): number {
  return (
    byCodePoint(a.family, b.family) ||
    byCodePoint(a.pdf, b.pdf) ||
    a.page - b.page ||
    byCodePoint(a.source, b.source) ||
    byCodePoint(a.expected, b.expected) ||
    byCodePoint(a.why, b.why)
  );
}

/** The text of each decision file, by decision, lines sorted, one per line, a final newline. */
export function fileTexts(lines: readonly SpecimenLine[]): Map<string, string> {
  const byDecision = new Map<string, SpecimenLine[]>();
  for (const line of lines) {
    const same = byDecision.get(line.decision);
    if (same === undefined) byDecision.set(line.decision, [line]);
    else same.push(line);
  }
  return new Map(
    [...byDecision.entries()]
      .sort(([a], [b]) => byCodePoint(a, b))
      .map(([decision, same]) => [
        decision,
        [...same]
          .sort(compareLines)
          .map((line) => `${lineText(line)}\n`)
          .join(""),
      ]),
  );
}

/** The lines of a `.jsonl` text. */
export const parseLines = (text: string): SpecimenLine[] =>
  text
    .split("\n")
    .filter((row) => row.trim() !== "")
    .map((row) => JSON.parse(row) as SpecimenLine);
