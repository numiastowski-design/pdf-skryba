/** The rules of the table reading: every named threshold the table code decides with and that it once shared with the
 *  prose or columns code. Each is now the tables' own: its value was copied, unchanged, on 10/12/2026 from the file named
 *  beside it, and the two may drift apart from now on, on a measurement of tables alone.
 *  Not here: a rule only one table file uses and that was born in it (it stays beside its code), the coordinate table's
 *  own line tolerance (`./coordinates/coordinate-table.ts#COORDINATE_SAME_LINE_PT`), and the rectangle rules of the
 *  base (`doc-ir/internal#RECT_RULES`).
 *  Imports nothing, so any table file may read it during module initialisation. */

/** Two positions within this many PDF points are the same grid line / tab stop / frame edge. Taken from
 *  `layout/tolerances.ts#SAME_POSITION_PT`; now the tables' own. */
export const SAME_POSITION_PT = 2;

/** Two baselines (or edges) within this many PDF points are the same line / alignment. Taken from
 *  `layout/tolerances.ts#SAME_LINE_PT`; now the tables' own. */
export const SAME_LINE_PT = 1;

/** A stroke must span at least this fraction of a grid band or extent to count as part of it. Taken from
 *  `layout/tolerances.ts#MIN_COVERAGE`; now the tables' own. */
export const MIN_COVERAGE = 0.6;

/** A white this many em wide, at least, separates two columns of a coordinate table. Taken from
 *  `layout/column-whites.ts#MIN_WIDTH_EM`; now the tables' own. */
export const MIN_WIDTH_EM = 0.5;

/** The gap, in em of the font size, between two glyphs of a cell that is a word break. Taken from
 *  `layout/word-gap.ts#WORD_GAP_EM`; now the tables' own. */
export const WORD_GAP_EM = 0.1;

/** The bullet characters a cell line may open on. Taken from `layout/list.ts#BULLET_CHARS`; now the tables' own. */
const BULLET_CHARS = "•▪◦‣·●⁃→";

/** A cell line opening on a bullet. Taken from `layout/list.ts#BULLET`; now the tables' own. */
export const BULLET = new RegExp(`^\\s*[${BULLET_CHARS}]\\s*`, "u");

/** The bullets that open a list item inside a cell. Taken from `layout/list.ts#BULLET_LEAD_CHARS`; now the tables'
 *  own. */
export const BULLET_LEAD_CHARS: ReadonlySet<string> = new Set(["•", "▪", "◦", "‣", "●"]);

/** A lone item is not a list: a cell list needs at least this many. Taken from `layout/list.ts#MIN_ITEMS`; now the
 *  tables' own. */
export const MIN_ITEMS = 2;

/** A same-size gap between two cell lines wider than this many font sizes opens a paragraph. Taken from
 *  `extractor/pdf-paragraphs.ts#PARAGRAPH_BREAK_GAP_RATIO`; now the tables' own. */
export const PARAGRAPH_BREAK_GAP_RATIO = 2.2;

/** A raised call is at most this share of its host's size. Taken from
 *  `layout/superscript.ts#SUPERSCRIPT_MAX_SIZE_RATIO`; now the tables' own. */
export const SUPERSCRIPT_MAX_SIZE_RATIO = 0.8;

/** A raised call rises at most this many em of its host. Taken from `layout/superscript.ts#SUPERSCRIPT_MAX_RISE_EM`;
 *  now the tables' own. */
export const SUPERSCRIPT_MAX_RISE_EM = 0.6;

/** A raised call rises more than this many em of its host. Taken from `layout/superscript.ts#SUPERSCRIPT_MIN_RISE_EM`;
 *  now the tables' own. */
export const SUPERSCRIPT_MIN_RISE_EM = 0.2;

/** A call that ENDS its host line in a cell (« m² », « 4² » alone in a cell) starts at or just after the host's right
 *  edge, not inside it, so it is reseated when it starts within this many em (x the host's size) past that edge
 *  (`./render/cell-text.ts` passes it to `layout/superscript.ts#reseatSuperscripts`). The page flow keeps 0: there, a
 *  small raised value of the next column of a tight grid not rebuilt would join the line. Starting value to calibrate:
 *  the population of calls ending their line and that of unrelated raised small items just past a line's end are not
 *  measured yet. Was `layout/superscript.ts#TRAILING_CALL_GAP_EM`, used by the cells only; now the tables' own. */
export const TRAILING_CALL_GAP_EM = 0.3;
