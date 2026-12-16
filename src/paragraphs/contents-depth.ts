/** FAMILY « CONTENTS BY DEPTH »: a table of contents whose entries step right by level (01-use_of_force p3-p5: « Section
 *  4 » at x=72, « 4.1 » at 84, « 4.3.1 » at 96) was published flat, every entry on the same edge. The owner, trying the
 *  editor inside a tab, found bullets the only way to indent there (16/12/2026: « le seul moyen ça serait une bulletted
 *  list »): the shallowest level stays paragraphs, each deeper level becomes a bullet list nested under the entry
 *  before it. Two readings must agree, the left edge and the section number's depth; otherwise the run stays flat.
 *  Decides: which run of contents entries steps by depth, and the blocks it becomes.
 *  NOT here: what a contents line is (`./pdf-line-breaks.ts#endsWithPageLeader`), its leader dots (`./pdf-leader-dots.ts`).
 *  Called by: `./pdf-paragraphs.ts#paragraphsFromLines`. */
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
  readonly text: string;
  readonly left: number;
}

/** The entry starting at `index`, when the block is a contents line with a known left edge. An entry so long that Word
 *  left two or three leader dots (01-use_of_force p5, « 7.2 Appendix B … .. 81 ») counts when it carries a section
 *  number: the looser reading alone also takes a prose line ending in an ellipsis and a number. */
const entryAt = (blocks: readonly IRBlock[], candidates: readonly ListCandidate[], index: number): Entry | undefined => {
  const block = blocks[index]!;
  const text = textOf(block);
  const left = candidates[index]?.left;
  if (text === undefined || left === undefined) return undefined;
  const isEntry = endsWithPageLeader(text) || (endsWithShortPageLeader(text) && numberDepthOf(text) !== undefined);
  return isEntry ? { block, text, left } : undefined;
};

/** Each entry's level by its left edge: 0 for the shallowest edge, one more per edge further right. */
const edgeLevelsOf = (entries: readonly Entry[]): number[] => {
  const edges: number[] = [];
  for (const left of entries.map((entry) => entry.left).sort((a, b) => a - b))
    if (edges.length === 0 || left - edges[edges.length - 1]! >= SAME_EDGE_PT) edges.push(left);
  return entries.map((entry) => edges.filter((edge) => entry.left >= edge - SAME_EDGE_PT).length - 1);
};

/** The levels of a run when its two readings agree, or undefined (abstain). Indent and number agree when every
 *  numbered entry's number depth minus its edge level is the same; an unnumbered entry is only allowed on the shallowest
 *  edge, where it stays the paragraph it was. One edge only: nothing to step. */
const agreedLevelsOf = (entries: readonly Entry[]): number[] | undefined => {
  const levels = edgeLevelsOf(entries);
  if (Math.max(...levels) === 0) return undefined;
  const offsets = new Set<number>();
  for (const [index, entry] of entries.entries()) {
    const depth = numberDepthOf(entry.text);
    if (depth === undefined) {
      if (levels[index] !== 0) return undefined;
    } else offsets.add(depth - levels[index]!);
  }
  return offsets.size === 1 ? levels : undefined;
};

/** A level never steps deeper than one below the entry before it: an entry whose parent is on the page before takes
 *  the first bullet level (owner, 16/12/2026), and the entries on its edge after it stay its siblings. */
const clamped = (levels: readonly number[]): number[] => {
  const out: number[] = [];
  for (const [index, level] of levels.entries()) {
    const before = out[index - 1] ?? 0;
    if (index > 0 && level === levels[index - 1]) out.push(before);
    else out.push(Math.min(level, before + 1));
  }
  return out;
};

/** The items of a list at `base`: each entry at `base` opens an item, the deeper entries after it nest inside it. */
const itemsOf = (run: readonly { block: IRBlock; level: number }[], base: number): IRBlock[][] => {
  const items: IRBlock[][] = [];
  let index = 0;
  while (index < run.length) {
    const item: IRBlock[] = [run[index]!.block];
    let end = index + 1;
    while (end < run.length && run[end]!.level > base) end += 1;
    if (end > index + 1) item.push({ kind: "list", ordered: false, items: itemsOf(run.slice(index + 1, end), base + 1) });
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

/** A page where the family was seen: each entry the selector picks sits at the depth the owner gave it (0: paragraph,
 *  1: bullet, 2: bullet inside a bullet). */
export interface ContentsDepthSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  readonly depths: readonly (readonly [RegExp, number])[];
  readonly date: string;
  readonly why: string;
}

const USE_OF_FORCE = "docx-heading-reel/01-use_of_force_technical_report_2020-2022_en-Word.pdf";
const OWNER = "the owner, on the published page: sub-entries indented as in the PDF, as bullets (16/12/2026)";

export const CONTENTS_BY_DEPTH_SPECIMENS: readonly ContentsDepthSpecimen[] = [
  {
    file: USE_OF_FORCE,
    page: 3,
    depths: [
      [/^Section 1: Overview/u, 0],
      [/^1\.1 Legislative/u, 1],
      [/^1\.1\.1 Ontario/u, 2],
      [/^2\.1\. Use of Administrative/u, 1],
      [/^3\.1\.4 Use of Force Reports/u, 2],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
  {
    file: USE_OF_FORCE,
    page: 4,
    depths: [
      [/^3\.1\.5 Use of Force Oversight/u, 1],
      [/^Section 4: Univariate/u, 0],
      [/^4\.3 Reporting Officer/u, 1],
      [/^4\.3\.1 Length of Service/u, 2],
      [/^4\.11\.2 Overview/u, 2],
      [/^5\.2 Racial Comparison of Perceived/u, 1],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
  {
    file: USE_OF_FORCE,
    page: 5,
    depths: [
      [/^5\.3\.4 Physical Force/u, 1],
      [/^Section 7: Appendices/u, 0],
      [/^7\.4 Appendix D/u, 1],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
];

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
    for (let found = entryAt(blocks, candidates, index + entries.length); found !== undefined; ) {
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
