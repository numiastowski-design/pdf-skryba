/** FAMILY « FRAMED BLOCK »: a box DRAWN around a block of text in the flow of a page — a shaded frame (« À retenir »
 *  and its two lines) or a bordered one (a Word paragraph border around a note and its bullets). The owner, 17/12/2026:
 *  such a box is published as a ONE-CELL TABLE holding the block (`framed: true`, doc-ir), at its place in the flow.
 *  Before, only the boxes inside a column of two or more were read (`../pdf-framed-blocks.ts#renderFramedCell`); a box
 *  across a one-column page came out as ordinary paragraphs.
 *  Decides: the condition of this family, in measured facts. NOT here: measuring them (`../pdf-drawn-frames.ts`), the
 *  table the block becomes (`../pdf-framed-blocks.ts#renderFramedCell`).
 *  Called by: `../pdf-drawn-frames.ts`.
 *  A box the table detector reads as a one-column grid (a Word paragraph border, 38-SOP p3) is its family
 *  « outlined block » (`tables/families/outlined-block.ts`), decided the same way.
 *  Tried and set aside (17/12/2026): a single coloured rule at the left of a paragraph (a « callout », dgf-587c284cc386
 *  p2 and p3). It closes nothing: see `../pdf-drawn-frames.ts`, written limit. */

/** What is measured on one drawn box and the lines of a reading segment it holds. */
export interface FramedBlockFacts {
  /** A visible fill covers the box, edge to edge. */
  readonly shaded: boolean;
  /** How many of the box's four edges are inked by a visible line or a thin fill along them. */
  readonly inkedEdges: number;
  /** Inked lines of the segment the box holds, every fragment's baseline inside it. */
  readonly linesHeld: number;
  /** Another closed box stands against one of its sides, at its height: a cell of a grid, not a frame. */
  readonly besideAnotherBox: boolean;
  /** A picture's centre stands inside the box: a figure in its frame, its labels around it (55-PA p15, a pie chart). */
  readonly holdsPicture: boolean;
}

/** Starting value to calibrate (17/12/2026). One line in a shaded or bordered box is a heading bar or a label, not a block:
 *  the specimen holds 3 lines (38-SOP's border, read as a grid, 6); the bordered heading bars of the corpus hold 1
 *  (18-vie-privee, ten « Section … » bars). */
const MIN_LINES_HELD = 2;

export interface FramedBlockSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The start of each block the frame holds, in order: all of them in ONE framed table, none outside it. */
  readonly held: readonly string[];
  readonly date: string;
  readonly why: string;
}

export const FRAMED_BLOCK = {
  name: "framed block",
  applies: (facts: FramedBlockFacts): boolean =>
    (facts.shaded || facts.inkedEdges === 4) &&
    facts.linesHeld >= MIN_LINES_HELD &&
    !facts.besideAnotherBox &&
    !facts.holdsPicture,
  specimens: [
    {
      file: "pdf/21-Encadre-Avec-Intitule.pdf",
      page: 1,
      held: ["A retenir", "Le comite valide la poursuite"],
      date: "2026-12-17",
      why: "a shaded frame around a title and two lines, published as a heading and a paragraph (owner's review)",
    },
  ] satisfies readonly FramedBlockSpecimen[],
};
