/** CASE FAMILIES OF A LINE BREAK (the trajectory decided on 13/12/2026: every new case becomes a family; later, their
 *  specimens train a small embedded model). The geometric half of the paragraph decision (`../geometric-break.ts`) asks
 *  whether a line stops short because the author ended there; a review of the bench pages (15/12/2026) found pairs it
 *  misreads, each a family here. A family DECIDES the pair when its measured condition holds: the lines go on, or a new
 *  paragraph opens; when none holds, the general rule answers.
 *  Decides: which family, if any, decides one pair of lines (`familyDecidingBreak`).
 *  NOT here: the general rule (`../geometric-break.ts`, `../pdf-line-breaks.ts`), the breaks no geometry is asked for
 *  (a size change, a wide gap, a marker: `../pdf-paragraphs.ts#junctionOf`).
 *  Called by: `../geometric-break.ts#breaksOnGeometry`, before the general rule. */
import type { Line } from "../../model";
import { CAPITAL_LINES } from "./capital-lines";
import { CENTRED_WRAP_IN_ITS_CONTAINER } from "./centred-wrap-in-its-container";
import { CODE_LINE } from "./code-line";
import { LABEL_VALUE_LINES } from "./label-value-lines";
import { LABELLED_FIGURES } from "./labelled-figures";
import { MARGIN_PAST_THE_TEXT_AREA } from "./margin-past-the-text-area";
import { NUMBERED_CLAUSES } from "./numbered-clauses";
import { ONE_SENTENCE_PER_LINE } from "./one-sentence-per-line";
import { OPEN_BRACKET } from "./open-bracket";
import { PARAGRAPH_NARROWER_THAN_ITS_SEGMENT } from "./paragraph-narrower-than-its-segment";
import { STACKED_FACTS } from "./stacked-facts";

/** What a family measures: the pair, the segment's right margin, the width of the container the pair shares
 *  (`../pdf-line-breaks.ts#createCentredContainerReader`, read on demand: a search among the page's boxes) and the right edge of the document's body text area
 *  (`../body-text-area.ts`), each `undefined` when unknown; and the segment's lines around the pair. */
export interface BreakFacts {
  readonly previous: Line;
  readonly line: Line;
  readonly marginRight: number;
  readonly containerWidth: () => number | undefined;
  readonly bodyTextRight: number | undefined;
  /** The segment's lines and the place of `line` among them, for a family that reads the lines around the pair; absent,
   *  such a family abstains. */
  readonly segment?: readonly Line[];
  readonly index?: number;
}

/** A page where the family was seen: each pattern must match the whole text of one paragraph or heading of the page
 *  (spaces folded). */
export interface BreakSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  readonly blocks: readonly RegExp[];
  readonly date: string;
  readonly why: string;
}

export interface BreakFamily {
  readonly name: string;
  /** What the family decides when it applies: `true`, a new paragraph opens; `false`, the line goes on. */
  readonly breaks: boolean;
  readonly applies: (facts: BreakFacts) => boolean;
  readonly specimens: readonly BreakSpecimen[];
}

export const BREAK_FAMILIES: readonly BreakFamily[] = [
  STACKED_FACTS,
  LABEL_VALUE_LINES,
  LABELLED_FIGURES,
  OPEN_BRACKET,
  CENTRED_WRAP_IN_ITS_CONTAINER,
  MARGIN_PAST_THE_TEXT_AREA,
  NUMBERED_CLAUSES,
  // Before the family that joins: a segment drawn one sentence per line has no paragraph measure to read, and a short
  // line in capitals is a line of its own.
  ONE_SENTENCE_PER_LINE,
  CAPITAL_LINES,
  CODE_LINE,
  PARAGRAPH_NARROWER_THAN_ITS_SEGMENT,
];

/** The first family that decides this pair; `undefined` when none does, and the general rule answers. */
export const familyDecidingBreak = (facts: BreakFacts): BreakFamily | undefined =>
  BREAK_FAMILIES.find((family) => family.applies(facts));
