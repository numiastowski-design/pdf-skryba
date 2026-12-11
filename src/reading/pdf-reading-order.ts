/** The reading order a TAGGED PDF declares for itself, and how a page's reading segments are put back in that order — or
 *  nothing at all when the page's structure tree does not account for all of its CONTENT text, what the document
 *  declares an artifact excepted.
 *  NOT here: the read of the structure tree (`extractor/pdf-source.ts`), where the geometric segments come from
 *  (`reading/pdf-bands.ts`), nor any use of the tree's structure TYPES, which never cross the boundary — one exception,
 *  `Note` content drawn below the rest of the page is ranked at the end (`declaredRanks`, through
 *  `./declared-order.ts#placeNotesAfterText`). */

/**
 * The tags are taken for the order, never for the type.
 *
 * A tagged PDF carries a structure tree (ISO 32000-1 §14.7), and the order of its marked-content references states the
 * order its author meant the page to be read in (§14.8.2.3, page content order). That order — and only that order —
 * becomes the model's order. Heading, table, column header, list, page furniture: every one of those stays decided by
 * our geometry.
 *
 * 🔴 A valid tagging is not a truthful tagging: a file can pass a PDF/UA validator with WRONG column headers that our
 * geometry reads right. `pdf-matterhorn.test.ts` keeps such a fixture reading its headers from the geometry.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * THE GUARDRAIL: ALL OF THE PAGE'S TEXT, OR NONE OF THE PAGE
 * ═══════════════════════════════════════════════════════════════════════════
 * A partial tree would leave fragments with no place in the order, and there is no honest place to put them. So a page
 * whose tree does not account for EVERY text cycle carrying a character keeps its geometric order whole.
 *
 * ⚠️ **AN ARTIFACT COUNTS AS KNOWN, NOT AS MISSING.** A marked-content sequence tagged `/Artifact` is BY DEFINITION
 * outside the structure tree: ISO 32000-1 §14.8.2.2 keeps artifacts out of the logical structure, so no conforming
 * producer will ever put one in the tree. Requiring the tree to name it would require something the standard forbids,
 * and would cost every well-tagged page its order for a page number or a running head.
 *
 * So coverage is judged on CONTENT text: a cycle is accounted for when the tree ranks it, when it carries no character,
 * **or when the document itself declares it an artifact** (`PdfTextRun.isArtifact`). Prose the tree really forgets still
 * costs the page its declared order — that half of the guardrail is untouched, and
 * `pdf-declared-order.fixtures.test.ts` holds both halves.
 *
 * **WHERE THE ARTIFACTS THEN GO IN THE ORDER.** Nowhere new: they have no rank, so `segmentsInDeclaredOrder` leaves them
 * with the group they geometrically follow. A page number stays at the foot of the page, a running head at its top.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHERE THE ORDER IS APPLIED
 * ═══════════════════════════════════════════════════════════════════════════
 * Where a page WITHOUT a rendered table decides its reading order (the segments of `pdf-bands.ts#readingSegments`,
 * through `pdf-image-anchors.ts#readPageWithImages`), and in the prose around the tables of a page the table stage
 * claims (`pdf-page-tables.ts`), whose regions keep their own interleaving.
 */

import type { PositionedItem } from "../extractor/pdf-model";
import type { PdfSourcePage } from "../extractor/pdf-source";
import { placeNotesAfterText } from "./declared-order";

/**
 * The declared rank of each of a page's text cycles, by cycle index — or
 * `undefined` for the WHOLE page when there is no exploitable tree. Never a
 * guessed fallback: a page either has a declared order or has none.
 *
 * A cycle carrying no character (the document's own spacing) may be unranked
 * without costing the page its order: it says nothing about where to read. So
 * may a cycle the document declares an `/Artifact` — see the header: the
 * standard keeps artifacts OUT of the tree, so demanding one there demands the
 * impossible.
 */
export const declaredRanks = (page: PdfSourcePage): readonly (number | undefined)[] | undefined => {
  const tree = page.declaredOrder;
  if (tree === undefined || tree.length === 0) return undefined;
  const declared = page.noteIds === undefined ? tree : placeNotesAfterText(tree, page.runs, page.noteIds);
  // FIRST OCCURRENCE WINS. A marked-content identifier named twice in one tree is read at the first place it is named;
  // taking the last would move the text forward for no stated reason.
  const rankOfId = new Map<string, number>();
  declared.forEach((id, rank) => {
    if (!rankOfId.has(id)) rankOfId.set(id, rank);
  });
  const ranks = page.runs.map((run) =>
    run.markedContentId === undefined ? undefined : rankOfId.get(run.markedContentId),
  );
  const covered = page.runs.every(
    (run, index) => run.text.trim().length === 0 || run.isArtifact || ranks[index] !== undefined,
  );
  return covered ? ranks : undefined;
};

/** The lines of a page in order (segment by segment, line by line): which lines hold each rank, each line's index, and
 *  the first and last line that holds each rank. */
const indexLines = <T extends PositionedItem>(segments: readonly T[][][], rankOf: (item: T) => number | undefined) => {
  const owners = new Map<number, Set<T[]>>();
  const lineIndex = new Map<T[], number>();
  const firstLine = new Map<number, number>();
  const lastLine = new Map<number, number>();
  for (const line of segments.flat()) {
    const index = lineIndex.size;
    lineIndex.set(line, index);
    for (const item of line) {
      const rank = rankOf(item);
      if (rank === undefined) continue;
      const lines = owners.get(rank) ?? new Set<T[]>();
      lines.add(line);
      owners.set(rank, lines);
      if (!firstLine.has(rank)) firstLine.set(rank, index);
      lastLine.set(rank, index);
    }
  }
  return { owners, lineIndex, firstLine, lastLine };
};

/**
 * A visual line the geometry built across two blocks the document declares one after the other (two columns of an author
 * block, the cells of a table the table stage did not rebuild) is cut where its declared order passes through ANOTHER
 * line: between two of its ranked pieces lies a rank no piece of this line holds. A line whose pieces follow each other
 * (a bold word, a link: ranks only its own between them) is returned as the same object. An unranked piece stays with
 * the piece before it on its line. Then each piece is read at its own rank, so the column or the cell comes out whole,
 * one line after the other.
 * A line is also cut between ranked pieces a → b (a ≠ b) when b's block already appears on an EARLIER line or a's block
 * still appears on a LATER line: cells centred vertically in a grid not rebuilt, where a cell begun above (or going on
 * below) is not read mid-line. O(items log items).
 */
const splitCrossingLines = <T extends PositionedItem>(
  segments: readonly T[][][],
  rankOf: (item: T) => number | undefined,
): T[][][] => {
  const { owners, lineIndex, firstLine, lastLine } = indexLines(segments, rankOf);
  const ranks = [...owners.keys()].sort((a, b) => a - b);
  const position = new Map(ranks.map((rank, index) => [rank, index]));
  // Each line's own rank positions, sorted: whether a FOREIGN rank lies between two of its ranks is a count, by two
  // binary searches (scanning the interval would be O(N²) on a hostile line of alternating ranks).
  const ownPositions = new Map<T[], number[]>();
  for (const [rank, lines] of owners)
    for (const line of lines) {
      const positions = ownPositions.get(line) ?? [];
      positions.push(position.get(rank)!);
      ownPositions.set(line, positions);
    }
  for (const positions of ownPositions.values()) positions.sort((a, b) => a - b);
  /** Does a rank this line does not hold lie between its ranks `first` and `second`? */
  const hasForeignBetween = (line: T[], first: number, second: number): boolean => {
    const [low, high] =
      first < second ? [position.get(first)!, position.get(second)!] : [position.get(second)!, position.get(first)!];
    const own = ownPositions.get(line)!;
    return high - low - 1 > lowerBound(own, high) - lowerBound(own, low) - 1;
  };
  /** Does the line `here` break between a piece ranked `last` and the next one ranked `rank`? */
  const cutsBetween = (line: T[], here: number, last: number, rank: number): boolean =>
    hasForeignBetween(line, last, rank) ||
    (last !== rank && (firstLine.get(rank)! < here || lastLine.get(last)! > here));
  /** The line cut into pieces where `cutsBetween` says; the line itself when it stays whole. */
  const piecesOf = (line: T[]): T[][] => {
    const pieces: T[][] = [];
    let current: T[] = [];
    let last: number | undefined;
    const here = lineIndex.get(line)!;
    for (const item of line) {
      const rank = rankOf(item);
      if (rank !== undefined && last !== undefined && cutsBetween(line, here, last, rank)) {
        pieces.push(current);
        current = [];
      }
      current.push(item);
      if (rank !== undefined) last = rank;
    }
    if (current.length > 0) pieces.push(current);
    return pieces.length <= 1 ? [line] : pieces;
  };
  return segments.map((segment) => segment.flatMap(piecesOf));
};

/** The index of the first element of `sorted` not below `value`. */
const lowerBound = (sorted: readonly number[], value: number): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** One line group of the page, with the place it came from. `ranked` is false when it inherited the rank of the group
 *  before it. */
interface RankedGroup<T extends PositionedItem> {
  readonly group: T[];
  /** Index of the INPUT segment (the geometric one), not of the output. */
  readonly segment: number;
  readonly index: number;
  readonly rank: number;
  readonly ranked: boolean;
}

/** The horizontal extent and the baseline of a line's NON-blank items (a blank may be spread across a gutter), or
 *  `undefined`. */
const inkOf = <T extends PositionedItem>(
  group: readonly T[],
): { left: number; right: number; y: number } | undefined => {
  // By LOOP, never a spread: one argument per item of the group, and a hostile page may draw a huge line.
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let y = Number.NEGATIVE_INFINITY;
  let seen = false;
  for (const item of group) {
    if (item.text.trim().length === 0) continue;
    seen = true;
    if (item.x < left) left = item.x;
    if (item.x + item.width > right) right = item.x + item.width;
    if (item.y > y) y = item.y;
  }
  return seen ? { left, right, y } : undefined;
};

/** Two lines share a column when their extents overlap by MORE than this, in points. Starting value to calibrate. */
const TIE_OVERLAP_THRESHOLD_PT = 1;

/** The root of `start` in a union-find forest (path halving). */
const rootOf = (parent: number[], start: number): number => {
  let node = start;
  while (parent[node] !== node) {
    parent[node] = parent[parent[node]!]!;
    node = parent[node]!;
  }
  return node;
};

/**
 * THE TIE-BREAK OF EQUAL DECLARED RANKS, a pass AFTER the sort, never inside the comparator. In each run of entries of
 * one rank, the RANKED lines (not those that inherited a rank) from different INPUT segments whose horizontal extents
 * overlap by more than `TIE_OVERLAP_THRESHOLD_PT` are joined into connected components; inside a component the lines take
 * back their own places in the order of their height, the highest first. Each ranked line moves AS A BLOCK with the
 * unranked (or blank) entries that follow it: a follower reads with its leader (permuting the ranked slots alone would
 * strand a follower between two swapped leaders). Nothing else moves. A single-segment input (`tablePage`) has no pair of
 * different segments, so it is unchanged.
 */
const breakRankTies = <T extends PositionedItem>(ordered: RankedGroup<T>[]): RankedGroup<T>[] => {
  const out = [...ordered];
  let start = 0;
  while (start < out.length) {
    let end = start + 1;
    while (end < out.length && out[end]!.rank === out[start]!.rank) end++;
    if (end - start > 1) reorderTie(out, start, end);
    start = end;
  }
  return out;
};

/** One INKED, ranked leader and the entries that follow it in its own segment (unranked, or ranked without ink). */
interface TieBlock<T extends PositionedItem> {
  readonly ink?: { left: number; right: number; y: number };
  readonly segment: number;
  readonly entries: RankedGroup<T>[];
}

/** The run cut into blocks: a follower reads with its leader only INSIDE one segment — a group that merely inherited the
 *  rank across a segment boundary is not the leader's text and must not travel with it. */
const tieBlocksOf = <T extends PositionedItem>(entries: readonly RankedGroup<T>[]): TieBlock<T>[] => {
  const blocks: TieBlock<T>[] = [];
  for (const entry of entries) {
    const ink = entry.ranked ? inkOf(entry.group) : undefined;
    const last = blocks[blocks.length - 1];
    if (ink !== undefined) blocks.push({ ink, segment: entry.segment, entries: [entry] });
    else if (last !== undefined && last.ink !== undefined && last.segment === entry.segment) last.entries.push(entry);
    else blocks.push({ segment: entry.segment, entries: [entry] });
  }
  return blocks;
};

/** A horizontal extent of one line, with the INPUT segment it came from. */
interface SegmentExtent {
  readonly segment: number;
  readonly left: number;
  readonly right: number;
}

/** The active lines of one input segment during the sweep of `tieOverlapComponents`. */
interface SegmentSweep {
  active: number;
  /** Active lines not yet known to share one component with the other active lines of this segment. */
  readonly loose: Set<number>;
  /** Active lines that do: all of them are in the component of `mergedRep`. */
  mergedActive: number;
  mergedRep: number;
}

/** Orders numbers without subtracting them (`-Infinity - -Infinity` is NaN, which a comparator must never return). */
const compareNumbers = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The connected components of `extents`, where two extents of DIFFERENT segments are joined when
 * `min(right) - max(left) > threshold`; each component lists its members by increasing index, and the components come
 * in the order of their first member.
 *
 * A sweep by left edge, n log n (the pairwise test it replaced was squared in the lines, and a hostile tagged page can
 * put every line under one rank). With the lines sorted by left edge, the overlap of an earlier line A with the
 * current line X is `min(A.right, X.right) - X.left`: A is ACTIVE while `A.right - X.left > threshold`, and once it
 * fails it fails for every later X. Every active line contains the same stretch past `X.left`, so two active lines of
 * different segments always overlap enough, and were joined when the later one came in. Hence, at X's arrival: when the
 * active lines span two segments or more, they are all one component and X joins it through any one of a segment other
 * than its own; when they all belong to X's own segment, X joins none; when they all belong to ONE other segment, X joins
 * each of them, and from then on they are known to be one component (`loose` → merged), so no line is walked twice.
 * A line no wider than the threshold (or with a non-finite width) joins nothing.
 */
export const tieOverlapComponents = (extents: readonly SegmentExtent[], threshold: number): number[][] => {
  const parent = extents.map((_, index) => index);
  const join = (a: number, b: number): void => {
    parent[rootOf(parent, b)] = rootOf(parent, a);
  };
  const candidates = extents.flatMap((extent, index) => (extent.right - extent.left > threshold ? [index] : []));
  const byLeft = [...candidates].sort((a, b) => compareNumbers(extents[a]!.left, extents[b]!.left));
  const byRight = [...candidates].sort((a, b) => compareNumbers(extents[a]!.right, extents[b]!.right));
  const inserted = new Uint8Array(extents.length);
  const merged = new Uint8Array(extents.length);
  const sweeps = new Map<number, SegmentSweep>();
  const activeSegments = new Set<number>();
  const sweepOf = (segment: number): SegmentSweep => {
    let sweep = sweeps.get(segment);
    if (sweep === undefined) {
      sweep = { active: 0, loose: new Set(), mergedActive: 0, mergedRep: -1 };
      sweeps.set(segment, sweep);
    }
    return sweep;
  };
  const expire = (gone: number): void => {
    const sweep = sweepOf(extents[gone]!.segment);
    sweep.active--;
    if (merged[gone] === 1) sweep.mergedActive--;
    else sweep.loose.delete(gone);
    if (sweep.active === 0) activeSegments.delete(extents[gone]!.segment);
  };
  /** Any active line of `sweep`'s segment (or a line of their common component). */
  const anyActiveOf = (sweep: SegmentSweep): number => {
    for (const line of sweep.loose) return line;
    return sweep.mergedRep;
  };
  let cursor = 0;
  for (const line of byLeft) {
    const { left, segment } = extents[line]!;
    while (cursor < byRight.length && !(extents[byRight[cursor]!]!.right - left > threshold)) {
      const gone = byRight[cursor++]!;
      if (inserted[gone] === 1) expire(gone);
    }
    if (activeSegments.size >= 2) {
      for (const other of activeSegments)
        if (other !== segment) {
          join(anyActiveOf(sweepOf(other)), line);
          break;
        }
    } else {
      for (const other of activeSegments) {
        if (other === segment) continue;
        const sweep = sweepOf(other);
        if (sweep.mergedActive > 0) join(sweep.mergedRep, line);
        for (const looseLine of sweep.loose) {
          join(looseLine, line);
          merged[looseLine] = 1;
          sweep.mergedActive++;
          sweep.mergedRep = looseLine;
        }
        sweep.loose.clear();
      }
    }
    const own = sweepOf(segment);
    own.active++;
    own.loose.add(line);
    activeSegments.add(segment);
    inserted[line] = 1;
  }
  const byRoot = new Map<number, number[]>();
  extents.forEach((_, index) => {
    const root = rootOf(parent, index);
    const component = byRoot.get(root);
    if (component === undefined) byRoot.set(root, [index]);
    else component.push(index);
  });
  return [...byRoot.values()];
};

/** The connected components of the inked blocks: two blocks of DIFFERENT input segments whose extents overlap join one. */
const tieComponents = <T extends PositionedItem>(
  blocks: readonly TieBlock<T>[],
): { block: TieBlock<T>; ink: { left: number; right: number; y: number }; place: number }[][] => {
  const members = blocks.flatMap((block, place) => (block.ink === undefined ? [] : [{ block, ink: block.ink, place }]));
  const extents = members.map((member) => ({ segment: member.block.segment, ...member.ink }));
  return tieOverlapComponents(extents, TIE_OVERLAP_THRESHOLD_PT).map((component) =>
    component.map((index) => members[index]!),
  );
};

/** Reorders `out[start..end)`, one run of equal rank, as `breakRankTies` says: BLOCKS of one ranked, inked leader plus
 *  its followers are the unit that moves; a leaderless prefix stays in place. */
const reorderTie = <T extends PositionedItem>(out: RankedGroup<T>[], start: number, end: number): void => {
  const blocks = tieBlocksOf(out.slice(start, end));
  const ordered = [...blocks];
  for (const component of tieComponents(blocks)) {
    if (component.length < 2) continue;
    const places = component.map((member) => member.place);
    const byHeight = [...component].sort((a, b) => b.ink.y - a.ink.y || a.place - b.place);
    byHeight.forEach((member, index) => {
      ordered[places[index]!] = member.block;
    });
  }
  ordered
    .flatMap((block) => block.entries)
    .forEach((entry, index) => {
      out[start + index] = entry;
    });
};

/**
 * The page's reading segments put back in the order the document declares.
 *
 * ⚠️ **IT IS THE IDENTITY WHEN THE TWO ORDERS AGREE**, and that is the property that keeps it from moving text it has no
 * reason to move: a segment is cut only where the declared order LEAVES the geometric one. Two visual lines that the
 * geometry reads one after the other, and that the tree also declares one after the other, stay in the same segment — so
 * paragraph rebuilding, which reads a segment top to bottom, sees exactly what it saw before
 * (`pdf-reading-order.test.ts`).
 *
 * A group of lines with no ranked cycle at all — pure spacing — follows the group before it rather than being sorted on
 * a rank it does not have.
 *
 * Groups of the SAME rank keep their geometric order, except for the tie-break (`breakRankTies`). Tried and dropped:
 * breaking that tie by the file's order of the runs (it cost headings and glued the entries of a cell on whole pages);
 * breaking it by height alone, whatever the columns; and a rule written inside the sort comparator (mixed with the input
 * index it formed a cycle). Retained: a separate pass after the sort, which moves only ranked lines of different input
 * segments whose horizontal extents overlap, and only among themselves.
 */
export const segmentsInDeclaredOrder = <T extends PositionedItem>(
  allSegments: readonly T[][][],
  rankOf: (item: T) => number | undefined,
): T[][][] => {
  const flat = rankedGroupsOf(splitCrossingLines(allSegments, rankOf), rankOf);
  const ordered = breakRankTies([...flat].sort((a, b) => a.rank - b.rank || a.index - b.index));
  return segmentsOfOrder(ordered);
};

/** Every line group of the page in geometric order, with its rank: the smallest rank of its items, or the rank of the
 *  group before it when it has none. */
const rankedGroupsOf = <T extends PositionedItem>(
  segments: readonly T[][][],
  rankOf: (item: T) => number | undefined,
): RankedGroup<T>[] => {
  const flat: RankedGroup<T>[] = [];
  let previousRank = -1;
  segments.forEach((segment, segmentIndex) =>
    segment.forEach((group) => {
      // Infinity = "no rank yet": never leaks, the check below replaces it with the previous group's rank before use.
      let rank = Infinity;
      for (const item of group) rank = Math.min(rank, rankOf(item) ?? Infinity);
      const isRanked = rank !== Infinity;
      if (!isRanked) rank = previousRank;
      previousRank = rank;
      flat.push({ group, segment: segmentIndex, index: flat.length, rank, ranked: isRanked });
    }),
  );
  return flat;
};

/** The ordered groups cut into segments: a segment goes on while the order walks one geometric segment forward. */
const segmentsOfOrder = <T extends PositionedItem>(ordered: readonly RankedGroup<T>[]): T[][][] => {
  const out: T[][][] = [];
  let current: T[][] = [];
  let previous: RankedGroup<T> | undefined;
  for (const entry of ordered) {
    // A segment continues only while the declared order walks the geometric one FORWARD, one group at a time, inside one
    // geometric segment.
    const continues =
      previous !== undefined && entry.index === previous.index + 1 && entry.segment === previous.segment;
    if (!continues && current.length > 0) {
      out.push(current);
      current = [];
    }
    current.push(entry.group);
    previous = entry;
  }
  if (current.length > 0) out.push(current);
  return out;
};
