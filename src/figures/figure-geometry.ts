/** The geometry the figures' readings share: a run's box and centre, nearness, union, overlap, grouping by nearness.
 *  Decides: nothing (a run's box is 0.22 em under its baseline, 0.78 em over it, the shares of a Latin line). Pure. */
export interface Box {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** A run as its box needs it. */
interface GeometryRun {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly fontSize: number;
}

export const runBox = (run: GeometryRun): Box => ({
  xMin: run.x,
  xMax: run.x + run.width,
  yMin: run.y - 0.22 * run.fontSize,
  yMax: run.y + 0.78 * run.fontSize,
});
export const runCentre = (run: GeometryRun): { x: number; y: number } => {
  const box = runBox(run);
  return { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 };
};
export const near = (a: Box, b: Box, gap: number): boolean =>
  a.xMin - gap <= b.xMax && b.xMin - gap <= a.xMax && a.yMin - gap <= b.yMax && b.yMin - gap <= a.yMax;
export const union = (boxes: readonly Box[]): Box => {
  let box = { ...boxes[0]! };
  for (const other of boxes)
    box = {
      xMin: Math.min(box.xMin, other.xMin),
      xMax: Math.max(box.xMax, other.xMax),
      yMin: Math.min(box.yMin, other.yMin),
      yMax: Math.max(box.yMax, other.yMax),
    };
  return box;
};
export const area = (box: Box): number => Math.max(0, box.xMax - box.xMin) * Math.max(0, box.yMax - box.yMin);
export const overlap = (a: Box, b: Box): number =>
  area({
    xMin: Math.max(a.xMin, b.xMin),
    xMax: Math.min(a.xMax, b.xMax),
    yMin: Math.max(a.yMin, b.yMin),
    yMax: Math.min(a.yMax, b.yMax),
  });
export const centreIn = (box: Box, inside: Box): boolean => {
  const x = (box.xMin + box.xMax) / 2;
  const y = (box.yMin + box.yMax) / 2;
  return x >= inside.xMin && x <= inside.xMax && y >= inside.yMin && y <= inside.yMax;
};

/** Items grouped by nearness (union-find); the caller bounds their number. */
export function groupsOf<T>(items: readonly T[], boxOf: (item: T) => Box, gap: number): T[][] {
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root]!;
    parent[index] = root;
    return root;
  };
  for (let a = 0; a < items.length; a += 1)
    for (let b = a + 1; b < items.length; b += 1)
      if (near(boxOf(items[a]!), boxOf(items[b]!), gap)) parent[find(a)] = find(b);
  const groups = new Map<number, T[]>();
  items.forEach((item, index) => {
    const root = find(index);
    const group = groups.get(root);
    if (group === undefined) groups.set(root, [item]);
    else group.push(item);
  });
  return [...groups.values()];
}
