/** The MECHANISM of « same visual line »: items whose baselines are strictly under `tolerance` points of the line's FIRST
 *  item (anchored, so a chain of near-equal baselines cannot drift into one line). It decides nothing: each family passes
 *  its own tolerance (11/12/2026, the seal audit: a default here moved every family at once), and the reseating of
 *  superscripts and list markers is composed by the caller with its own rules.
 *  Not here: what a line means (`extractor/pdf-lines.ts`), any threshold. Imports nothing. */

/** Groups items into visual lines: sorted by y descending then x, each group anchored on its first item. The groups come
 *  top to bottom, each sorted by x. A single strict sort then a pass, never a tolerant comparator (not transitive). */
export const groupByBaseline = <T extends { x: number; y: number }>(items: readonly T[], tolerance: number): T[][] => {
  const sorted = [...items].sort((a, b) => (a.y === b.y ? a.x - b.x : b.y - a.y));
  const groups: T[][] = [];
  for (const item of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && Math.abs(lastGroup[0]!.y - item.y) < tolerance) lastGroup.push(item);
    else groups.push([item]);
  }
  return groups.map((group) => [...group].sort((a, b) => a.x - b.x));
};
