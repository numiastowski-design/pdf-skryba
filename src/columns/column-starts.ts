/** WHERE A COLUMN LINE STARTS: under a lone line at its top (17/12/2026, 282-dsfa p1). A running title set right, alone
 *  at the top of one side, faced by nothing on the other side and set apart from everything under it by a white of more
 *  than a line, is no line of that side's column: it stands above the columns. The full-width search (`./page-columns.ts`)
 *  only starts a line at a corridor, and on a sparse page (a cover: few lines, far apart) the page's median line white
 *  is so wide that no white is a corridor: « DSFA [THEMA/SYSTEM] » (17.6 pt over 11 pt, 1.6 em) was read as the first
 *  line of the right column, glued over « [Abteilung] ».
 *  Decides: how far down a line's top goes, and drops a line whose sides no longer hold (rules 6 and 7, `./column-sides.ts`):
 *  a lone line at the top never makes a column on its own. Its bottom stays the search's (`./column-ends.ts`).
 *  NOT here: finding the lines, the corridors.
 *  PURE: no I/O, no clock, no randomness. */

import { SAME_BASELINE_PT, withSides, type Obstacle } from "./column-sides";
import type { Budget } from "./column-work";

/** Starting value to calibrate: the white under the lone top line, over the line's own font size, from which the line
 *  stands above the columns. Measured on the 193 fixture PDFs (17/12/2026), every column line whose topmost line on
 *  one side faces nothing on the other side and has nothing of its own side over it, the white to the next thing
 *  under it on either side: kept in their column at 0.89 em and less (a heading over its section, `06-sshrcs` p8 0.89,
 *  `18-composition` p1 0.63; an invoice's « Numero de facture » 0.78; a statement's column heads 0.28 to 0.52); set
 *  above at 1.35 em and more (the running title of `282-dsfa` p1 1.59; the running title « Guide d'intégration » of
 *  `02-jvmalin` p3-p4 3.05; the headings over a statement of `05`/`17-canada` p10, p14, p15 1.35 to 1.82; « 2.
 *  Approvals » over its table, `10-pco` p4 3.23 and `19-pmogo` p5 6.90; « 2. In these terms: » over the definitions
 *  of `06-homes` p9 1.63; a built page's « Pictures below » 11.6). */
export const LONE_TOP_WHITE_EM = 1.25;

interface ColumnLine {
  x: number;
  top: number;
  bottom: number;
}

/** The top a line takes under a lone line at the top of one of its sides; its own top when there is none. */
function startOf(line: ColumnLine, obstacles: readonly Obstacle[]): number {
  const inSpan = obstacles.filter((box) => box.yMax > line.bottom && box.yMin < line.top);
  const left = inSpan.filter((box) => box.xMax <= line.x);
  const right = inSpan.filter((box) => box.xMin >= line.x);
  for (const [mine, other] of [
    [left, right],
    [right, left],
  ] as const) {
    let top = -Infinity;
    for (const box of mine) if (box.kind === "text" && box.baseline !== undefined) top = Math.max(top, box.baseline);
    if (top === -Infinity) continue;
    const head = mine.filter(
      (box) => box.kind === "text" && box.baseline !== undefined && top - box.baseline <= SAME_BASELINE_PT,
    );
    let bottom = Infinity;
    let ceiling = -Infinity;
    let size = 0;
    for (const box of head) {
      bottom = Math.min(bottom, box.yMin);
      ceiling = Math.max(ceiling, box.yMax);
      size = Math.max(size, box.fontSize ?? 0);
    }
    // Faced: something on the other side stands as high as the line. Not at the top: something of its own side stands
    // over it (`47` p3: a logo over « CAISSE DES DÉPÔTS ET CONSIGNATIONS »).
    if (other.some((box) => box.yMax > bottom)) continue;
    if (mine.some((box) => !head.includes(box) && box.yMax > ceiling + SAME_BASELINE_PT)) continue;
    // The white under the line, to the next thing on either side (what sits on the line, a highlight, is the line's).
    let under = -Infinity;
    for (const box of inSpan) if (box.yMin < bottom) under = Math.max(under, box.yMax);
    if (under === -Infinity || bottom - under < LONE_TOP_WHITE_EM * size) continue;
    return bottom;
  }
  return line.top;
}

/** Each line started under the lone line at its top, if any; a line whose sides no longer hold is dropped. */
export function startUnderLoneTops<T extends ColumnLine>(
  lines: readonly T[],
  obstacles: readonly Obstacle[],
  budget: Budget,
): ColumnLine[] {
  const started = lines.map((line) => ({ x: line.x, top: startOf(line, obstacles), bottom: line.bottom }));
  if (started.every((line, index) => line.top === lines[index]!.top)) return started;
  // Rules 6 and 7 on the new heights; no white width to order the drops by, the lines go by increasing x.
  return withSides(
    started.map((line) => ({ ...line, width: 0 })),
    obstacles,
    budget,
  ).map(({ x, top, bottom }) => ({ x, top, bottom }));
}
