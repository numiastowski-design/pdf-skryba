/** Doubled grid boundaries: ONE thick rule drawn as two close edges is ONE boundary, not two. Two consecutive boundaries at
 *  most `delta` apart (inclusive) with no fragment centre in the CLOSED interval [b1, b2] are replaced by their midpoint.
 *  A second gate: a pair the text crosses (a fragment starts before its low boundary and ends after the high one) merges
 *  beyond `delta`, and on its edge rather than its midpoint: the midpoint of a wide pair belongs to no painted rule, and
 *  `tables/detect/merged-cells.ts` only recognises a boundary close to one. The fragment-centre guard goes first: a column that holds
 *  text never merges.
 *  Qualifying gaps that follow one another form a maximal segment: two gaps (three boundaries) merge at the midpoint of the
 *  EXTREMES; a gap holding a fragment centre cuts the chain (each remaining segment merges on its own); three gaps or more
 *  (four boundaries or more) abstain as a whole. Pure: numbers in, numbers out, inputs never mutated.
 *  Not here: the value of `delta` (declared beside its caller, `DOUBLED_RAIL_MAX_GAP_PT` in `./grid-refinements.ts`,
 *  with its populations), the choice of which boundaries to hand in, and any rewrite of cells after the merge.
 *  Called by: `./grid-refinements.ts`. */

/** The boundaries that replace the segment `first..last` (indices of boundaries, at least one qualifying gap): the segment itself when
 *  it abstains, else ONE boundary. A doubled rail on the hull is one thick rule whose ENVELOPE bounds the table: merging it to the
 *  midpoint would shrink the hull and eject glyphs the rule enclosed (a "(" centred at x = 55.39 inside the rail [54.2, 58.0]).
 *  So a segment touching the first boundary keeps its outer left edge, one touching the last keeps its outer right edge, an inner one
 *  takes the midpoint of its extremes. A segment spanning the whole list (two boundaries, or a chain of three) abstains, and so
 *  does one of three gaps or more. */
function replacementOf(boundaries: readonly number[], first: number, last: number): number[] {
  const touchesFirst = first === 0;
  const touchesLast = last === boundaries.length - 1;
  if (last - first > 2 || (touchesFirst && touchesLast)) return boundaries.slice(first, last + 1);
  if (touchesFirst) return [boundaries[first]!];
  if (touchesLast) return [boundaries[last]!];
  return [(boundaries[first]! + boundaries[last]!) / 2];
}

/** The edge a crossed pair folds onto: the high one when it alone is a painted rule and the column beyond it holds text
 *  (a fragment centre before `next`), else the low one. An empty column beyond keeps the low edge: read on the rule, it
 *  stood as an empty column the height of the table (06-homes p8, the margin right of a form's answer boxes). */
const crossedEdge = (
  pair: { low: number; high: number; next: number | undefined },
  fragmentCenters: readonly number[],
  onRule: ((x: number) => boolean) | undefined,
): number =>
  onRule !== undefined &&
  onRule(pair.high) &&
  !onRule(pair.low) &&
  fragmentCenters.some((center) => center > pair.high && center < (pair.next ?? Number.POSITIVE_INFINITY))
    ? pair.high
    : pair.low;

/**
 * Measured on 63 PDFs (3 124 boundaries):
 * - A rule « a rail straddled by k lines is no boundary » was rejected by measure: the boundary it targeted is straddled
 *   on 59 % of its lines, while boundaries of found tables are straddled on 78 to 100 % of theirs (their merged cells
 *   explain the straddling). No (k, s) separates the populations, so no rule.
 * - Row boundaries are NOT merged: 643 row gaps of 5 pt or less with no text cannot be told apart from real thin rows
 *   (the thinnest row with text measures 2.39 pt). Columns only.
 */
export function mergeDoubledBoundaries(
  boundaries: readonly number[],
  fragmentCenters: readonly number[],
  delta: number,
  /** Whether text runs over this pair of boundaries. A crossed pair merges whatever its gap: width does not separate
   *  the splinters of a doubled rule from a narrow column that holds its own text, text running over the pair does.
   *  Absent: nothing is crossed and `delta` decides alone. */
  crosses?: (low: number, high: number) => boolean,
  /** Whether a painted RULE runs at this abscissa. A crossed pair folds onto its edge that is one: Word's shading strip
   *  ends before the rule, so the low edge may be the strip's (282-dsfa p10, 17/12/2026). Absent: the low edge. */
  onRule?: (x: number) => boolean,
): number[] {
  // A DESCENDING list (TableGrid.rowBoundaries runs top-down) would make every negative gap "qualify" and the centre guard
  // unsatisfiable, merging the whole list in silence. Mirror it instead, so either order is read for what it is, and the
  // caller's order is given back.
  if (boundaries.length > 1 && boundaries[0]! > boundaries[boundaries.length - 1]!) {
    return mergeDoubledBoundaries([...boundaries].reverse(), fragmentCenters, delta, crosses, onRule).reverse();
  }
  const merged: number[] = [];
  const count = boundaries.length;
  /** Why the pair starting at boundary `i` merges, or nothing: `"gap"` when its gap fits in `delta`, `"crossed"` when
   *  text crosses it. */
  const findMergeReason = (i: number): "gap" | "crossed" | undefined => {
    const low = boundaries[i]!;
    const high = boundaries[i + 1]!;
    // The centre guard goes first and yields to nothing: a column that holds text is a column.
    if (fragmentCenters.some((center) => center >= low && center <= high)) return undefined;
    if (high - low <= delta) return "gap";
    return crosses?.(low, high) === true ? "crossed" : undefined;
  };
  let i = 0;
  while (i < count) {
    const reason = i + 1 < count ? findMergeReason(i) : undefined;
    if (reason === undefined) {
      merged.push(boundaries[i]!);
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end + 1 < count && findMergeReason(end) !== undefined) end += 1;
    // A crossed pair merges on its edge, never on its midpoint: the midpoint of a wide pair is no painted rule, so
    // every row would read a colspan over it and the table would collapse. The edge is the rule.
    merged.push(
      ...(reason === "crossed"
        ? [
            crossedEdge(
              { low: boundaries[i]!, high: boundaries[i + 1]!, next: boundaries[i + 2] },
              fragmentCenters,
              onRule,
            ),
          ]
        : replacementOf(boundaries, i, end)),
    );
    i = end + 1;
  }
  return merged;
}
