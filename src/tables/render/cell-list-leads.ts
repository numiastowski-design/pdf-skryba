/**
 * THE MARKER A CELL LINE OPENS ON, read off its glyphs: what `./pdf-cell-lists.ts` builds a cell's lists from. Mirrors the
 * page flow's simple run (`lists/bullet-runs.ts`), whose rules are copied here (the tables own their rules, `./rules.ts`):
 *  - a real bullet (`BULLET_LEAD_CHARS`) set apart from its text (`MARKER_GAP_EM`);
 *  - Word's second-level « o » only set a TAB from its text (`TAB_MIN_FONT_SIZES`): against a plain space, « o » is a word
 *    in four languages of the corpus (07-moj p12-p23, 17/12/2026: 41 « o » items left as text in cells);
 *  - a lone number « 1. » / « 1) » set apart from its text: an ordered item (10-lpc p31, 17/12/2026).
 * A line opening on a marker is « unreadable » when the marker is glued (a bullet only), when it holds a second bullet
 * (bullets side by side), or when its wrapped lines are neither all at the item-text x (a hanging indent) nor all back
 * at the marker x (flush: `../families/flush-cell-bullets.ts` decides). A raised call (« 3rd ») is no wrapped line.
 * NOT here: how markers make lists (`./pdf-cell-lists.ts`). Pure.
 * Called by: `./pdf-cell-lists.ts`.
 */
import type { CellLine } from "./cell-text";
import type { Fragment } from "doc-ir/internal";
import { BULLET_LEAD_CHARS } from "./rules";
import { isItemDash, type DrawnBulletLine } from "../../lists";
import { SAME_LINE_PT } from "../rules";

/** A marker is set apart from its text by more than this share of the text's height: the gap a reader writes as a space
 *  (`./cell-text.ts`, 0.1 em). Below it the marker is glued to its word, and the page flow refuses it too. */
const MARKER_GAP_EM = 0.1;

/** A TAB after the marker: the marker's left to its text's left, in font sizes. Copied, value unchanged, from
 *  `lists/bullet-runs.ts#TAB_MIN_FONT_SIZES` (starting value to calibrate there: items 1.5 to 3 sizes, a word and its
 *  space under 1). Measured in the cells on 17/12/2026: « o » items 1.9 sizes (07-moj p12-p23), « • » 1.5 (10-lpc p33,
 *  07-moj p15), numbers 1.5 (10-lpc p31); « • » glued to a space, 0.8 (10-lpc p26). */
const TAB_MIN_FONT_SIZES = 1;

/** Characters that are a marker only set a TAB from their text: Word's second-level « o ». The dashes are read apart
 *  (`kind: "dash"`, family `lists/dashed-items.ts`, 17/12/2026). */
const TAB_LEAD_CHARS: ReadonlySet<string> = new Set(["o"]);

/** A lone number with its separator. */
const ORDERED_LEAD = /^(\d{1,2})[.)]$/u;

/** A visual line of a logical line opens where the glyphs drop by more than this share of their height: a raised call
 *  rises, a lowered one drops at most 0.2 em (`./rules.ts#SUBSCRIPT_MAX_DROP_EM`), a new line drops a full line pitch. */
const NEW_LINE_DROP_EM = 0.5;

/** The glyph name of a marker the page paints: no text of the page. */
export const PAINTED_MARKER = "painted";

export interface CellLead {
  /** The line without its marker. */
  item: CellLine;
  /** The marker: its glyph, or « #. » / « #) » for a number. */
  glyph: string;
  /** The number of an ordered item. */
  value?: number;
  markerLeft: number;
  textLeft: number;
  /** Its wrapped lines go back under the marker. */
  flush: boolean;
  /** The marker stands a tab from its text. */
  tabbed: boolean;
  /** The marker is a dash: never an item alone (`lists/dashed-items.ts`). */
  dash?: true;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LINE_PT;
const isInk = (fragment: Fragment): boolean => fragment.text.trim() !== "";

/** The left edge of each visual line after the first, read from the line's fragments. */
function wrappedLefts(ink: readonly Fragment[]): number[] {
  const lefts: number[] = [];
  let y = ink[0]?.y;
  for (const fragment of ink) {
    if (y !== undefined && y - fragment.y <= NEW_LINE_DROP_EM * fragment.height) continue;
    y = fragment.y;
    lefts.push(fragment.x);
  }
  return lefts;
}

/** The glyphs of the marker the line opens on, with its kind, or `undefined` when it opens on none. */
function markerOf(
  ink: readonly Fragment[],
): { glyphs: Fragment[]; text: string; kind: "bullet" | "tab" | "number" | "dash" } | undefined {
  const first = ink[0];
  if (first === undefined) return undefined;
  const text = first.text.trim();
  if (BULLET_LEAD_CHARS.has(text)) return { glyphs: [first], text, kind: "bullet" };
  // A dash set apart from a word that is no number (a minus sign): an item when a second one follows (`./pdf-cell-lists.ts`).
  if (isItemDash(text) && !/^\d/u.test(ink[1]?.text ?? "")) return { glyphs: [first], text, kind: "dash" };
  if (TAB_LEAD_CHARS.has(text)) return { glyphs: [first], text, kind: "tab" };
  if (!/^\d/u.test(text)) return undefined;
  const glyphs = [first];
  for (const next of ink.slice(1)) {
    const last = glyphs[glyphs.length - 1]!;
    if (!near(next.y, last.y) || next.x - (last.x + last.width) > MARKER_GAP_EM * last.height) break;
    glyphs.push(next);
  }
  const written = glyphs.map((glyph) => glyph.text.trim()).join("");
  return ORDERED_LEAD.test(written) ? { glyphs, text: written, kind: "number" } : undefined;
}

/**
 * A BULLET THE PAGE PAINTS before the line, not written in its text (`lists/pdf-drawn-bullets.ts`, the page flow's reader,
 * 17/12/2026): dgf-587c284cc386 p3 and p4, a one-column region read flat, three and five items opened by a 3.8 pt disc at
 * 47.2 pt, their text at 59.2 pt; the items came out as the lines of one paragraph. Nothing is removed from the text.
 * The disc's own x is not kept: the item's marker x is set one size left of its text, the same for every item at that
 * text x, so the levels of `./pdf-cell-lists.ts` compare like with like. Its wrapped lines stand at its text (a hanging
 * indent), or the line is no item. Never a lone item: a painted dot alone may be anything.
 */
function paintedLead(
  line: CellLine,
  ink: readonly Fragment[],
  drawn: (line: DrawnBulletLine) => boolean,
): CellLead | undefined {
  const first = ink[0];
  if (first === undefined || !drawn({ y: first.y, fontSize: line.fontSize, left: first.x })) return undefined;
  if (wrappedLefts(ink).some((left) => !near(left, first.x))) return undefined;
  return {
    item: line,
    glyph: PAINTED_MARKER,
    markerLeft: first.x - line.fontSize,
    textLeft: first.x,
    flush: false,
    tabbed: false,
  };
}

/** A line opening on a marker: the line without it, or `"unreadable"`; `undefined` when the line opens on none. */
export function readLead(
  line: CellLine,
  drawn?: (line: DrawnBulletLine) => boolean,
): CellLead | "unreadable" | undefined {
  const fragments = line.fragments ?? [];
  const ink = fragments.filter(isInk);
  const marker = markerOf(ink);
  if (marker === undefined) return drawn === undefined ? undefined : paintedLead(line, ink, drawn);
  // Only a real bullet is unreadable when something is wrong with it: an « o » or a number is then a word.
  const refuse = marker.kind === "bullet" ? "unreadable" : undefined;
  const opener = marker.glyphs[0]!;
  const end = marker.glyphs[marker.glyphs.length - 1]!;
  const first = ink[marker.glyphs.length];
  if (first === undefined || !near(first.y, opener.y)) return refuse;
  if (first.x - (end.x + end.width) <= MARKER_GAP_EM * opener.height) return refuse;
  const tabbed = first.x - opener.x >= TAB_MIN_FONT_SIZES * first.height;
  if (marker.kind === "tab" && !tabbed) return undefined;
  const rest = ink.slice(marker.glyphs.length);
  if (rest.some((fragment) => BULLET_LEAD_CHARS.has(fragment.text.trim()))) return "unreadable";
  const lefts = wrappedLefts(ink);
  const flush = lefts.length > 0 && lefts.every((left) => near(left, opener.x));
  if (!flush && lefts.some((left) => !near(left, first.x))) return "unreadable";
  const kept = fragments.slice(fragments.indexOf(first));
  const text = line.text.trimStart().slice(marker.text.length).trimStart();
  const value = marker.kind === "number" ? Number.parseInt(marker.text, 10) : undefined;
  return {
    item: { ...line, text, left: first.x, fragments: kept },
    glyph: marker.kind === "number" ? `#${marker.text.slice(-1)}` : marker.text,
    ...(value !== undefined ? { value } : {}),
    markerLeft: opener.x,
    textLeft: first.x,
    flush,
    tabbed,
    ...(marker.kind === "dash" ? { dash: true as const } : {}),
  };
}
