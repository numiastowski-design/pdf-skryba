/**
 * THE READING BY KEY FIGURES (16/12/2026): a row of pictograms with big numbers and their labels beside them, drawn as
 * ONE picture where it stands (06-sshrcs p10, owner's decision: the block's words are in the picture's alternative text,
 * no longer in the page's text). Neither other reading finds it: its pictograms touch no mark, and its words are no
 * chart's labels.
 *
 * A row is a figure when the family of key figures holds its facts (`./families/key-figures.ts`, its facts
 * `./families/key-figure-facts.ts`). The figure draws its pictograms with their own pixels and its columns' words
 * (`./figure-svg.ts`), and reads them pictogram by pictogram (its `frames`). It takes the blank runs inside its box too:
 * left in the page, each became an empty paragraph where the block stood (06 p10, 16/12/2026).
 *
 * Abstentions (today's output stays): a rotated run in a column; past `MAX_PICTOGRAMS` pictograms on the page, or
 * `MAX_REGION_MARKS` marks. Pure.
 */
import { centreIn, runBox } from "./figure-geometry";
import { isPictogram, keyFigureFamilyOf, keyFigureRowsOf } from "./families";
import type { FigureMark, FigureRun, VectorFigure } from "./vector-figures";

/** Bounds against a hostile page: the facts compare every pictogram with every line. */
const MAX_PICTOGRAMS = 32;
const MAX_REGION_MARKS = 2_000;

/** The key-figure blocks of one page, in no order. Every run of their columns is drawn by them. */
export function findKeyFigureBlocks<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  page: { width: number; height: number },
): VectorFigure<R>[] {
  if (marks.length > MAX_REGION_MARKS) return [];
  const images = marks.filter((mark) => mark.kind === "image");
  const pictograms = images.filter((mark) => isPictogram(mark, page));
  if (pictograms.length < 2 || pictograms.length > MAX_PICTOGRAMS) return [];
  const others = marks.filter((mark) => mark.kind !== "image");
  const figures: VectorFigure<R>[] = [];
  for (const row of keyFigureRowsOf(runs, images, others, page)) {
    if (keyFigureFamilyOf(row.facts) === undefined) continue;
    // The blank runs between a column's words go with them, or each is left as an empty paragraph where the block stood.
    const blanks = runs.filter((run) => run.text.trim() === "" && centreIn(runBox(run), row.box));
    const drawn = [...row.columns.flat(), ...blanks];
    if (drawn.some((run) => run.isRotated)) continue;
    const held = new Set<object>(row.pictograms);
    figures.push({ box: row.box, runs: drawn, marks: marks.filter((mark) => held.has(mark)), frames: row.frames });
  }
  return figures;
}
