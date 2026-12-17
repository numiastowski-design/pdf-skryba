/** FAMILY « TYPED MARKER RUN » (17/12/2026): a list whose marker is TYPED in the text, glued to its words in one text run
 *  (« • Review coverage… », « 1. Compare the main topic… »), not set off as a run of its own. The two other list rules
 *  never take it: the simple run reads a marker that is a run of its own (`./bullet-runs.ts`), the indented run wants an
 *  indent and refuses bullets (`./list.ts#findListRuns`). Such items were published as paragraphs keeping « • » or « 1. »
 *  as characters (sample_6166, sample_4086, sample_8876 of the cracked-PDF corpus: every item at the body's own margin,
 *  one text run a line).
 *
 *  CONDITION, measured facts only. Consecutive paragraph blocks, at least `MIN_ITEMS`, each opening on a typed marker:
 *   - its first text run opens on a bullet of `TYPED_BULLETS` or a number of one or two digits with « . » or « ) »,
 *     then a blank, then its words: the marker is glued in the run (a marker that is a run of its own is the simple
 *     run's);
 *   - every item's marker at one x (`SAME_LINE_PT`);
 *   - every wrapped line of every item at ONE x, at or right of the markers' (typed text wraps flush; a hanging indent
 *     is allowed if all items share it): two different wrap edges are two readings that disagree, and the run abstains;
 *   - bullets: one glyph for the whole run, never twice in one item; numbers: they follow exactly, first, first+1…;
 *   - no contents entry (leader dots and a page number: `paragraphs/pdf-line-breaks.ts#endsWithPageLeader`).
 *  The two readings: the TEXT (a bullet character or a number, the same for every item) and the GEOMETRY (the line reader
 *  opened a block at each marker, all markers on one x, all wraps on one x).
 *  DECISION: one list, the marker removed from each item (the list draws it); an ordered run keeps the document's own
 *  numbers (`./list.ts#collectOrderedPieces`). Any condition failing: the blocks stay paragraphs, marker kept.
 *  Why reopening what `./list.ts#BULLET` set aside: the bullets read worst there are a symbol font's letter (« x ») and
 *  a dash; neither is in `TYPED_BULLETS`, and the dash stays out (`./list.ts#DASH`).
 *
 *  Specimens (17/12/2026): fixtures/pdf-crackedpdfs/sample_6166.injected.pdf p1 (four « • » items, one line each, at the
 *  body's margin 58.0 pt); sample_4086 p1 (three, 76.0 pt); sample_8876 p1 (three « • » and « 1. »-« 4. », one line
 *  each).
 *  sample_8140 p1 (two columns read as a borderless table, whose cells go through the same paragraph reading: three « • »
 *  and « 1. »-« 4. », wrapped lines flush at 310.6 pt).
 *  NOT here: how a run becomes document blocks (`paragraphs/pdf-paragraphs.ts#groupLists`). Pure. */
import { SAME_LINE_PT } from "./rules";

/** Two items at least: a lone typed bullet is a sentence that opens on a symbol. */
const MIN_ITEMS = 2;
/** The bullets read as themselves in a body font: no letter, no dash, no arrow (an arrow opens a sentence: « → see »). */
const TYPED_BULLETS = "•▪◦‣●◼➢";
const TYPED_BULLET = new RegExp(`^([${TYPED_BULLETS}])\\s+\\S`, "u");
const TYPED_NUMBER = /^(\d{1,2})[.)]\s+\S/u;

/** The pieces of a block's lines this family reads: the text, the left edge, and the line's first run. */
export interface TypedBlockLine {
  text: string;
  left: number;
  lead?: { text: string };
}

export interface TypedLead {
  /** The bullet glyph, or « 1. » style for a number (then `value` is set). */
  glyph: string;
  value?: number;
  markerLeft: number;
  /** The left edge of every line after the first. */
  continuationLefts: number[];
  /** A bullet item holds its own glyph again. */
  hasSecondGlyph: boolean;
}

/** The typed marker a block opens on, or nothing: see the condition above. */
export function readTypedLead(
  lines: readonly TypedBlockLine[],
  isContentsLine: (text: string) => boolean,
): TypedLead | undefined {
  const first = lines[0];
  if (first === undefined || lines.some((line) => isContentsLine(line.text))) return undefined;
  const firstRun = (first.lead?.text ?? first.text).trimStart();
  const bullet = TYPED_BULLET.exec(firstRun);
  const number = bullet === null ? TYPED_NUMBER.exec(firstRun) : null;
  if (bullet === null && number === null) return undefined;
  const glyph = bullet?.[1] ?? "number";
  const after = [first.text.trimStart().slice(1), ...lines.slice(1).map((line) => line.text)].join(" ");
  return {
    glyph,
    ...(number === null ? {} : { value: Number(number[1]) }),
    markerLeft: first.left,
    continuationLefts: lines.slice(1).map((line) => line.left),
    hasSecondGlyph: bullet !== null && after.includes(glyph),
  };
}

export interface TypedRun {
  /** Inclusive. */
  start: number;
  /** Inclusive. */
  end: number;
  isOrdered: boolean;
}

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LINE_PT;

/** Do the leads of one run hold the rule: enough items, one wrap edge at or right of the markers, glyphs or numbers? */
const holds = (leads: readonly TypedLead[]): boolean => {
  const first = leads[0]!;
  const wraps = leads.flatMap((lead) => lead.continuationLefts);
  const edge = wraps[0];
  const isOneWrapEdge =
    edge === undefined || (edge >= first.markerLeft - SAME_LINE_PT && wraps.every((left) => isNear(left, edge)));
  const isCounted =
    first.value === undefined
      ? leads.every((lead) => !lead.hasSecondGlyph)
      : leads.every((lead, k) => lead.value === first.value! + k);
  return leads.length >= MIN_ITEMS && isOneWrapEdge && isCounted;
};

/** The typed marker runs among consecutive blocks: see the rule above. */
export function findTypedMarkerRuns(candidates: readonly { typed?: TypedLead }[]): TypedRun[] {
  const runs: TypedRun[] = [];
  let start = 0;
  while (start < candidates.length) {
    const opening = candidates[start]!.typed;
    if (opening === undefined) {
      start++;
      continue;
    }
    const leads: TypedLead[] = [opening];
    let end = start + 1;
    for (; end < candidates.length; end++) {
      const lead = candidates[end]!.typed;
      if (lead?.glyph !== opening.glyph || !isNear(lead.markerLeft, opening.markerLeft)) break;
      leads.push(lead);
    }
    if (holds(leads)) runs.push({ start, end: end - 1, isOrdered: opening.value !== undefined });
    start = end;
  }
  return runs;
}
