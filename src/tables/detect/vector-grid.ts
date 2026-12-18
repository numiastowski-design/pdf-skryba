/** The grid a page DRAWS: which painted lines are a table's boundaries, how the vote picks a region's extent, and how
 *  many regions one page holds.
 *  Not here: the borderless case, read from aligned columns (`./aligned-grid.ts`), the cells read from real
 *  intersections (`./intersection-cells.ts`), nor what a grid becomes (`tables/render/pdf-table-render.ts`).
 *  Called by: the detector (`./pdf-table-detector.ts`). */

import { computeMaximum, computeMinimum } from "../../util";
import type { ClassifiedLine, TableGrid } from "doc-ir/internal";
import {
  CLUSTER_TOLERANCE,
  clusterGroups,
  clusterPositions,
  MIN_BOUNDARIES,
  type PositionGroup,
} from "./position-clusters";
import { lowerBound } from "./intervals";
import { splitByOrientation } from "doc-ir/internal";
import { SAME_POSITION_PT } from "../rules";
import { MIN_COVERAGE } from "./rules";

/** A candidate border line must span at least this fraction of the grid's own bounding box on its cross axis to be
 *  part of THIS grid, rather than an unrelated mark elsewhere on the page (a footer rule, a decorative underline) that
 *  merely happens to be axis-aligned. */
const MIN_SPAN_COVERAGE = MIN_COVERAGE;

// The two discriminants of a local row boundary. A horizontal that crosses only part of the table is the signature
// of a vertical merge: the cells it does not cross are merged with the ones below. It must still be told from a
// decoration, and snapping alone does not do it: a data bar at its maximum and a cell background snap as well as a
// real separator. Hence a snap tolerance and a maximal thickness, both starting values to calibrate.

/** An end closer than this to an established column boundary falls on it. */
const SEPARATOR_SNAP_TOLERANCE = SAME_POSITION_PT;

/** Beyond this thickness it is no longer a rule but a FILL: a cell background or a data bar. Measured on two
 *  templates: rules at 0.1 and 0.5 pt, fills and bars at 6.5 / 8.0 / 16.1 / 18.0 / 29.4 pt. The gap is clear, but it
 *  rests on two producers, and a producer may paint its borders as thin filled rectangles.
 *
 *  TWO USES: a local separator must be thinner (step 5), and a lying fill's short side does not vote (step 2). For the
 *  second, measured on 38 French and English PDFs: the short sides of lying rectangles are ≤ 1.68 pt (319 underlines)
 *  or ≥ 3 pt (107 fills). STARTING VALUE TO CALIBRATE, for both uses. */
export const MAX_SEPARATOR_THICKNESS = 2;

/** The share of the interval [bMin, bMax] that [aMin, aMax] covers. */
const measureOverlapFraction = (aMin: number, aMax: number, bMin: number, bMax: number): number => {
  const span = bMax - bMin;
  if (span <= 0) return 0;
  const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin);
  return Math.max(0, overlap) / span;
};

/** A real grid read from painted border lines: the first region of the page only; `buildGridsFromVectorLines` gives
 *  them all. */
export function buildGridFromVectorLines(lines: readonly ClassifiedLine[]): TableGrid | undefined {
  return buildGridsFromVectorLines(lines)[0];
}

/** Regions searched on one page at most. A safety bound, not a design limit: the loop ends by itself once no group
 *  of verticals agrees. */
const MAX_REGIONS_PER_PAGE = 8;

/** Passes, ACCEPTED OR NOT, that one page may cost. A pass whose region is dropped (it sits inside a band already
 *  accepted: the inner edges of a wide fill box) consumes its group and costs a pass without adding a grid, so counting
 *  accepted regions alone ended the search with a box unexamined: one measured page needs 9 passes for 7 boxes, against
 *  a cap of 8 (`vector-grid.test.ts`). A pass costs whether its grid is accepted, discarded or its vote failed
 *  (`judgeRegion`). Each pass consumes at least its seed, so the loop ends by itself; this only bounds the cost.
 *  STARTING VALUE TO CALIBRATE: one measured page (9 passes), twice the region cap kept as the margin. */
const MAX_PASSES_PER_PAGE = 2 * MAX_REGIONS_PER_PAGE;

/** Boundaries (rows, columns) of a REAL region after a FAILED vote: 2 each, i.e. at least 1 row x 1 column. A grid found
 *  after a failed vote must have it to be kept. STARTING VALUE TO CALIBRATE, two populations measured. To find: a
 *  « Cohorts » region of ONE row x 2 columns in its source, which died at 3. To refuse: with the search going on
 *  unconditionally, 40 of 1 107 fixture pages changed (page-edge 1 x 3 and 1 x 1 frames, 1 x 1 boxes, one-column boxes)
 *  and 3 false tables appeared on 77 well-built Word PDFs of at most 15 pages. With the rule and the licence below, 4 of
 *  1 107 fixture pages and 8 of 3 511 word-corpus pages change, every added grid being 2 x 2 or more; on the 77 PDFs
 *  tables found 219 -> 221 of 319, missed 100 -> 98, false 42 -> 42. The gap is a count of rules, not a continuum. At 2
 *  rather than 3, the 24 other regions that open on five documents are all absorbed downstream (one-column fill,
 *  `isBoxesInVoidsRegion`); nothing new is published. */
const MIN_BOUNDARIES_AFTER_FAILED_VOTE = 2;

/** Boundaries (rows, columns) a grid needs to LICENSE the search past a failed vote: 2 each, i.e. ONE row x one column
 *  at least. A higher value was meant to keep a title strip from reopening the search into a cascade of false grids.
 *  Measured at 2 on 247 PDFs (those with at least one region at 3; the others have no accepted grid, so the licence
 *  cannot apply): +47 regions (+1.0 %), of which 38 are published FLAT, 2 refused and 7 become tables; 6 tables
 *  published that were absent at 3, all 6 TRUE against their Word source, 0 false, 0 table lost. The cascade did not
 *  reproduce.
 *  WRITTEN LIMIT: the words of those 38 flat regions are counted by the corpus bench, not by this constant's measure. */
const MIN_BOUNDARIES_TO_LICENSE_SEARCH = 2;

const licensesSearch = (grid: TableGrid): boolean =>
  grid.rowBoundaries.length >= MIN_BOUNDARIES_TO_LICENSE_SEARCH &&
  grid.colBoundaries.length >= MIN_BOUNDARIES_TO_LICENSE_SEARCH;

const isWeakRegion = (grid: TableGrid): boolean =>
  grid.rowBoundaries.length < MIN_BOUNDARIES_AFTER_FAILED_VOTE ||
  grid.colBoundaries.length < MIN_BOUNDARIES_AFTER_FAILED_VOTE;

/** Merged verticals above which a page reads no vector grid at all: it abstains, and the text flows on (prose, or the
 *  gutter and alignment stages). A safety cap on COST, not a design limit: the vote is indexed, but a page of tens of
 *  thousands of separate border pieces is a drawing, not a table. STARTING VALUE TO CALIBRATE: one population measured,
 *  a synthetic dense page (4 800 / 10 000 / 20 000 pieces); real pages are not measured, and no tested fixture reaches
 *  the cap. */
export const MAX_MERGED_VERTICALS_PER_PAGE = 2_000;

/**
 * Every grid of a page, in the order the vote finds them. The vote of step 2 picks the largest group of verticals
 * agreeing on their extent, so it sees one table per page: the search repeats it on what is left.
 *
 * Each pass consumes the vote's group, not everything it admitted. A page frame or a shared left edge crosses
 * several tables: it is admitted as a boundary in each and belongs to the group of none. Removing it on the first
 * pass would take the next region's right edge, hence its last column.
 */
export function buildGridsFromVectorLines(lines: readonly ClassifiedLine[]): TableGrid[] {
  const { horizontals, verticals } = splitByOrientation(lines);
  if (horizontals.length < MIN_BOUNDARIES || verticals.length < MIN_BOUNDARIES) return [];

  // STEP 1: merging the collinear segments. Most producers paint a column separator as a stack of segments, one per
  // cell: measuring one segment measures a row height, not a column.
  const mergedVerticals = mergeCollinear(
    verticals.map((vertical) => ({
      at: vertical.x,
      low: vertical.yMin,
      high: vertical.yMax,
      thickness: vertical.thickness ?? 0,
    })),
    true,
  );
  const mergedHorizontals = mergeCollinear(
    horizontals.map((horizontal) => ({
      at: horizontal.y,
      low: horizontal.xMin,
      high: horizontal.xMax,
      thickness: horizontal.thickness ?? 0,
    })),
  );

  if (mergedVerticals.length > MAX_MERGED_VERTICALS_PER_PAGE) return [];

  const grids: TableGrid[] = [];
  let remainingVerticals: readonly MergedLine[] = mergedVerticals;
  const searchState = { failedVotes: 0, lastPassFailed: false };
  for (let pass = 0; pass < MAX_PASSES_PER_PAGE && grids.length < MAX_REGIONS_PER_PAGE; pass++) {
    const region = buildOneRegion(remainingVerticals, mergedHorizontals);
    if (region === undefined) break;
    remainingVerticals = remainingVerticals.filter((vertical) => !region.consumed.has(vertical));
    // A vote that yields no region (typically the two ends of ONE hyperlink underline, which tie with a real two-border
    // table and win by sitting higher) is consumed, and the search goes on ONLY IF a grid that LICENSES it is already
    // accepted on the page (`MIN_BOUNDARIES_TO_LICENSE_SEARCH`). A region found after such a failure is accepted from 2
    // row boundaries (`MIN_BOUNDARIES_AFTER_FAILED_VOTE`). WRITTEN LIMIT, unmeasured: a one-row MULTI-column page-edge
    // strip would then publish if nothing downstream absorbs it; to be counted on the fixture corpus before any further
    // loosening. The unconditional continuation was measured and set aside (see `buildOneRegion`, tried 1).
    const verdict = judgeRegion(region.grid, grids.some(licensesSearch), searchState);
    if (verdict === "stop") break;
    if (verdict === "skip") continue;

    // Regions do not nest: a rule, not a threshold. The later passes first find the leftovers of what is already
    // accepted (separators that stop one row early, the vertical edges of coloured bars), all inside the band of an
    // accepted region. The rendering assumes the same, since it walks down the page alternating prose and table. The
    // vote's group is consumed anyway, or the same region would be elected again.
    //
    // Written limit: two tables side by side at the same height overlap vertically, so the second is dropped. When the
    // vote takes both into ONE grid (their verticals agree), `./side-by-side-grids.ts` splits it at the gutter.
    if (!overlapsAnyGrid(verdict, grids)) grids.push(verdict);
  }
  return grids;
}

/** Does the band of `grid` (from its first to its last row boundary) overlap the band of one of `grids`? */
const overlapsAnyGrid = (grid: TableGrid, grids: readonly TableGrid[]): boolean => {
  const top = grid.rowBoundaries[0]!;
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  return grids.some((other) => {
    const otherTop = other.rowBoundaries[0]!;
    const otherBottom = other.rowBoundaries[other.rowBoundaries.length - 1]!;
    return top > otherBottom && bottom < otherTop;
  });
};

/** What to do with the region a vote produced: the grid to take, `"skip"` or `"stop"`.
 *  `"skip"` (the vote failed, its lines are consumed, the next vote is tried) is allowed ONLY once the page holds a real
 *  table (`hasRealTable`) and never twice in a row. `"stop"` ends the search: with no real table yet, a failed vote (an
 *  underline) is the brake that keeps invisible page frames from becoming grids; two failures in a row are too much
 *  noise to trust the next region. Skipping blindly was measured: false grids. */
function judgeRegion(
  grid: TableGrid | undefined,
  hasRealTable: boolean,
  state: { failedVotes: number; lastPassFailed: boolean },
): TableGrid | "skip" | "stop" {
  if (grid === undefined) {
    if (!hasRealTable || state.lastPassFailed) return "stop";
    state.failedVotes++;
    state.lastPassFailed = true;
    return "skip";
  }
  state.lastPassFailed = false;
  return state.failedVotes > 0 && isWeakRegion(grid) ? "stop" : grid;
}

/** One region: the vote, the admission, and the verticals that vote consumes. */
function buildOneRegion(
  mergedVerticals: readonly MergedLine[],
  mergedHorizontals: readonly MergedLine[],
): { grid: TableGrid | undefined; consumed: Set<MergedLine> } | undefined {
  // STEP 2: THE EXTENT BY VOTE, NOT BY THRESHOLD.
  //
  // Taking the reference extent over ALL lines, page frame included, then requiring a vertical to cover 60 % of it,
  // lets the frame set the reference to the whole sheet, and no table separator can reach it: 213 real verticals, ONE
  // survivor. Such a filter is meant to keep an isolated mark from making a false column; its real effect is the
  // reverse: the isolated mark is the frame, and it eliminates the real grid.
  //
  // A mutual overlap was tried and MEASURED INSUFFICIENT: on a second document the table filled 82 % of the page
  // height, so the frame passed the 60 % threshold again and the extent reopened on the sheet. A threshold on a
  // continuum does not separate these two populations.
  //
  // What really separates them is in the data: the separators of one table have NEARLY IDENTICAL intervals (seven
  // times `[66 ; 707]`), while the frame is ALONE on its interval. Hence a vote, the largest group of verticals
  // agreeing on their extent, and a vote does not depend on the ratio between the table's height and the page's.
  //
  // A LYING FILL DOES NOT VOTE. The short side of a filled rectangle wider than tall is a vertical as long as the
  // rectangle is thick. Two such sides agree with each other exactly, so a logo fill ties with a two-border table and
  // wins the tie by height (`findLargestAgreeingExtent`); its region then fails and the search stops. Measured on one
  // document: both instruction tables lost to prose.
  //
  // The rule: thicker than a rule (`MAX_SEPARATOR_THICKNESS`) AND no longer than its thickness plus
  // `CLUSTER_TOLERANCE`. Two existing constants, no new one. The two populations, measured on 38 French and English
  // PDFs, among verticals thicker than 2 pt, length minus thickness: -5.70 to 0.29 pt for the short sides of lying
  // fills (107), 4.46 pt and more for everything else (128: standing fills, page frames). STARTING VALUE TO
  // CALIBRATE; the 0.29 comes from rounded fills. Such a vertical stays ADMISSIBLE as a boundary (step 3); it is only
  // kept out of the vote. Effect measured: 6 pages change in 4 documents, no false grid gained.
  //
  // WHAT IS SAFE BY CONSTRUCTION. A border painted as a thin fill (0.48 pt) is at most 2 pt thick, so it still votes;
  // a standing fill is longer than its thickness by at least 4.46 pt. Remaining risk: a table painted ONLY with lying
  // row backgrounds and no rule loses its grid. None in the corpus; the closest, highlight bands, have their regions
  // found after a failed vote and refused downstream (`isBoxesInVoidsRegion`): no table is published
  // (`extractor/pdf-vector-failed-vote.fixtures.test.ts`).
  //
  // TRIED AND SET ASIDE, so nobody does it again:
  // 1. **Keeping the search going after a failed region** instead of stopping: 8 false grids. Narrowed instead
  //    (`judgeRegion`): it goes on only on a page with a real table and keeps only regions that pass
  //    `MIN_BOUNDARIES_AFTER_FAILED_VOTE`.
  // 2. **Also keeping THIN short sides out of the vote** (underlines, ≤ 1.68 pt). An underline stops the search on 35
  //    passes over 18 documents and never yields a region, yet it acts as a brake: without it, two pages gain a false
  //    table (an invisible page frame), three a mute grid, and one document loses 5 of its 29 level-1 headings, turned
  //    into bold paragraphs. Its only target stays refused: its 9 × 2 grid is then found, and refused for 67 glyphs
  //    outside its columns. WRITTEN LIMIT: on that page the underline still wins and stops the search.
  //    Retried on the bench documents (a vertical of at most 2 pt and no longer than its thickness + 2 pt stays out
  //    of the vote): it fixes one document whose Word hyperlink underlines (10 ends of 0.60-0.84 pt, against table
  //    borders of 296.31 pt and more) beat the table borders 2 votes to 1, from 2 to 4 tables of 4, the other bench
  //    documents unmoved. It breaks five existing tests (`pdf-block-images` twice, `pdf-page-decoration`,
  //    `pdf-cell-prose`, `pdf`), so it was reverted: the brake is real on those pages. The real marks of the fixed
  //    pages are in `./vector-grid.test.ts` (expected failures). A rule that lets that document through and keeps the
  //    brake elsewhere needs a discriminant measured on those documents.
  //
  // WRITTEN LIMITS (no discriminant defined, so this abstains; words are kept in every case):
  // 1. **A banner painted as ONE lone fill is no grid** (a 405.9 x 19.6 pt fill with no rule). Its two short sides are
  //    lying fill ends, which do not vote; the truth is a one-cell table, a heading is published. Letting such a side
  //    vote would undo the lying-fill rule (logo fills).
  // 2. **A stack of shaded text lines reads as a one-column table** (ten link lines, each on a 14.6 pt band from
  //    x = 65.5 to 566.5, bands touching). The touching bands chain into one border per side (`mergeCollinear`), which
  //    is no longer a lying fill. A « fills only, no rule » veto is not safe: seven code boxes, true one-cell tables,
  //    are painted with fills alone. Nothing measured tells a shaded paragraph from a shaded one-column table (row
  //    count: 3 boundaries per true box against 11 here, two populations of one document each: not a threshold).
  // 3. **A one-cell table with no mark at all** (a title above a 4-column grid, the topmost mark of the page being the
  //    grid). Nothing to read; the heading is published.
  const voters = mergedVerticals.filter((vertical) => !isLyingFillEnd(vertical));
  const vote = growToNestedBorders(voteOfRulesOverInnerFills(voters, mergedHorizontals), voters, mergedHorizontals);
  if (vote === undefined) return undefined;
  const rowExtent = vote.extent;
  const consumed = new Set(vote.members);

  // STEP 3: the admission stays generous: every vertical that covers the extent is a boundary. This recovers the
  // table's right edge when it coincides with the page frame, and the separators that stop one row early. One
  // exception, when RULES won the vote: a fill that does not run the whole extent is a background inside the table
  // (`voteOfRulesOverInnerFills`), not a column boundary. The vote's own members are boundaries whatever their coverage:
  // a sub-column separator of a nested header (`growToNestedBorders`) runs only under its header.
  //
  // TRIED AND SET ASIDE: the converse, admitting the separators that share an end with WINNING outer borders and run
  // under part of the table only (the second table of 18 p16: two separators under its two title rows, 54 % of its
  // height). In agreeing pairs holding two rows, it found that table and three others, but it also admitted two gauge
  // marks of a report card (an empty column in two rows); alone, three marks crossed by header text (47 p17, table lost).
  // The geometry cannot tell them apart; the text can: such separators are added once the grid is built, where a word
  // stands on each side of them in every row they run (`../refine/partial-separators.ts`, 16/12/2026).
  const isRuleVote = vote.members.every(isRule);
  const gridVerticals = mergedVerticals.filter(
    (vertical) =>
      consumed.has(vertical) ||
      (measureOverlapFraction(vertical.low, vertical.high, rowExtent.low, rowExtent.high) >= MIN_SPAN_COVERAGE &&
        !(isRuleVote && !isRule(vertical) && !spansExtent(vertical, rowExtent))),
  );
  const colBoundaries = clusterPositions(gridVerticals.map((vertical) => vertical.at)).sort((a, b) => a - b);
  if (colBoundaries.length < MIN_BOUNDARIES) return { grid: undefined, consumed };

  // STEP 4: the horizontals are bounded to the table's extent, besides having to cross it. Without the bound the
  // frame's horizontals, which cross the whole width, reopen the grid on the sheet and pull in header and footer.
  const columnExtent = { low: colBoundaries[0]!, high: colBoundaries[colBoundaries.length - 1]! };

  // STEP 5: the local boundaries, the ones that carry a `rowspan`. The separator between the two levels of a header
  // runs only under the sub-columns it separates, so the coverage threshold rejects it. Two guards, since snapping
  // alone is not enough: both ends fall on column boundaries already established, and the source is a rule, not a
  // fill.
  const snapsToColumn = (x: number): boolean =>
    colBoundaries.some((boundary) => Math.abs(boundary - x) <= SEPARATOR_SNAP_TOLERANCE);
  const isLocalSeparator = (horizontal: MergedLine): boolean =>
    horizontal.high > horizontal.low &&
    horizontal.thickness <= MAX_SEPARATOR_THICKNESS &&
    snapsToColumn(horizontal.low) &&
    snapsToColumn(horizontal.high);

  const gridHorizontals = mergedHorizontals.filter(
    (horizontal) =>
      (measureOverlapFraction(horizontal.low, horizontal.high, columnExtent.low, columnExtent.high) >=
        MIN_SPAN_COVERAGE ||
        isLocalSeparator(horizontal)) &&
      horizontal.at >= rowExtent.low - CLUSTER_TOLERANCE &&
      horizontal.at <= rowExtent.high + CLUSTER_TOLERANCE,
  );
  const rowBoundaries = clusterPositions(gridHorizontals.map((horizontal) => horizontal.at)).sort((a, b) => b - a);
  if (rowBoundaries.length < MIN_BOUNDARIES) return { grid: undefined, consumed };
  if (colBoundaries.length === MIN_BOUNDARIES && isPileOfBands(vote.members, gridHorizontals, rowBoundaries))
    return { grid: undefined, consumed };
  return { grid: { rowBoundaries, colBoundaries }, consumed };
}

/** How close a painted line must lie to an image side, and how far at most it may run past it, to be that side's
 *  frame. The collinear-grouping tolerance, reused. */
const IMAGE_FRAME_TOLERANCE = CLUSTER_TOLERANCE;

/**
 * THE PAINTED LINES MINUS IMAGE FRAMES. A rectangle whose FOUR sides each run along one image is a frame around that
 * image, never a grid border. One document strokes a grey 1 pt rectangle 0.5 pt outside each screenshot; two such
 * frames share an abscissa, merge, cover 60.5 % of the table's height (`MIN_SPAN_COVERAGE`), and gave the table two
 * empty columns.
 *
 * A side is a line parallel to an image side, within `IMAGE_FRAME_TOLERANCE` of it, whose extent stays within the
 * image's own ± the same tolerance. Measured on 39 French and English PDFs, lines within 2 pt of an image side: frames
 * at d ≤ 1.6 pt overhanging the image side by ≤ 0.65 pt (27 lines), against real table borders overhanging it by
 * ≥ 29.15 pt (13 lines). No real border makes the four sides of an image. STARTING VALUES TO CALIBRATE. The d gap is
 * narrow: 1.6 against 2.57 pt, the lower edge of a footer on its colour band, which has no overhang. Effect measured:
 * one page changes (grid 8 × 4 → 4 × 2).
 *
 * TRIED AND SET ASIDE, so nobody does it again:
 * 1. **"Edge", line by line**: every line along an image side, framed or not (49 lines, 4 documents). It makes a false
 *    1 × 2 grid: the left edge of a box glued to a screenshot leaves, and the vote admits the rest.
 * 2. **"Contained in an image"**: every line inside an image's box. One page moves 711 words of its table to later
 *    pages, and two pages lose their grids.
 */
export function removeImageFrames(
  lines: readonly ClassifiedLine[],
  images: readonly { xMin: number; xMax: number; yMin: number; yMax: number }[],
): ClassifiedLine[] {
  const tolerance = IMAGE_FRAME_TOLERANCE;
  type Side = "left" | "right" | "bottom" | "top";
  /** The side of `image` that `line` runs along, if any. */
  const findFramedSide = (line: ClassifiedLine, image: (typeof images)[number]): Side | undefined => {
    if (line.orientation === "vertical") {
      if (line.yMin < image.yMin - tolerance || line.yMax > image.yMax + tolerance) return undefined;
      if (Math.abs(line.x - image.xMin) <= tolerance) return "left";
      if (Math.abs(line.x - image.xMax) <= tolerance) return "right";
      return undefined;
    }
    if (line.xMin < image.xMin - tolerance || line.xMax > image.xMax + tolerance) return undefined;
    if (Math.abs(line.y - image.yMin) <= tolerance) return "bottom";
    if (Math.abs(line.y - image.yMax) <= tolerance) return "top";
    return undefined;
  };
  const framedImages = images.filter(
    (image) =>
      new Set(lines.map((line) => findFramedSide(line, image)).filter((side) => side !== undefined)).size === 4,
  );
  if (framedImages.length === 0) return [...lines];
  return lines.filter((line) => !framedImages.some((image) => findFramedSide(line, image) !== undefined));
}

/** A merged line: one position, and the union of the extents of every segment at it. */
export interface MergedLine {
  at: number;
  low: number;
  high: number;
  /** The thinnest source among the merged segments. A fill and a rule may share a position (the edge of a cell
   *  background along its border): the minimum answers whether a real rule is there. */
  thickness: number;
}

/** Groups by position (within `CLUSTER_TOLERANCE`) and takes the union of the extents; without it each segment is
 *  measured alone.
 *
 *  The union is destructive, a known defect left as is: when a segment contains another at the same position, the
 *  union is the container and the contained one disappears. A page frame thus swallows the edge of a box sharing
 *  its abscissa, no vote can form around the box, and its frame is lost from the rendering. Its text stays, as
 *  prose.
 *
 *  Tried and set aside:
 *
 *  1. Leaving out of the merge every segment that contains another, while keeping it admissible as a boundary. It
 *     isolates the box, but the pieces of a table border and the box's edge are all non-containers, so their union
 *     mixes them again: they would have to be chained, which brings a distance back.
 *  2. Chaining the rest by their gap. The gaps between pieces of one separator and between different structures
 *     interleave: no cut-off exists (see below for what does separate them).
 *  3. Replacing this path with intersections, as pdfplumber does: see `findCellsByIntersection`.
 *
 *  VERTICALS ONLY (`cutUncrossedGaps`): item 2 above is dead for the gap SIZE, not for every gap. What separates the
 *  two populations is what crosses the gap. Measured on seven documents (every same-abscissa gap over 2 pt): a border
 *  painted in pieces has another border running across the gap (gaps of 18.4 and 19.2 pt crossed by the left border;
 *  a synthetic 2.4 pt one); stacked tables and an underline's end beside a border have nothing across it (14.2 to
 *  18.3 pt, 36 pt). The sizes interleave, the crossing does not. Cutting at EVERY gap (a plain « chain within 2 pt »)
 *  was tried and set aside: it split the borders of one table, and the grid lost its right column. HORIZONTALS keep
 *  the union: no measurement asked for the cut. WRITTEN LIMIT: a page frame crosses every gap, so beside one the union
 *  stays.
 *
 *  The defect is accepted: it loses a frame, never text.
 *
 *  A CUT RUN FAR FROM ITS GROUP'S CENTRE STANDS WHERE IT IS PAINTED. The group chains over the page's whole height, so
 *  two tables one above the other lend their separators to one centre: 55-PA p27 (18/12/2026), 214.4 under 216.7 under
 *  218.7, centre 217.1, out of reach of the strokes at 214.1 and 214.6 (`SAME_POSITION_PT`) when the merges look for
 *  them (`./merged-cells.ts`): two columns read as one cell, « 0 22(1)(a)(i) ». Within that reach the centre stays. */
export function mergeCollinear(segments: readonly MergedLine[], shouldCutUncrossedGaps = false): MergedLine[] {
  // The members of each abscissa are the chained group's own (never a window around its centre); one sort, no rescans
  // (each abscissa scanning the whole page cost seconds on 20 000 pieces).
  const groups = clusterGroups(segments, (segment) => segment.at);
  if (!shouldCutUncrossedGaps) return groups.map(uniteGroup);
  const runsByPosition = groups.map(chainTouchingSegments);
  const isGapCrossed = buildGapCrossingTest(runsByPosition);
  return runsByPosition.flatMap((runs, group) => joinCrossedRuns(runs, group, isGapCrossed));
}

/** One line at the group's centre: the union of its members' extents, and the thinnest member's thickness. */
const uniteGroup = ({ center: at, members }: PositionGroup<MergedLine>): MergedLine => {
  const union: MergedLine = { at, low: Infinity, high: -Infinity, thickness: Infinity };
  for (const member of members) {
    union.low = Math.min(union.low, member.low);
    union.high = Math.max(union.high, member.high);
    union.thickness = Math.min(union.thickness, member.thickness);
  }
  return union;
};

/** A run of one abscissa, and the positions of its own segments: their sum and count. */
interface PaintedRun extends MergedLine {
  positionSum: number;
  segmentCount: number;
}

/** The run as a line: at its group's centre, or at its own segments' when that centre is out of their reach. */
const placeRun = ({ at, low, high, thickness, positionSum, segmentCount }: PaintedRun): MergedLine => {
  const painted = positionSum / segmentCount;
  return { at: Math.abs(painted - at) > SAME_POSITION_PT ? painted : at, low, high, thickness };
};

/** The runs of one abscissa: its segments chained while they touch (within `CLUSTER_TOLERANCE`), sorted by start. */
const chainTouchingSegments = ({ center: at, members }: PositionGroup<MergedLine>): PaintedRun[] => {
  const runs: PaintedRun[] = [];
  for (const member of [...members].sort((a, b) => a.low - b.low || a.high - b.high)) {
    const lastRun = runs[runs.length - 1];
    if (lastRun !== undefined && member.low <= lastRun.high + CLUSTER_TOLERANCE) {
      lastRun.high = Math.max(lastRun.high, member.high);
      lastRun.thickness = Math.min(lastRun.thickness, member.thickness);
      lastRun.positionSum += member.at;
      lastRun.segmentCount++;
    } else {
      const { low, high, thickness } = member;
      runs.push({ at, low, high, thickness, positionSum: member.at, segmentCount: 1 });
    }
  }
  return runs;
};

/** Does a run of another abscissa than the one at index `group` cross the gap between the runs `a` and `b`? */
type GapCrossingTest = (a: MergedLine, group: number, b: MergedLine) => boolean;

/**
 * The crossing test over every run of the page. A GAP between two runs of one abscissa is a CUT only when no run at
 * ANOTHER abscissa crosses it. A border painted in pieces is bridged by the table's other borders (the left one runs on
 * across the gap); two stacked tables, or an underline's end beside a border, have nothing across it (see
 * `mergeCollinear`). STARTING RULE, not a calibrated threshold: it only reuses `CLUSTER_TOLERANCE`.
 *
 * The question is « does a run of another abscissa start at or before `a.high + tol` and end at or after `b.low - tol` »:
 * the runs sorted by start, with a running best end per prefix (the two best ends of two DIFFERENT abscissae, so that
 * the asker's own abscissa can be set aside), answer it by binary search. The runs are never modified (the output holds
 * copies), so the index is built once. Two distinct abscissae are more than `CLUSTER_TOLERANCE` apart (cluster centres
 * of separated clusters), so « another abscissa » is « another index ».
 */
const buildGapCrossingTest = (runsByPosition: readonly (readonly MergedLine[])[]): GapCrossingTest => {
  const byStart = runsByPosition
    .flatMap((runs, group) => runs.map((run) => ({ run, group })))
    .sort((a, b) => a.run.low - b.run.low);
  interface PrefixBest {
    readonly high: number;
    readonly group: number;
    readonly otherHi: number;
  }
  const prefix: PrefixBest[] = [];
  for (const { run, group } of byStart) {
    const previous = prefix[prefix.length - 1] ?? { high: -Infinity, group: -1, otherHi: -Infinity };
    if (run.high > previous.high) {
      prefix.push({ high: run.high, group, otherHi: group === previous.group ? previous.otherHi : previous.high });
    } else if (group !== previous.group && run.high > previous.otherHi) {
      prefix.push({ high: previous.high, group: previous.group, otherHi: run.high });
    } else prefix.push(previous);
  }
  return (a, group, b) => {
    const startedCount = lowerBound(byStart.length, (i) => byStart[i]!.run.low > a.high + CLUSTER_TOLERANCE);
    if (startedCount === 0) return false;
    const best = prefix[startedCount - 1]!;
    return (best.group === group ? best.otherHi : best.high) >= b.low - CLUSTER_TOLERANCE;
  };
};

/** The runs of the abscissa at index `group`, copies joined across every gap another abscissa crosses. */
const joinCrossedRuns = (runs: readonly PaintedRun[], group: number, isGapCrossed: GapCrossingTest): MergedLine[] => {
  const joinedRuns: PaintedRun[] = [];
  for (const run of runs) {
    const lastRun = joinedRuns[joinedRuns.length - 1];
    if (lastRun !== undefined && isGapCrossed(lastRun, group, run)) {
      lastRun.high = Math.max(lastRun.high, run.high);
      lastRun.thickness = Math.min(lastRun.thickness, run.thickness);
      lastRun.positionSum += run.positionSum;
      lastRun.segmentCount += run.segmentCount;
    } else joinedRuns.push({ ...run });
  }
  return joinedRuns.map(placeRun);
};

/** A painted line no thicker than a rule (`MAX_SEPARATOR_THICKNESS`). */
const isRule = (line: MergedLine): boolean => line.thickness <= MAX_SEPARATOR_THICKNESS;

/** Does `line` run the whole of `extent`, both ends within `CLUSTER_TOLERANCE`? */
const spansExtent = (line: MergedLine, extent: MergedLine): boolean =>
  line.low <= extent.low + CLUSTER_TOLERANCE && line.high >= extent.high - CLUSTER_TOLERANCE;

/**
 * THE VOTE, WHERE RULES OUTRANK THE BACKGROUNDS THEY ENCLOSE. Word paints a background behind every text line; in a
 * column the backgrounds touch, so their short sides chain (`mergeCollinear`) into verticals hundreds of points long,
 * thicker than a rule and no longer lying fill ends. On doc 10-pco p11, ten such chains (10.9 pt thick) agreed on
 * 99.0..457.7 and outvoted the nine real borders (0.2 and 1 pt) on 91.9..534.1: the grid lost its header, first and
 * last rows. When the plain vote is won by fills ONLY and a group of rules, grown to its nested borders
 * (`growToNestedBorders`), has an extent CONTAINING theirs and stands around them, the rules win: the fills are
 * backgrounds inside the table they draw. The groups are tried largest first: the largest group of the page may be
 * another table (18 p13: a header's shaded cells win the plain vote; the table above, 7 rules, is the largest group; the
 * header's own sub-columns, 5 rules, grow to the outer borders around the shaded cells). Containment, not a count: the
 * two ends of one underline (two thin agreeing lines) cannot contain a fill-only table, which keeps its vote. A page
 * with no rule votes as before, so the fill-only boxes of step 2's limit 2 keep their grid. No new threshold.
 */
function voteOfRulesOverInnerFills(
  voters: readonly MergedLine[],
  horizontals: readonly MergedLine[],
): { extent: MergedLine; members: MergedLine[] } | undefined {
  const vote = findLargestAgreeingExtent(voters);
  if (vote === undefined || vote.members.some(isRule)) return vote;
  const fillsLeft = computeMinimum(vote.members, (member) => member.at);
  const fillsRight = computeMaximum(vote.members, (member) => member.at);
  // Each round removes the group it tried: the rounds are fewer than the rules.
  let rules = voters.filter(isRule);
  for (;;) {
    const group = findLargestAgreeingExtent(rules);
    if (group === undefined || group.members.length < MIN_BOUNDARIES) return vote;
    const grown = growToNestedBorders(group, voters, horizontals)!;
    const isAround =
      computeMinimum(grown.members, (member) => member.at) <= fillsLeft + CLUSTER_TOLERANCE &&
      computeMaximum(grown.members, (member) => member.at) >= fillsRight - CLUSTER_TOLERANCE;
    if (isAround && spansExtent(grown.extent, vote.extent)) return grown;
    const tried = new Set(group.members);
    rules = rules.filter((rule) => !tried.has(rule));
  }
}

/**
 * A PILE OF SHADED LINE BANDS, no table: ONE column, no rule votes nor bounds a row, at least two rows, and every row is no taller
 * than the bands that vote (each row IS one band), but for a lone gap between two paragraphs of bands. Word shades a framed paragraph line by line; the bands touch, their
 * sides chain into two borders and their edges give one row boundary per line, so the paragraph came out one line per
 * paragraph (10-pco p5, 06 p15 and p77, 08-ontario p13 once a dropped underline's ends no longer stopped the search).
 * Limit 2 of `buildOneRegion` said a « fills only » veto is not safe; this one is narrower: a fill-only box whose rows
 * are taller than its bands, a single band (a banner, a title box), and a table of fills with two columns or more
 * (10-lpc p28-p33: rows of shaded cells with gaps between them) keep their grid. No new threshold.
 */
function isPileOfBands(
  voters: readonly MergedLine[],
  horizontals: readonly MergedLine[],
  rowBoundaries: readonly number[],
): boolean {
  if (rowBoundaries.length < MIN_BOUNDARIES + 1 || voters.some(isRule) || horizontals.some(isRule)) return false;
  const bandHeight = computeMaximum(voters, (voter) => voter.thickness);
  const isBandRow = rowBoundaries
    .slice(1)
    .map((boundary, i) => rowBoundaries[i]! - boundary <= bandHeight + CLUSTER_TOLERANCE);
  // A taller row is the gap between two paragraphs of bands; it never opens or closes the pile, nor follows another.
  return (
    isBandRow[0] === true &&
    isBandRow[isBandRow.length - 1] === true &&
    isBandRow.every((isBand, i) => isBand || isBandRow[i - 1] === true)
  );
}

/**
 * NESTED BORDERS ARE ONE TABLE. A two-level header nests its borders: on doc 18 p16 three sub-column separators run
 * from the bottom rule to 529.1, the header's group borders to 552.4, the outer borders to 575.5. Three outvote two, so
 * the grid lost its title and header rows. When rules won the vote, a group of at least `MIN_BOUNDARIES` rules that
 * SHARES an end with the winning extent, contains it, and stands left and right of its members is the same table: the extent grows to theirs, as often as such
 * a group exists, from a winning group that holds a row (`holdsARow`). Sharing an end is what a page frame does not do (it encloses the table with room on both sides), so a
 * frame still stretches nothing. No new threshold.
 */
function growToNestedBorders(
  vote: { extent: MergedLine; members: MergedLine[] } | undefined,
  voters: readonly MergedLine[],
  horizontals: readonly MergedLine[],
): { extent: MergedLine; members: MergedLine[] } | undefined {
  if (vote === undefined || !vote.members.every(isRule) || !holdsARow(vote, horizontals)) return vote;
  let grown = vote;
  const taken = new Set(vote.members);
  // Each round the extent grows longer by more than `CLUSTER_TOLERANCE` and takes `MIN_BOUNDARIES` lines more: the
  // rounds are fewer than the voters.
  for (;;) {
    const { extent, members } = grown;
    const enclosing = voters.filter(
      (line) =>
        isRule(line) &&
        !taken.has(line) &&
        (Math.abs(line.low - extent.low) <= CLUSTER_TOLERANCE ||
          Math.abs(line.high - extent.high) <= CLUSTER_TOLERANCE) &&
        line.low <= extent.low + CLUSTER_TOLERANCE &&
        line.high >= extent.high - CLUSTER_TOLERANCE &&
        line.high - line.low > extent.high - extent.low + CLUSTER_TOLERANCE,
    );
    // Enclosing in x as well: a member left of every current one and a member right of every current one. Bars of a
    // chart share the axis and the tall contain the short in y, but stand beside them (06 p89, p90, p100, p101).
    const left = computeMinimum(members, (member) => member.at);
    const right = computeMaximum(members, (member) => member.at);
    const group = findLargestAgreeingExtent(enclosing);
    const isAround = (lines: readonly MergedLine[]): boolean =>
      lines.some((line) => line.at < left - CLUSTER_TOLERANCE) &&
      lines.some((line) => line.at > right + CLUSTER_TOLERANCE);
    const next =
      group !== undefined && group.members.length >= MIN_BOUNDARIES && isAround(group.members)
        ? group
        : outerBorders(enclosing, extent, left, right);
    if (next === undefined) return grown;
    for (const member of next.members) taken.add(member);
    grown = { extent: next.extent, members: [...members, ...next.members] };
  }
}

/**
 * THE OUTER BORDERS, when no agreeing group stands around the winners: the outermost rule left of them and the outermost
 * right of them, both sharing the SAME end of the extent. Their other ends need not agree: the extent grows to the
 * shorter. Two Word layouts need it (18, 16/12/2026): a group of header borders standing INSIDE the sub-columns (p13:
 * the title row and the group row came out as a table of their own, the title as a paragraph), and a left border running
 * on into a narrower banner above while the right one stops at the table's title (p14: three rules, no two agreeing,
 * the title and the two header rows came out as bold paragraphs). The shorter end keeps the narrower banner out. A page
 * frame shares no end; chart bars stand beside the winners, not around; axis ticks hold no row (`holdsARow`). No new
 * threshold.
 */
function outerBorders(
  enclosing: readonly MergedLine[],
  extent: MergedLine,
  left: number,
  right: number,
): { extent: MergedLine; members: MergedLine[] } | undefined {
  const sharesLow = (line: MergedLine): boolean => Math.abs(line.low - extent.low) <= CLUSTER_TOLERANCE;
  const sharesHigh = (line: MergedLine): boolean => Math.abs(line.high - extent.high) <= CLUSTER_TOLERANCE;
  for (const shares of [sharesLow, sharesHigh]) {
    const sharing = enclosing.filter(shares);
    const outerLeft = sharing.filter((line) => line.at < left - CLUSTER_TOLERANCE);
    const outerRight = sharing.filter((line) => line.at > right + CLUSTER_TOLERANCE);
    if (outerLeft.length === 0 || outerRight.length === 0) continue;
    const pair = [
      outerLeft.reduce((a, b) => (b.at < a.at ? b : a)),
      outerRight.reduce((a, b) => (b.at > a.at ? b : a)),
    ];
    const low = computeMaximum(pair, (line) => line.low);
    const high = computeMinimum(pair, (line) => line.high);
    return { extent: { ...pair[0]!, low, high }, members: pair };
  }
  return undefined;
}

/**
 * Does the winning group hold at least one row: `MIN_BOUNDARIES` horizontals at distinct heights within its extent, each
 * running from its leftmost member to its rightmost? The sub-columns of a nested header do (18 p16: three rules
 * across them); the ticks under a chart's axis, 3.2 pt long, do not, and grew into the chart's frame (06 p79, p90).
 */
function holdsARow(vote: { extent: MergedLine; members: MergedLine[] }, horizontals: readonly MergedLine[]): boolean {
  const left = computeMinimum(vote.members, (member) => member.at);
  const right = computeMaximum(vote.members, (member) => member.at);
  const across = horizontals.filter(
    (horizontal) =>
      horizontal.at >= vote.extent.low - CLUSTER_TOLERANCE &&
      horizontal.at <= vote.extent.high + CLUSTER_TOLERANCE &&
      horizontal.low <= left + CLUSTER_TOLERANCE &&
      horizontal.high >= right - CLUSTER_TOLERANCE,
  );
  return clusterPositions(across.map((horizontal) => horizontal.at)).length >= MIN_BOUNDARIES;
}

/** The short side of a lying fill: thicker than a rule, and no longer than its own thickness (see step 2 of
 *  `buildOneRegion`). */
const isLyingFillEnd = (line: MergedLine): boolean =>
  line.thickness > MAX_SEPARATOR_THICKNESS && line.high - line.low <= line.thickness + CLUSTER_TOLERANCE;

/**
 * The extent on which the GREATEST NUMBER of lines agree, both ends within `CLUSTER_TOLERANCE`.
 *
 * The grouping is deliberately TIGHT here and the admission generous above: that combination is what holds. Tight to
 * find the extent, because a page frame agrees with no one; generous to admit boundaries, because a separator may stop
 * one row early.
 *
 * On a tie, the HIGHEST group wins (`hi` descending, then `lo` ascending): an arbitrary but deterministic choice. Two
 * lines that agree only because they are the two ends of ONE mark tie with a real two-border table and win when they
 * sit higher: the lying fills are therefore filtered out before this call, the thin underlines are not (step 2 says
 * why).
 */
export function findLargestAgreeingExtent(
  lines: readonly MergedLine[],
): { extent: MergedLine; members: MergedLine[] } | undefined {
  // Indexed by `lo`: the lines agreeing with a seed all lie in its `lo` window, found by binary search, instead of a
  // scan of every line per seed. The members come back in the input order.
  const indicesByLo = lines.map((_, i) => i).sort((a, b) => lines[a]!.low - lines[b]!.low || a - b);
  let best: { extent: MergedLine; members: MergedLine[] } | undefined;
  let bestCount = 0;
  for (const seed of lines) {
    const windowStart = lowerBound(
      indicesByLo.length,
      (i) => lines[indicesByLo[i]!]!.low >= seed.low - CLUSTER_TOLERANCE,
    );
    const agreeing: number[] = [];
    for (
      let k = windowStart;
      k < indicesByLo.length && lines[indicesByLo[k]!]!.low <= seed.low + CLUSTER_TOLERANCE;
      k++
    ) {
      if (Math.abs(lines[indicesByLo[k]!]!.high - seed.high) <= CLUSTER_TOLERANCE) agreeing.push(indicesByLo[k]!);
    }
    const isBetter =
      best === undefined ||
      agreeing.length > bestCount ||
      (agreeing.length === bestCount &&
        (seed.high > best.extent.high || (seed.high === best.extent.high && seed.low < best.extent.low)));
    if (isBetter) {
      best = { extent: seed, members: [...agreeing].sort((a, b) => a - b).map((i) => lines[i]!) };
      bestCount = agreeing.length;
    }
  }
  return best;
}
