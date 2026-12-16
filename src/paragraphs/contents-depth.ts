/** FAMILY « CONTENTS BY DEPTH »: a table of contents whose entries step right by level (01-use_of_force p3-p5: « Section
 *  4 » at x=72, « 4.1 » at 84, « 4.3.1 » at 96) was published flat, every entry on the same edge. The owner, trying the
 *  editor inside a tab, found bullets the only way to indent there (16/12/2026: « le seul moyen ça serait une bulletted
 *  list »): the shallowest level stays paragraphs, each deeper level becomes a bullet list nested under the entry
 *  before it. Two readings must agree, the left edge and the section number's depth; otherwise the run stays flat.
 *  Decides: which run of contents entries steps by depth, and the blocks it becomes.
 *  NOT here: what a contents line is (`./pdf-line-breaks.ts#endsWithPageLeader`), its leader dots (`./pdf-leader-dots.ts`).
 *  Its specimens: `./contents-depth-specimens.test.support.ts`. Called by: `./pdf-paragraphs.ts#paragraphsFromLines`. */
import type { IRBlock } from "doc-ir";

import type { ListCandidate } from "../lists";
import { endsWithPageLeader, endsWithShortPageLeader } from "./pdf-line-breaks";

/** Starting values to calibrate. Two entries whose left edges lie closer than this share one edge (01-use_of_force:
 *  edges 72, 84, 96, steps of 12 pt; one edge's entries within 0.1 pt of each other). */
const SAME_EDGE_PT = 2;
/** Fewer entries in a row are not a table of contents to step. */
const MIN_ENTRIES = 3;

/** The entry's section number: « Section 4: » reads 4, « 4.3.1 Rank » reads 4.3.1, « 2.1. Use » reads 2.1. A word
 *  before the number (Section, Chapter, Partie) is allowed, a letter or a roman numeral is not a number here. */
const SECTION_NUMBER = /^(?:\p{L}+\s+)?(\d+(?:\.\d+)*)\.?(?=[\s:])/u;

/** How many numbers the entry's section number has, or undefined without one. */
const numberDepthOf = (text: string): number | undefined => {
  const found = SECTION_NUMBER.exec(text.trimStart());
  return found === null ? undefined : found[1]!.split(".").length;
};

const textOf = (block: IRBlock): string | undefined =>
  block.kind === "paragraph" ? block.inlines.map((inline) => inline.text).join("") : undefined;

interface Entry {
  readonly block: IRBlock;
  readonly left: number;
  /** How many numbers its section number has; absent without one. */
  readonly depth?: number;
}

/** The entry starting at `index`, when the block is a contents line with a known left edge. An entry so long that Word
 *  left two or three leader dots (01-use_of_force p5, « 7.2 Appendix B … .. 81 ») counts when it carries a section
 *  number: the looser reading alone also takes a prose line ending in an ellipsis and a number. */
const entryAt = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  index: number,
): Entry | undefined => {
  const block = blocks[index]!;
  const text = textOf(block);
  const left = candidates[index]?.left;
  if (text === undefined || left === undefined) return undefined;
  const depth = numberDepthOf(text);
  const isEntry = endsWithPageLeader(text) || (endsWithShortPageLeader(text) && depth !== undefined);
  if (!isEntry) return undefined;
  return depth === undefined ? { block, left } : { block, left, depth };
};

/** Each entry's level by its left edge: 0 for the shallowest edge, one more per edge further right. One sweep over the
 *  sorted edges: an edge less than `SAME_EDGE_PT` right of its group's first edge joins that group, and takes its level. */
const edgeLevelsOf = (entries: readonly Entry[]): number[] => {
  const order = entries.map((_, index) => index).sort((a, b) => entries[a]!.left - entries[b]!.left);
  const levels = Array.from({ length: entries.length }, () => 0);
  let level = -1;
  let groupEdge = Number.NEGATIVE_INFINITY;
  for (const index of order) {
    const left = entries[index]!.left;
    if (left - groupEdge >= SAME_EDGE_PT) {
      level += 1;
      groupEdge = left;
    }
    levels[index] = level;
  }
  return levels;
};

/** The levels of a run when its two readings agree, or undefined (abstain). Indent and number agree when every
 *  numbered entry's number depth minus its edge level is the same; an unnumbered entry is only allowed on the shallowest
 *  edge, where it stays the paragraph it was. One edge only: nothing to step. One disagreement flattens the WHOLE run,
 *  its agreeing stretches included: a run read two ways is not trusted in part (chosen 16/12/2026). */
const agreedLevelsOf = (entries: readonly Entry[]): number[] | undefined => {
  const levels = edgeLevelsOf(entries);
  if (!levels.some((level) => level > 0)) return undefined;
  const offsets = new Set<number>();
  for (const [index, entry] of entries.entries()) {
    if (entry.depth === undefined) {
      if (levels[index] !== 0) return undefined;
    } else offsets.add(entry.depth - levels[index]!);
  }
  return offsets.size === 1 ? levels : undefined;
};

/** The levels as published: one below the nearest entry before it that is shallower, or the first bullet level when no
 *  such entry is on the page: an entry whose parent is on the page before takes the first bullet level (owner,
 *  16/12/2026), its siblings after it stay beside it, and a shallower entry climbs back to its own place. */
const clamped = (levels: readonly number[]): number[] => {
  const open: { level: number; published: number }[] = [];
  return levels.map((level) => {
    while (open.length > 0 && open[open.length - 1]!.level >= level) open.pop();
    const published = level === 0 ? 0 : (open[open.length - 1]?.published ?? 0) + 1;
    open.push({ level, published });
    return published;
  });
};

/** The items of a list at `base`: each entry at `base` opens an item, the deeper entries after it nest inside it. */
const itemsOf = (run: readonly { block: IRBlock; level: number }[], base: number): IRBlock[][] => {
  const items: IRBlock[][] = [];
  let index = 0;
  while (index < run.length) {
    const item: IRBlock[] = [run[index]!.block];
    let end = index + 1;
    while (end < run.length && run[end]!.level > base) end += 1;
    if (end > index + 1)
      item.push({ kind: "list", ordered: false, items: itemsOf(run.slice(index + 1, end), base + 1) });
    items.push(item);
    index = end;
  }
  return items;
};

/** A stepped run as blocks: the level-0 entries as they were, each stretch of deeper entries one bullet list. */
const steppedBlocks = (
  entries: readonly Entry[],
  levels: readonly number[],
  candidates: readonly ListCandidate[],
): { blocks: IRBlock[]; candidates: ListCandidate[] } => {
  const none: ListCandidate = { isIndented: false, marker: undefined };
  const out = { blocks: [] as IRBlock[], candidates: [] as ListCandidate[] };
  let index = 0;
  while (index < entries.length) {
    if (levels[index] === 0) {
      out.blocks.push(entries[index]!.block);
      out.candidates.push(candidates[index]!);
      index += 1;
      continue;
    }
    let end = index;
    while (end < entries.length && levels[end]! > 0) end += 1;
    const run = entries.slice(index, end).map((entry, at) => ({ block: entry.block, level: levels[index + at]! }));
    out.blocks.push({ kind: "list", ordered: false, items: itemsOf(run, 1) });
    out.candidates.push(none);
    index = end;
  }
  return out;
};

/** The blocks of a segment with every run of contents entries that steps by depth nested, and one candidate per block
 *  still (a nested run's list gets none: it opens no other list). */
export function nestContentsByDepth(
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
): { blocks: IRBlock[]; candidates: ListCandidate[] } {
  const out = { blocks: [] as IRBlock[], candidates: [] as ListCandidate[] };
  let index = 0;
  while (index < blocks.length) {
    const entries: Entry[] = [];
    for (let found = entryAt(blocks, candidates, index + entries.length); found !== undefined;) {
      entries.push(found);
      found = index + entries.length < blocks.length ? entryAt(blocks, candidates, index + entries.length) : undefined;
    }
    const levels = entries.length >= MIN_ENTRIES ? agreedLevelsOf(entries) : undefined;
    if (levels === undefined) {
      const taken = Math.max(1, entries.length);
      out.blocks.push(...blocks.slice(index, index + taken));
      out.candidates.push(...candidates.slice(index, index + taken));
      index += taken;
      continue;
    }
    const stepped = steppedBlocks(entries, clamped(levels), candidates.slice(index, index + entries.length));
    out.blocks.push(...stepped.blocks);
    out.candidates.push(...stepped.candidates);
    index += entries.length;
  }
  return out;
}
