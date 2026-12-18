/** Every case family of the reader, by kind of decision, as the specimen store reads them: its name, its specimens (the
 *  positive cases), its near misses when it lists some (negative cases), and the object holding its condition, whose
 *  functions `./measure.ts` listens to while the reader runs.
 *  A new family enters here, in the list of its decision; `./specimens.fixtures.test.ts` then asks for its lines.
 *  Decides: which families the store holds and under which decision. NOT here: the families themselves (`src/**`). */
import { ALIGNED_GRID_FAMILIES, CASE_FAMILIES } from "../../src/tables/families/index";
import { CELL_SHADING_STROKE } from "../../src/tables/families/cell-shading-stroke";
import { FLUSH_CELL_BULLETS } from "../../src/tables/families/flush-cell-bullets";
import { FOOT_ROW_PAST_FRAME } from "../../src/tables/families/foot-row-past-frame";
import { ROWS_LOWER_THAN_TEXT } from "../../src/tables/families/rows-lower-than-text";
import { RULES_CUT_AT_CELLS } from "../../src/tables/families/rules-cut-at-cells";
import { STAT_CARDS } from "../../src/tables/families/stat-cards";
import { THIN_EMPTY_ROWS } from "../../src/tables/families/thin-empty-rows";
import {
  BAR_FAMILIES,
  CELL_BAR_FAMILIES,
  CURVE_FAMILIES,
  FRAMED_PICTURE_FAMILIES,
  INK_FAMILIES,
  KEY_FIGURE_FAMILIES,
  LEGEND_FAMILIES,
  PICTURE_FAMILIES,
} from "../../src/figures/families/index";
import { COLUMN_FAMILIES } from "../../src/columns/families/index";
import { GRID_FAMILIES, GRID_TABLE_FAMILIES } from "../../src/grid-page/families/index";
import { HEADING_FAMILIES } from "../../src/headings/families/index";
import { COVER_FAMILIES } from "../../src/images/families/index";
import { CAPTION_FAMILIES } from "../../src/page-plan/families/index";
import { FRAMED_BLOCK } from "../../src/page-plan/families/framed-block";
import { PICTOGRAM_NOTE } from "../../src/page-plan/families/pictogram-note";
import { SHORT_LINE_CELL_SPECIMENS } from "../../src/page-plan/families/short-line-cell";
import {
  ALIGNMENT_FAMILIES,
  type AlignmentFamily,
  type AlignmentFamilySpecimen,
} from "../../src/paragraphs/alignment-families/index";
import { BREAK_FAMILIES } from "../../src/paragraphs/break-families/index";
import { SIDE_BY_SIDE_BLOCKS_SPECIMENS } from "../../src/rows/families/side-by-side-blocks";
import { NOTE_NUMBER_FAMILIES, TRAILING_CALL_FAMILIES } from "../../src/superscript/families/index";
import { DOUBLE_STRUCK_LETTER } from "../../src/extractor/pdf-fonts/families/double-struck-letter";

/** What every specimen of every family carries. The rest of it (a table's first column, a chart's alt text, a block's
 *  text) is what its own fixture test checks on the published page. */
export interface CaseIdentity {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  readonly date: string;
  readonly why: string;
}

/** A family as the store reads it. */
export interface StoredFamily {
  readonly decision: string;
  readonly name: string;
  readonly specimens: readonly CaseIdentity[];
  readonly nearMisses: readonly CaseIdentity[];
  /** Whether the family must apply to this specimen of its own. Nearly always: a specimen is where the family was seen.
   *  An alignment family also keeps the blocks it must leave alone (« a genuine right-set block: it stays right »): a
   *  specimen whose alignment is one the family refuses. */
  readonly appliesTo: (specimen: CaseIdentity) => boolean;
  /** The object whose functions are the family's condition; `undefined`: the condition is a plain function of its
   *  module, which no listener can reach, and the family's lines carry no measure. */
  readonly holder: object | undefined;
}

interface FamilyObject {
  readonly name: string;
  readonly specimens: readonly CaseIdentity[];
  readonly nearMisses?: readonly CaseIdentity[];
}

const always = (): boolean => true;

const stored = (
  decision: string,
  families: readonly FamilyObject[],
  appliesTo: (family: FamilyObject, specimen: CaseIdentity) => boolean = always,
): StoredFamily[] =>
  families.map((family) => ({
    decision,
    name: family.name,
    specimens: family.specimens,
    nearMisses: family.nearMisses ?? [],
    appliesTo: (specimen) => appliesTo(family, specimen),
    holder: family,
  }));

/** An alignment family applies where the alignment its specimen keeps is not one it refuses. */
const keepsNoRefusedAlignment = (family: FamilyObject, specimen: CaseIdentity): boolean =>
  !(family as AlignmentFamily).refuses.some((refused) => refused === (specimen as AlignmentFamilySpecimen).align);

/** Every family, by kind of decision. The decisions are the reader's own modules, alignment and breaks of paragraphs
 *  apart (two decisions of one module). */
export const STORED_FAMILIES: readonly StoredFamily[] = [
  ...stored("tables", [
    ...CASE_FAMILIES,
    ...ALIGNED_GRID_FAMILIES,
    RULES_CUT_AT_CELLS,
    CELL_SHADING_STROKE,
    THIN_EMPTY_ROWS,
    FOOT_ROW_PAST_FRAME,
    ROWS_LOWER_THAN_TEXT,
    FLUSH_CELL_BULLETS,
    STAT_CARDS,
  ]),
  ...stored("figures", [
    ...CURVE_FAMILIES,
    ...INK_FAMILIES,
    ...PICTURE_FAMILIES,
    ...KEY_FIGURE_FAMILIES,
    ...BAR_FAMILIES,
    ...LEGEND_FAMILIES,
    ...FRAMED_PICTURE_FAMILIES,
    ...CELL_BAR_FAMILIES,
  ]),
  ...stored("columns", COLUMN_FAMILIES),
  ...stored("grid-page", [...GRID_FAMILIES, ...GRID_TABLE_FAMILIES]),
  ...stored("headings", HEADING_FAMILIES),
  ...stored("images", COVER_FAMILIES),
  ...stored("page-plan", [...CAPTION_FAMILIES, FRAMED_BLOCK, PICTOGRAM_NOTE]),
  {
    decision: "page-plan",
    name: "block of short lines beside another",
    specimens: SHORT_LINE_CELL_SPECIMENS,
    nearMisses: [],
    appliesTo: always,
    holder: undefined,
  },
  ...stored("alignment", ALIGNMENT_FAMILIES, keepsNoRefusedAlignment),
  ...stored("paragraph-breaks", BREAK_FAMILIES),
  {
    decision: "rows",
    name: "blocks side by side",
    specimens: SIDE_BY_SIDE_BLOCKS_SPECIMENS,
    nearMisses: [],
    appliesTo: always,
    holder: undefined,
  },
  ...stored("superscript", [...NOTE_NUMBER_FAMILIES, ...TRAILING_CALL_FAMILIES]),
  ...stored("fonts", [DOUBLE_STRUCK_LETTER]),
];
