/** What an extraction COSTS in work rather than in seconds: calls and volumes, counted deterministically, so a regression
 *  shows up as a number and not as a stopwatch reading.
 *  NOT here: any timing, and no decision — nothing in the extraction branches on these counters.
 *  The counters are those of the PDF path; `pipeline/extraction-cost.test.ts` reads the totals.
 *
 *  WHY NOT TIME. A stopwatch measures the machine as much as the code: the same extraction, run in fresh processes, varies
 *  by a factor of two or more without a line changing. Calls and volumes do not.
 *
 *  WHY THE COUNTS ARE DETERMINISTIC. The extraction draws no randomness and reads no clock (the lint forbids both), and it
 *  is strictly sequential: no `Promise.all`, `race` or `any`. Its collections are iterated in insertion order. The same
 *  document therefore gives the same counters to the unit, however long the run takes.
 *
 *  TWO FAMILIES, WATCHING DIFFERENT THINGS.
 *   A — the entries into the reader (`documentOpens`): a regression that reopens the document or adds a pass makes them rise.
 *   B — the volume walked by our own code (`operatorsWalked`, `glyphFragments`): on an ordinary digital document, where A
 *       is flat, B is where a regression of the glyph walk shows.
 *
 *  WHAT IT WILL NOT SEE: a regression at a constant number of operations (an allocation added in a hot loop, a buffer
 *  copied once too often), a reader that walks the same objects more slowly, and memory pressure. It detects "we do MORE
 *  things", never "each thing costs MORE".
 *
 *  A FIXTURE LIMIT: a set of goldens validates a wrong model when the discriminant of that model is constant across the
 *  set. For each counter, one golden must make it VARY; a counter that no fixture moves only confirms a constant. */

/** The counters of an extraction. Integers, nothing else.
 *
 *  These names are also the keys serialised in `golden/extraction-cost/*.json`. */
export interface ExtractionCost {
  /** Complete analyses of the document by our reader. Only one is needed. */
  documentOpens: number;
  /** Named operators that OUR code walks, cumulated. */
  operatorsWalked: number;
  /** Glyph fragments that OUR code builds, cumulated. */
  glyphFragments: number;
  /** Openings of the document by the embedded-image reader (`pdf-embedded-images.ts`), to read its large images. Zero
   *  without them. The name is from when pdf-lib opened it (until 3.0.0); renaming it would change every cost golden. */
  pdfLibOpens: number;
  /** Large-image paintings read from the PDF structure, once PLACED: decoration and images dropped by a rendered table
   *  are excluded. An object painted twice is read twice. */
  imagesRead: number;
}

export const createExtractionCost = (): ExtractionCost => ({
  documentOpens: 0,
  operatorsWalked: 0,
  glyphFragments: 0,
  pdfLibOpens: 0,
  imagesRead: 0,
});

/** The increment is ALWAYS done at the call site, never in a loop: the
 *  cost of the counter stays proportional to the number of calls, not to the volume. */
export const count = (cost: ExtractionCost | undefined, key: keyof ExtractionCost, by = 1): void => {
  if (cost !== undefined) cost[key] += by;
};

/**
 * What a RISE of each counter means.
 *
 * The failure message is made of this. A message that gives two numbers invites updating the golden; a message that says
 * what the number MEANS forces understanding it first.
 *
 * A golden is a recorded measurement, so its keys only ever move in a commit that moves no number.
 */
export const COUNTERS: Record<keyof ExtractionCost, { rise: string }> = {
  documentOpens: { rise: "le document est analysé plusieurs fois" },
  operatorsWalked: { rise: "notre code parcourt plus d'opérateurs" },
  glyphFragments: { rise: "notre code construit plus de glyphes" },
  pdfLibOpens: { rise: "le document est ouvert plus souvent par le lecteur d'images" },
  imagesRead: { rise: "notre code lit plus d'images dans le PDF" },
};
