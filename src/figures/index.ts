/** The vector-figures module, its ONE entry (11/12/2026): which runs of a page read as a figure's labels
 *  (`./figure-labels.ts`), the closed frames and the chart's ink (`./figure-frames.ts`), the figures found where the two
 *  readings agree (`./vector-figures.ts`), the shapes carrying pictures (`./shape-figures.ts`), the rows of pictograms
 *  with big numbers (`./key-figure-blocks.ts`), their picture (`./figure-svg.ts`), and the page's figures from its runs and
 *  marks (`./pdf-vector-figures.ts`). Each threshold stays beside its code, so there is no `rules.ts`. Held by
 *  `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`, `extractor/pdf-page-figures.ts`. */
export {
  pageVectorFigures,
  tableBoxesOf,
  withoutFigureGrids,
  withoutFigureRuns,
  type PageVectorFigure,
} from "./pdf-vector-figures";
export type { ImageHref } from "./figure-svg";
