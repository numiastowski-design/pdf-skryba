/** The declared order of a tagged page, corrected where independent readings agree against the structure tree: the
 *  notes put last (`placeNotesAfterText`), and the ids the content stream and the geometry both put first hoisted
 *  (`hoistAgainstTree`). A READING-ORDER decision, so this module's: moved from the decoder stage on 11/12/2026,
 *  unchanged. The decoder receives `hoistAgainstTree` as data, in the page reading's rules the page assembly builds
 *  (`extractor/pdf-read.ts`), and applies it where it did before; `./pdf-reading-order.ts` places the notes.
 *  Called by: `extractor/pdf-source.ts#readPageSource` (through `PageReadingRules.hoistOrder`), `./pdf-reading-order.ts`.
 *  Accepted limits (14/12/2026; the app's two pending scenarios were removed with them): where the page's columns read a
 *  tagged page, their order wins over the declared one. A table row cut by an icon reads as three cells (text | picture |
 *  text), so a declared 1, 3, 2 comes out 1, 2, 3 (since 4.2.0); two columns with a picture, taken for a table without rules
 *  (since `40285ce`), may put the picture inside a paragraph. The real pages copied (014 p35, 141 p70) did not regress. */

import type { PdfTextRun } from "../extractor/pdf-source";

/** The declared order with the page's NOTE content moved after the rest, in its relative order, when every note run sits below every other
 *  run that carries text (y goes up: a smaller middle is lower): the role and the geometry must agree, else the order is unchanged. A
 *  word processor may declare each footnote right after the line that calls it; read as declared, its body was published in
 *  mid-sentence. The same rule as the reference of the letters control of the publisher's application (`notesLast`), so both read
 *  the note at the end of the page. Rotated runs (wrong box) and artifacts take no part in the geometry. O(runs + order).
 *  Limit, written: a producer that tags its page footer as content (not `/Artifact`) puts that footer below the notes; the guard then
 *  refuses and the note stays where the tree declares it. */
export const placeNotesAfterText = (
  declaredOrder: readonly string[],
  runs: readonly PdfTextRun[],
  noteIds: ReadonlySet<string>,
): readonly string[] => {
  if (noteIds.size === 0) return declaredOrder;
  let highestNote = -Infinity;
  let lowestOther = Infinity;
  for (const run of runs) {
    if (run.isRotated || run.isArtifact || run.text.trim().length === 0) continue;
    const middle = run.y + run.height / 2;
    if (run.markedContentId !== undefined && noteIds.has(run.markedContentId))
      highestNote = Math.max(highestNote, middle);
    else lowestOther = Math.min(lowestOther, middle);
  }
  if (highestNote === -Infinity || highestNote >= lowestOther) return declaredOrder;
  return [...declaredOrder.filter((id) => !noteIds.has(id)), ...declaredOrder.filter((id) => noteIds.has(id))];
};

/** Where an id (or a cluster of ids) is read and drawn: the stream positions of its runs and the union box of their glyph boxes. */
interface IdGeometry {
  firstIndex: number;
  lastIndex: number;
  left: number;
  right: number;
  bottom: number;
  top: number;
  smallestHeight: number;
}

/** The geometry of each marked-content id from its runs, rotated, artifact and blank runs left out (the exclusions of `placeNotesAfterText`). */
const measureIdGeometry = (runs: readonly PdfTextRun[]): Map<string, IdGeometry> => {
  const geometry = new Map<string, IdGeometry>();
  runs.forEach((run, index) => {
    if (run.markedContentId === undefined || run.isRotated || run.isArtifact || run.text.trim().length === 0) return;
    const box: IdGeometry = {
      firstIndex: index,
      lastIndex: index,
      left: run.x,
      right: run.x + run.width,
      bottom: run.y,
      top: run.y + run.height,
      smallestHeight: run.height,
    };
    const known = geometry.get(run.markedContentId);
    geometry.set(run.markedContentId, known === undefined ? box : uniteGeometry(known, box));
  });
  return geometry;
};

/** The geometry of two ids read as one: the outer stream positions, the union box, the smaller height. */
const uniteGeometry = (a: IdGeometry, b: IdGeometry): IdGeometry => ({
  firstIndex: Math.min(a.firstIndex, b.firstIndex),
  lastIndex: Math.max(a.lastIndex, b.lastIndex),
  left: Math.min(a.left, b.left),
  right: Math.max(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
  top: Math.max(a.top, b.top),
  smallestHeight: Math.min(a.smallestHeight, b.smallestHeight),
});

/** `m` may move before `p`: painted before it, and drawn above it with a disjoint box that overlaps it horizontally. */
const mayMoveBefore = (p: IdGeometry, m: IdGeometry): boolean =>
  p.firstIndex > m.lastIndex && p.top < m.bottom - 0.5 * m.smallestHeight && p.left < m.right && m.left < p.right;

/** The vertical intervals of the two boxes meet: they share a line. */
const sharesLine = (a: IdGeometry, b: IdGeometry): boolean => a.bottom <= b.top && b.bottom <= a.top;

/** A unit that moves whole: ids that follow each other in the tree and share a line, plus the ids without geometry glued to them. */
interface Cluster {
  ids: string[];
  box: IdGeometry | undefined;
}

/** Clusters over the tree order: ids without geometry are skipped for the line test and glued to the cluster of the id before them. */
const buildLineClusters = (order: readonly string[], geometry: ReadonlyMap<string, IdGeometry>): Cluster[] => {
  const clusters: Cluster[] = [];
  let previous: IdGeometry | undefined;
  for (const id of order) {
    const own = geometry.get(id);
    const last = clusters[clusters.length - 1];
    if (own === undefined) {
      if (last === undefined) clusters.push({ ids: [id], box: undefined });
      else last.ids.push(id);
      continue;
    }
    if (last !== undefined && last.box === undefined) {
      last.ids.push(id);
      last.box = own;
    } else if (last?.box !== undefined && previous !== undefined && sharesLine(previous, own)) {
      last.ids.push(id);
      last.box = uniteGeometry(last.box, own);
    } else clusters.push({ ids: [id], box: own });
    previous = own;
  }
  return clusters;
};

/** The most `mayMoveBefore` comparisons one page may spend. Starting value to calibrate: a real page spends a few thousand, a hostile
 *  page of tens of thousands of ids declared in the reverse of the stream and the geometry spends billions unbounded. Spent: the
 *  page abstains and keeps the tree order (`hoistAgainstTree`). Nothing interrupts a synchronous function. */
export const HOIST_MAX_COMPARISONS = 2_000_000;

/** Where a cluster lands among the already placed ones: it climbs past those it may pass, stays put unless it passed at least one, and
 *  lands after the first cluster that blocks it. `undefined` once the shared comparison budget is spent. A placed cluster without
 *  a box is a guard only: `buildLineClusters` grafts the first geometric id onto a leading geometry-less cluster, so one exists only on a page
 *  with no geometry at all, where nothing moves. */
const findLandingIndex = (
  placed: readonly Cluster[],
  box: IdGeometry | undefined,
  budget: { left: number },
): number | undefined => {
  if (box === undefined) return placed.length;
  let cursor = placed.length;
  while (cursor > 0) {
    const theirs = placed[cursor - 1]!.box;
    if (theirs === undefined || !mayMoveBefore(theirs, box)) break;
    if (--budget.left < 0) return undefined;
    cursor--;
  }
  return cursor;
};

/** The declared order corrected where the content stream and the geometry BOTH put an id before the one the tree declares first.
 *  Why: a word processor may group a numbered list in the tree across a heading and a table: items « 2.1. » and « 2.2. » (the latter
 *  drawn under the table) are declared BEFORE the `H1` above them, which is the first marked content of the stream and the
 *  highest line of the page; read as declared, the heading was published after « 2.1. » and lost its rank. Two independent readings agree
 *  against the tree, so they win.
 *  Rule: an id named twice is read at its first place. Walking that order, an id `m` moves left past a predecessor `p` iff every run of `p`
 *  is painted after every run of `m` AND `p` lies entirely under `m` (its top below `m`'s bottom by half `m`'s smallest run height, so a
 *  title and smaller text on one baseline are not one under the other) with the boxes overlapping horizontally (columns never cross). An id
 *  with no geometry (no run, or only blank, rotated or artifact runs: the same exclusions as `placeNotesAfterText`) is transparent: passed by
 *  the move, never blocking, and glued to the unit of the id before it in the tree (Word tags apart the tab between a bullet and its text).
 *  The unit that moves is a LINE CLUSTER, not an id: ids that follow each other in the tree (ids without geometry skipped) and whose vertical
 *  intervals meet share a line and form one cluster (union box, min/max stream index over all its runs, smallest run height). Word tags apart
 *  the number « 2.1. » (x 72-90, its text at 108) and the end of a line (« ) in the », x 472-523): narrow fragments that would block the move
 *  alone. A move stopped by a blocking cluster lands after it and after the ids without geometry glued to it. The first geometric
 *  predecessor cluster that fails the test stops the move. Roles are ignored here, only positions (a text id can come before a `Note` id;
 *  `placeNotesAfterText` never writes into the order, the notes are put last afterwards where it does not abstain). O(ids²) comparisons at worst, bounded by
 *  `HOIST_MAX_COMPARISONS` per page: past it the tree order comes back as declared (abstention). With no duplicate and no move, the SAME array
 *  comes back; an id named twice yields a new, deduplicated array.
 *  Limits, written: a page whose tree AND stream read line by line across two columns forms a cluster astride the gutter (the document's own
 *  order, accepted). A box « In short » at the top of a page, painted first but tagged LAST by an accessibility-minded author, comes back to
 *  the top (a geometric reading, defensible for search). A table page that is not rebuilt can come out in partial order (a cell column that
 *  does not overlap stays behind). With a tagged footer under a note, the paragraphs after a note call come back before the note even where
 *  `placeNotesAfterText` abstains. */
export const hoistAgainstTree = (declaredOrder: readonly string[], runs: readonly PdfTextRun[]): readonly string[] => {
  const order = [...new Set(declaredOrder)];
  const placed: Cluster[] = [];
  const budget = { left: HOIST_MAX_COMPARISONS };
  for (const cluster of buildLineClusters(order, measureIdGeometry(runs))) {
    const landing = findLandingIndex(placed, cluster.box, budget);
    if (landing === undefined) return declaredOrder;
    placed.splice(landing, 0, cluster);
  }
  const hoisted = placed.flatMap((cluster) => cluster.ids);
  return hoisted.length === declaredOrder.length && hoisted.every((id, index) => id === declaredOrder[index])
    ? declaredOrder
    : hoisted;
};
