/** A simple bulleted run (`lists/bullet-runs.ts#findBulletRuns`) as document blocks: one list, its items nested at their
 *  depth, each item its marked block without the marker, then the blocks that go on with it.
 *  Moved out of `./pdf-paragraphs.ts` on 16/12/2026, when the run learned continuations and nesting.
 *  NOT here: which blocks form the run (`lists/bullet-runs.ts`), the other lists (`./pdf-paragraphs.ts#groupLists`). */
import type { Inline, IRBlock } from "doc-ir";

import { isLetterMarker, type ListCandidate } from "../lists";
import { endsSentence } from "../sentences";

/** Removes the first `length` characters of a block's text — the marker. A piece that is emptied disappears; the
 *  others, and a badge's image, do not move. */
export const stripMarker = <T extends Extract<IRBlock, { inlines: Inline[] }>>(block: T, length: number): T => {
  let remaining = length;
  const inlines: Inline[] = [];
  for (const inline of block.inlines) {
    if (remaining <= 0 || inline.image !== undefined) {
      inlines.push(inline);
      continue;
    }
    const removed = Math.min(remaining, inline.text.length);
    remaining -= removed;
    const text = inline.text.slice(removed);
    if (text.length > 0) inlines.push({ ...inline, text });
  }
  return { ...block, inlines };
};

const textOf = (block: Extract<IRBlock, { inlines: Inline[] }>): string =>
  block.inlines.map((inline) => inline.text).join("");

/** The marked block without its glyph and the blanks around it, read on the block's own text. */
const withoutGlyph = (
  block: IRBlock,
  glyph: string | undefined,
  recordRemoval: ((text: string) => void) | undefined,
): IRBlock => {
  if (glyph === undefined || !("inlines" in block)) return block;
  const text = textOf(block);
  const opened = text.trimStart();
  if (!opened.startsWith(glyph)) return block;
  if (isLetterMarker(glyph)) recordRemoval?.(glyph);
  const after = opened.slice(glyph.length);
  return stripMarker(block, text.length - after.trimStart().length);
};

/**
 * A BLOCK THAT GOES ON WITH AN ITEM JOINS ITS TEXT, unless it opens on a capital letter. Most are a wrapped line the
 * line reader cut (« … De plus, » then « 14 services de police… », 14-policing fr p61; « … son architecture » then
 * « d’alignement des programmes… », 19-pmogo p8): one sentence, joined after a space. A block opening on a capital is
 * the item's next paragraph (« Initiative de demandes en ligne … (AIPRP) » then « En avril 2014, l’ARC… », 11-pmogo-cra
 * p31), kept as a paragraph of the item. The bias, a proper noun at the head of a wrapped line: a break inside the item,
 * visible, no word lost.
 * A block that ENDS its sentence is followed by a line break, not a space: nothing goes on there, the item holds two lines
 * (31-Guide p1, 18/12/2026: « cliquez sur « J’ai déjà un compte » » then « saisissez votre e-mail… », two steps).
 */
const opensOnCapital = (block: IRBlock): boolean => "inlines" in block && /^\s*\p{Lu}/u.test(textOf(block));

const joined = (first: Extract<IRBlock, { inlines: Inline[] }>, next: Extract<IRBlock, { inlines: Inline[] }>) => {
  const inlines = first.inlines.map((inline) => ({ ...inline }));
  const end = inlines[inlines.length - 1];
  const junction = endsSentence(textOf(first)) ? "\n" : " ";
  if (end?.image === undefined && end !== undefined) end.text += junction;
  else inlines.push({ text: junction });
  return { ...first, inlines: [...inlines, ...next.inlines] };
};

/** An item's blocks: its marked block without the marker, then the blocks that go on with it. */
const itemBlocks = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  indices: readonly number[],
  recordRemoval: ((text: string) => void) | undefined,
) => {
  const [opener, ...rest] = indices;
  const out: IRBlock[] = [];
  let current = withoutGlyph(blocks[opener!]!, candidates[opener!]?.bullet?.glyph, recordRemoval);
  for (const index of rest) {
    const next = blocks[index]!;
    if ("inlines" in current && "inlines" in next && !opensOnCapital(next)) current = joined(current, next);
    else {
      out.push(current);
      current = next;
    }
  }
  out.push(current);
  return out;
};

/** The run's items as one bulleted list, an item deeper than the one before it opening a list inside that one. */
export const simpleBulletList = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  run: { items: readonly number[][]; depths?: readonly number[] },
  /** Receives each marker removed that a letter check counts (`lists/bullet-runs.ts#isLetterMarker`). */
  recordRemoval?: (text: string) => void,
): IRBlock => {
  const root: IRBlock[][] = [];
  const open: { items: IRBlock[][]; depth: number }[] = [{ items: root, depth: 0 }];
  run.items.forEach((indices, k) => {
    const depth = run.depths?.[k] ?? 0;
    while (open.length > 1 && open[open.length - 1]!.depth > depth) open.pop();
    let level = open[open.length - 1]!;
    const parent = level.items[level.items.length - 1];
    if (depth > level.depth && parent !== undefined) {
      const items: IRBlock[][] = [];
      parent.push({ kind: "list", ordered: false, items });
      level = { items, depth };
      open.push(level);
    }
    level.items.push(itemBlocks(blocks, candidates, indices, recordRemoval));
  });
  return { kind: "list", ordered: false, items: root };
};
