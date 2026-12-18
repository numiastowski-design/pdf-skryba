/** FAMILY « HIGHLIGHTED LINES »: a row boundary of a ruled table that only a text highlight draws. Word paints the
 *  highlight of a paragraph as one fill per line, each as wide as its line of text; the fills' edges became row
 *  boundaries and cut the cell mid-sentence. Seen (18/12/2026): `48-Programme` p6, white fills 12.72 pt high behind the
 *  six lines of one paragraph, its cell published as four rows; `10-lpc` p33, a cell followed by an empty row.
 *  The condition, two readings that agree (measured by `../refine/highlight-rows.ts`):
 *   - THE INK: no thin rule at the boundary, and the table's top and bottom are ruled: its rows are drawn by rules;
 *   - THE TEXT: every fill with an edge at the boundary hugs its text: it starts and ends where the words it covers do.
 *     A cell's shading, or Word's shading strip, ends at the cell's edge or its padding, whatever its text.
 *  Decision: the boundary goes, the two rows are one.
 *  Decides: the condition of this family. NOT here: the measuring and the merge (`../refine/highlight-rows.ts`).
 *  Called by: `../refine/highlight-rows.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../refine/highlight-rows.ts` measures at one inner row boundary of a grid. */
export interface BoundaryFacts {
  /** The grid's top and bottom are drawn by thin rules. */
  readonly isGridRuled: boolean;
  /** A thin rule lies at the boundary, over any part of the grid. */
  readonly isRuled: boolean;
  /** The fills with an edge at the boundary, inside the grid. */
  readonly fills: number;
  /** Those of them that start and end where the words they cover do. */
  readonly huggingFills: number;
}

export interface BoundaryFamily {
  readonly name: string;
  readonly applies: (facts: BoundaryFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const HIGHLIGHTED_LINES: BoundaryFamily = {
  name: "highlighted lines",
  applies: (facts) => facts.isGridRuled && !facts.isRuled && facts.fills > 0 && facts.huggingFills === facts.fills,
  specimens: [
    {
      file: "pdf/48-Programme-Terminale-Spe-Word2010.pdf",
      page: 6,
      // Their first columns are long prose: `../detect/ruled-grids.fixtures.test.ts` checks the rows.
      firstColumn: [],
      columns: 2,
      date: "2026-12-18",
      why: "« Un climat est défini… la direction des vents. », one cell, cut in four rows mid-sentence",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 33,
      firstColumn: [],
      columns: 2,
      date: "2026-12-18",
      why: "« Identity of Controller… », a highlighted cross-reference over two lines: an invented empty row under the cell",
    },
  ],
};
