/** A fraction stacked in a line of text, written in its line: « (c − a)/(b − a) ».
 *  Decides: which items are the two pieces of a short rule and the text beside it (the facts of
 *  `./families/stacked-fraction.ts`, which holds the condition); how the fraction is written: brackets around a piece of
 *  more than one term only. NOT here: which rules a page draws (`grid-page/pdf-grid-rules.ts`).
 *  It abstains, and the page is read as before, when a piece is not one line whole between the bar's ends (an exponent, a
 *  nested fraction, a word going on past the bar), and inside a detected grid, whose cells are read from the glyphs.
 *  The slash and the brackets are ours: the conservation source goes through this same rewriting, so « 1/2 » is one word
 *  on both sides and none is lost, glued or invented.
 *  Called by: `extractor/pdf-stacked-fractions.ts`. */
import { isInBand } from "../layout";
import type { PositionedItem } from "../model";
import { computeMaximum, firstIndexAtLeast } from "../util";
import { STACKED_FRACTION } from "./families/stacked-fraction";
import { SAME_LINE_TOLERANCE, separatorBefore } from "./pdf-lines";

/** A thin horizontal rule of the page. */
interface Bar {
  readonly y: number;
  readonly left: number;
  readonly right: number;
}

/** How far above and below the bar a piece's baseline may lie, in em of the line's text: starting values to calibrate
 *  (51-Programme p7, p8: 0.30 to 0.39 above, 0.79 to 1.05 below; the next line of text from 1.18 above, 1.43 below). */
const REACH_ABOVE_EM = 1;
const REACH_BELOW_EM = 1.35;
/** A piece has no other text of its own line within this white of the bar, in em: else the bar underlines a part of it. */
const LONE_PIECE_EM = 1;
/** An item may pass the bar's end by this much, in em. */
const PAST_BAR_EM = 0.2;

/** Bounds against a hostile page. The text beside a bar is looked for within this height of it, in points; past this many
 *  items looked at on one page, the page keeps its lines as they are. */
const MAX_REACH_PT = 72;
const MAX_VISITS = 400_000;
/** A piece of more items than this is no fraction of a sentence. */
const MAX_PIECE_ITEMS = 40;

const isInk = (item: PositionedItem): boolean => item.text.trim() !== "";
const rightOf = (item: PositionedItem): number => item.x + item.width;
const byY = (a: { readonly y: number }, b: { readonly y: number }): number => a.y - b.y;
const byX = (a: PositionedItem, b: PositionedItem): number => a.x - b.x;

interface Fraction<T> {
  readonly numerator: readonly T[];
  readonly denominator: readonly T[];
  /** The nearest text beside the bar, on the line. */
  readonly host: T;
  readonly bar: Bar;
}

/** One side's items when they are one whole line between the bar's ends, left to right; else `undefined`. */
function pieceOf<T extends PositionedItem>(side: readonly T[], near: readonly T[], bar: Bar, em: number) {
  const first = side[0];
  if (first === undefined || side.length > MAX_PIECE_ITEMS) return undefined;
  const isWhole = side.every(
    (item) =>
      Math.abs(item.y - first.y) <= SAME_LINE_TOLERANCE &&
      item.x >= bar.left - PAST_BAR_EM * em &&
      rightOf(item) <= bar.right + PAST_BAR_EM * em &&
      item.isRotated !== true &&
      item.links === undefined,
  );
  const hasNeighbour = near.some(
    (item) =>
      !side.includes(item) &&
      Math.abs(item.y - first.y) <= SAME_LINE_TOLERANCE &&
      item.x < bar.right + LONE_PIECE_EM * em &&
      rightOf(item) > bar.left - LONE_PIECE_EM * em,
  );
  return isWhole && !hasNeighbour ? [...side].sort(byX) : undefined;
}

const textOf = (piece: readonly PositionedItem[]): string =>
  piece.map((item, index) => separatorBefore(piece, index) + item.text).join("");

/** The fraction a bar draws among the items near it, or `undefined`. */
function fractionAt<T extends PositionedItem>(bar: Bar, near: readonly T[]): Fraction<T> | undefined {
  // The line's text: the nearest item beside the bar whose baseline lies just under it.
  let host: T | undefined;
  let textGap = Infinity;
  for (const item of near) {
    const gap = Math.max(bar.left - rightOf(item), item.x - bar.right);
    if (item.isRotated === true || gap < -PAST_BAR_EM * item.fontSize || gap >= textGap) continue;
    if (item.y > bar.y || bar.y - item.y > item.fontSize / 2) continue;
    [host, textGap] = [item, gap];
  }
  if (host === undefined || !(host.fontSize > 0)) return undefined;
  const em = host.fontSize;
  const over = near.filter((item) => item.x < bar.right && rightOf(item) > bar.left && item !== host);
  const numerator = pieceOf(
    over.filter((item) => item.y >= bar.y && item.y - bar.y <= REACH_ABOVE_EM * em),
    near,
    bar,
    em,
  );
  const denominator = pieceOf(
    over.filter((item) => item.y < bar.y && bar.y - item.y <= REACH_BELOW_EM * em),
    near,
    bar,
    em,
  );
  if (numerator === undefined || denominator === undefined) return undefined;
  const spans = [numerator, denominator].map((piece) => ({
    left: piece[0]!.x,
    right: computeMaximum(piece, rightOf),
  }));
  const centre = (bar.left + bar.right) / 2;
  const applies = STACKED_FRACTION.applies({
    numerator: textOf(numerator),
    denominator: textOf(denominator),
    widthGap: (bar.right - bar.left - Math.max(...spans.map((span) => span.right - span.left))) / em,
    centreGap: Math.max(...spans.map((span) => Math.abs((span.left + span.right) / 2 - centre))) / em,
    barHeight: (bar.y - host.y) / em,
    textGap: textGap / em,
    sizeRatio: computeMaximum([...numerator, ...denominator], (item) => item.fontSize) / em,
  });
  return applies ? { numerator, denominator, host, bar } : undefined;
}

/** A sign between two terms (« c − a », « a × b »), or a white between two words; « 2i », « 2π » are one term, and so
 *  is « −a »: a sign that opens the piece is its term's. */
const MORE_THAN_ONE_TERM = /\S\s*[-+±−–×·÷*/=<>≤≥,;:]|\S\s+\S/u;
/** A piece the page already wraps whole in one pair of brackets. */
const WRAPPED = /^\([^()]*\)$/u;

const needsBrackets = (text: string): boolean => MORE_THAN_ONE_TERM.test(text.trim()) && !WRAPPED.test(text.trim());

/** A denominator of several factors: « 1/2i » would read as half of i, the page says « 1/(2i) » (51-Programme p7). A
 *  number, or one letter, stands alone. */
const ONE_FACTOR = /^(?:\d+(?:[.,]\d+)?|\p{L})$/u;
const denominatorNeedsBrackets = (text: string): boolean =>
  needsBrackets(text) || (!ONE_FACTOR.test(text.trim()) && !WRAPPED.test(text.trim()));

/** The punctuation that closes onto the fraction: the white a formula leaves after its bar is no space before it. */
const CLOSING_PUNCTUATION = /^[.,)\]]/u;

/** The fraction's items on its line's baseline, one after the other in the bar's width (and up to a closing mark). */
function inlineItems<T extends PositionedItem>(
  { numerator, denominator, host, bar }: Fraction<T>,
  next: T | undefined,
  note: (copy: T, source: T) => void,
): T[] {
  const all = [...numerator, ...denominator];
  const italic = all.every((item) => item.isItalic === true);
  const parts: { text: string; source: T; isSign: boolean }[] = [];
  const add = (piece: readonly T[], before: string, after: string): void => {
    if (before !== "") parts.push({ text: before, source: piece[0]!, isSign: true });
    piece.forEach((item, index) =>
      parts.push({ text: separatorBefore(piece, index) + item.text, source: item, isSign: false }),
    );
    if (after !== "") parts.push({ text: after, source: piece[0]!, isSign: true });
  };
  const [above, below] = [needsBrackets(textOf(numerator)), denominatorNeedsBrackets(textOf(denominator))];
  add(numerator, above ? "(" : "", above ? ")/" : "/");
  add(denominator, below ? "(" : "", below ? ")" : "");
  const closes =
    next !== undefined && CLOSING_PUNCTUATION.test(next.text) && next.x - bar.right <= host.fontSize / 2
      ? next
      : undefined;
  const step = ((closes?.x ?? bar.right) - bar.left) / parts.length;
  return parts.map(({ text, source, isSign }, index) => {
    const copy: T = {
      ...source,
      text,
      x: bar.left + index * step,
      y: host.y,
      width: step,
      fontSize: host.fontSize,
      ...(isSign ? { isItalic: italic } : {}),
      ...("hasEOL" in source ? { hasEOL: false } : {}),
    };
    note(copy, source);
    return copy;
  });
}

/** The entries of a list sorted by height that stand near the bar, and how many were looked at (at most one past the
 *  page's bound). */
function within<E extends { readonly y: number }>(
  sorted: readonly E[],
  bar: Bar,
  left: (entry: E) => number,
  right: (entry: E) => number,
): { found: E[]; looked: number } {
  const reach = bar.right - bar.left + MAX_REACH_PT;
  const from = firstIndexAtLeast(sorted, bar.y - MAX_REACH_PT, (entry) => entry.y);
  const found: E[] = [];
  let index = from;
  for (; index < sorted.length && index - from <= MAX_VISITS && sorted[index]!.y <= bar.y + MAX_REACH_PT; index += 1) {
    const entry = sorted[index]!;
    if (left(entry) <= bar.right + reach && right(entry) >= bar.left - reach) found.push(entry);
  }
  return { found, looked: index - from };
}

/** Another rule over or under this one: a nested fraction, a root's roof, a ruled table. */
const isNested = (bar: Bar, around: readonly Bar[], em: number): boolean =>
  around.some(
    (other) =>
      other !== bar &&
      other.left < bar.right &&
      other.right > bar.left &&
      Math.abs(other.y - bar.y) <= (REACH_ABOVE_EM + REACH_BELOW_EM) * em,
  );

/** The first text after the bar on the fraction's line. */
const nextOnLine = <T extends PositionedItem>({ host, bar }: Fraction<T>, near: readonly T[]): T | undefined =>
  near.filter((item) => Math.abs(item.y - host.y) <= SAME_LINE_TOLERANCE && item.x >= bar.right).sort(byX)[0];

/** The page's items with each stacked fraction written in its line; the same array when it holds none.
 *  `onCopy` leads each rewritten item back to the one it was read from. */
export function inlineStackedFractions<T extends PositionedItem>(
  items: readonly T[],
  bars: readonly Bar[],
  bands: readonly { top: number; bottom: number }[],
  onCopy: (copy: T, source: T) => void = () => undefined,
): T[] {
  const inked = items.filter(isInk).sort(byY);
  const rules = [...bars].sort(byY);
  const placeOf = new Map(items.map((item, index) => [item, index]));
  const written = new Map<T, readonly T[]>();
  let visits = 0;
  for (const bar of rules) {
    if (isInBand(bar.y, bands)) continue;
    const near = within(inked, bar, (item) => item.x, rightOf);
    visits += near.looked;
    const fraction = fractionAt(bar, near.found);
    if (fraction !== undefined) {
      const around = within(
        rules,
        bar,
        (rule) => rule.left,
        (rule) => rule.right,
      );
      visits += around.looked;
      const used = [...fraction.numerator, ...fraction.denominator];
      if (!isNested(bar, around.found, fraction.host.fontSize) && !used.some((item) => written.has(item))) {
        const copies = inlineItems(fraction, nextOnLine(fraction, near.found), onCopy);
        const first = used.reduce((a, b) => (placeOf.get(b)! < placeOf.get(a)! ? b : a));
        for (const item of used) written.set(item, item === first ? copies : []);
      }
    }
    if (visits > MAX_VISITS) break;
  }
  return written.size === 0 ? (items as T[]) : items.flatMap((item) => written.get(item) ?? [item]);
}
