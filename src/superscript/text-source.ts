/** The raised runs of a page's TEXT SOURCE, the runs a conservation check reads (`model/pdf-conservation-source.ts`).
 *  Decides: that a raised run drawn inside one word stands on that word's baseline there.
 *  NOT here: the page's own lines (`./reseat.ts`), nor how the check joins two runs into a word (`doc-ir`).
 *
 *  WHY (49-GrandSoissons-RPQS p5, p12, p13, p15, p18, 18/12/2026). The PDF draws « m », a raised « 3 », « /an » with no white,
 *  and the page says « m³/an ». The check joins two runs when their baselines are within half the FIRST run's size: « m »
 *  to « 3 » (3.96 pt for 11 pt) held, « 3 » to « /an » (3.96 pt for 6.96 pt) did not. Its source read « m3 », « /an », two words;
 *  the page's one word was called glued, and the caller repaired it with a space the document does not have.
 *  DECISION: such a run takes the baseline of the runs around it. Its text, x, width and size stay the drawn ones, so a
 *  white the document leaves (« m³ pour », p26) still parts two words.
 *  Called by: `extractor/pdf.ts`. Pure. */
import { SUPERSCRIPT_MAX_RISE_EM, SUPERSCRIPT_MAX_SIZE_RATIO, SUPERSCRIPT_MIN_RISE_EM } from "./rules";
import type { CallReading } from "./raised-call";

/** Two runs of one line share a baseline within this many points: the line reader's own (`lines/pdf-lines.ts`). */
const SAME_BASELINE_PT = 1;

/** The runs, in their order, each raised run that stands between two runs of one baseline set on it. */
export const withRaisedRunsOnTheirLine = <T extends CallReading & { hasEOL: boolean }>(runs: readonly T[]): T[] =>
  runs.map((run, index) => {
    const before = runs[index - 1];
    const after = runs[index + 1];
    if (before === undefined || after === undefined || before.hasEOL || run.hasEOL) return run;
    const rise = run.y - before.y;
    const isRaisedBetween =
      Math.abs(after.y - before.y) <= SAME_BASELINE_PT &&
      run.x > before.x &&
      after.x > run.x &&
      run.fontSize <= SUPERSCRIPT_MAX_SIZE_RATIO * before.fontSize &&
      rise > SUPERSCRIPT_MIN_RISE_EM * before.fontSize &&
      rise <= SUPERSCRIPT_MAX_RISE_EM * before.fontSize;
    return isRaisedBetween ? { ...run, y: before.y } : run;
  });
