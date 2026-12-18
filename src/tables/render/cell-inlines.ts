/** A cell paragraph's text cut into inlines: at its links, its raised calls, its indices (« CO₂ ») and its bold.
 *  Out of `./pdf-table-render.ts` on 17/12/2026, when a flat region's paragraphs took their weight
 *  (`./flat-region-prose.ts`).
 *  NOT here: the cell's lines and paragraphs (`./cell-text.ts`, `./pdf-cell-paragraphs.ts`), nor which glyph is bold
 *  (the caller's reading).
 *  Called by: `./pdf-table-render.ts`, `./flat-region-prose.ts`. */
import type { Inline, InlineMark } from "doc-ir";
import type { Fragment } from "doc-ir/internal";
import { fillBetween } from "../../links";
import { isLoweredIndex } from "../../superscript";

const SPACE = /\s/u;

/** One painted, non-space character and what its glyph says of it. */
interface PaintedCharacter {
  char: string;
  href: string | undefined;
  sup: boolean;
  sub: boolean;
  bold: boolean;
}

/**
 * A cell paragraph's inlines, cut at its links, its raised calls and its bold. The links are the ones `links/pdf-links.ts`
 * tied to the GLYPHS (`hrefOf`), the calls the ones the lines read as raised (`raised`, `./cell-text.ts#CellLine.raised`),
 * the bold the glyphs `isBold` reads so (absent: none), never a second geometry: each non-space character of `text` is led
 * back to the glyph that paints it by ORDER alone — `fragments` are the paragraph's glyphs in reading order, and `text` is
 * their texts joined, whitespace aside (`CellLine.fragments`). A space or punctuation between two characters of the same
 * link takes it (rule 4, `fillBetween`), except the cell's line break. A `sup` is never filled across a space: a space is
 * plain. A space between two bold characters is bold, as the page flow's runs are.
 * Abstention: the two readings disagree (a character that is not the next glyph's) → one plain inline.
 */
export const cellInlines = (
  text: string,
  fragments: readonly Fragment[] | undefined,
  hrefOf: ReadonlyMap<Fragment, string>,
  raised?: ReadonlySet<Fragment>,
  isBold?: (fragment: Fragment) => boolean,
): Inline[] => {
  const hasRaised =
    raised !== undefined && fragments !== undefined && fragments.some((fragment) => raised.has(fragment));
  const lowered = loweredOf(fragments ?? []);
  const hasBold = isBold !== undefined && fragments !== undefined && fragments.some(isBold);
  if (
    fragments === undefined ||
    (!hasRaised &&
      !hasBold &&
      lowered.size === 0 &&
      (hrefOf.size === 0 || !fragments.some((fragment) => hrefOf.has(fragment))))
  )
    return [{ text }];
  const painted = paintedCharacters(fragments, hrefOf, { raised, lowered }, hasBold ? isBold : undefined);
  const targets: string[] = [];
  const linkAt: (number | undefined)[] = new Array<number | undefined>(text.length).fill(undefined);
  const supAt: boolean[] = new Array<boolean>(text.length).fill(false);
  const subAt: boolean[] = new Array<boolean>(text.length).fill(false);
  const boldAt: boolean[] = new Array<boolean>(text.length).fill(false);
  let next = 0;
  for (let at = 0; at < text.length;) {
    const char = String.fromCodePoint(text.codePointAt(at)!);
    if (!SPACE.test(char)) {
      const glyph = painted[next++];
      if (glyph === undefined || glyph.char !== char) return [{ text }];
      if (glyph.href !== undefined) {
        let target = targets.indexOf(glyph.href);
        if (target < 0) target = targets.push(glyph.href) - 1;
        linkAt.fill(target, at, at + char.length);
      }
      if (glyph.sup) supAt.fill(true, at, at + char.length);
      if (glyph.sub) subAt.fill(true, at, at + char.length);
      if (glyph.bold) boldAt.fill(true, at, at + char.length);
    }
    at += char.length;
  }
  if (next !== painted.length) return [{ text }];
  fillBetween(text, linkAt, (target) => targets[target]!);
  // A line break never carries a link: no link wraps a line break, and a link split by one is two links with the same
  // target, as in the page flow when the lines differ.
  for (let at = 0; at < text.length; at++) if (text[at] === "\n") linkAt[at] = undefined;
  // A space between two bold characters is bold (a bold run holds its spaces).
  boldSpaces(text, boldAt);
  return inlinesOfCharacters(text, { linkAt, targets, supAt, subAt, boldAt });
};

/** Marks bold each run of spaces whose characters on both sides are bold. */
const boldSpaces = (text: string, boldAt: boolean[]): void => {
  let lastInk = -1;
  for (let at = 0; at < text.length; at++) {
    if (SPACE.test(text[at]!)) continue;
    if (lastInk >= 0 && boldAt[lastInk] === true && boldAt[at] === true) boldAt.fill(true, lastInk + 1, at);
    lastInk = at;
  }
};

/** The glyphs lowered under their line (« CO₂ »), each against the last glyph that stands on the baseline: the fragments
 *  keep the place they are drawn at. One pass. */
const loweredOf = (fragments: readonly Fragment[]): ReadonlySet<Fragment> => {
  const lowered = new Set<Fragment>();
  const readingOf = ({ x, y, width, height, text }: Fragment) => ({ x, y, width, fontSize: height, text });
  let host: ReturnType<typeof readingOf> | undefined;
  let previous: ReturnType<typeof readingOf> | undefined;
  for (const fragment of fragments) {
    const reading = readingOf(fragment);
    if (isLoweredIndex(reading, host, previous)) lowered.add(fragment);
    else if (!SPACE.test(fragment.text)) host = reading;
    previous = reading;
  }
  return lowered;
};

/** The non-space characters the fragments paint, in reading order, each with the link, the raised call and the weight of
 *  its glyph. */
const paintedCharacters = (
  fragments: readonly Fragment[],
  hrefOf: ReadonlyMap<Fragment, string>,
  { raised, lowered }: { raised: ReadonlySet<Fragment> | undefined; lowered: ReadonlySet<Fragment> },
  isBold: ((fragment: Fragment) => boolean) | undefined,
): PaintedCharacter[] => {
  const painted: PaintedCharacter[] = [];
  for (const fragment of fragments) {
    const bold = isBold?.(fragment) === true;
    for (const char of fragment.text)
      if (!SPACE.test(char))
        painted.push({
          char,
          href: hrefOf.get(fragment),
          sup: raised?.has(fragment) === true,
          sub: lowered.has(fragment),
          bold,
        });
  }
  return painted;
};

/** The text cut into inlines where its link target, its raised call or its weight changes. */
const inlinesOfCharacters = (
  text: string,
  {
    linkAt,
    targets,
    supAt,
    subAt,
    boldAt,
  }: {
    linkAt: readonly (number | undefined)[];
    targets: readonly string[];
    supAt: readonly boolean[];
    subAt: readonly boolean[];
    boldAt: readonly boolean[];
  },
): Inline[] => {
  const inlines: Inline[] = [];
  let lastKey: string | undefined;
  for (let at = 0; at < text.length; at++) {
    const href = linkAt[at] === undefined ? undefined : targets[linkAt[at]!];
    const marks: InlineMark[] = [
      ...(boldAt[at] === true ? (["strong"] as const) : []),
      ...(supAt[at] === true ? (["sup"] as const) : []),
      ...(subAt[at] === true ? (["sub"] as const) : []),
    ];
    const key = `${href ?? ""}|${marks.join(",")}`;
    const last = inlines[inlines.length - 1];
    if (last !== undefined && key === lastKey) last.text += text[at]!;
    else
      inlines.push({
        text: text[at]!,
        ...(href !== undefined ? { href } : {}),
        ...(marks.length > 0 ? { marks } : {}),
      });
    lastKey = key;
  }
  return inlines;
};
