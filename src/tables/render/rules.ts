/** The cell rendering's own rules (split from `../rules.ts` on 11/12/2026): word gap, bullets and lists, paragraph
 *  breaks, the reseating of calls and list markers inside a cell. Read by `./` alone (`../rules-stages.test.ts`), so
 *  tuning a cell never moves the grid detection. Imports nothing. */

/** The gap, in em of the font size, between two glyphs of a cell that is a word break. Taken from the page flow's
 *  word gap (now `lines/rules.ts#PAGE_RUN_RULES`); now the tables' own. */
export const WORD_GAP_EM = 0.1;

/** Where a run of the cells' turned glyphs closes and where it gets a space (`./pdf-rotated-words.ts`, handed to the
 *  decoder's run builder). Taken, values unchanged, from the page flow's run rules (`lines/rules.ts#PAGE_RUN_RULES`)
 *  on 11/12/2026, when the decoder stage stopped holding them; now the tables' own, each copy naming the other. */
export const TURNED_WORD_RUN_RULES = {
  baselineShiftEm: 0.25,
  stepBackEm: 0.2,
  runGapEm: 0.6,
  overlapEm: 0.05,
  wordGapEm: WORD_GAP_EM,
} as const;

/** The bullet characters a cell line may open on. Taken from `lists/list.ts#BULLET_CHARS`; now the tables' own. */
const BULLET_CHARS = "•▪◦‣·●⁃→";

/** A cell line opening on a bullet. Taken from `lists/list.ts#BULLET`; now the tables' own. */
export const BULLET = new RegExp(`^\\s*[${BULLET_CHARS}]\\s*`, "u");

/** The bullets that open a list item inside a cell. Taken from `lists/list.ts#BULLET_LEAD_CHARS`; now the tables'
 *  own. */
export const BULLET_LEAD_CHARS: ReadonlySet<string> = new Set(["•", "▪", "◦", "‣", "●"]);

/** A lone item is not a list: a cell list needs at least this many. Taken from `lists/list.ts#MIN_ITEMS`; now the
 *  tables' own. */
export const MIN_ITEMS = 2;

/** A same-size gap between two cell lines wider than this many font sizes opens a paragraph. Taken from
 *  `paragraphs/pdf-paragraphs.ts#PARAGRAPH_BREAK_GAP_RATIO`; now the tables' own. */
export const PARAGRAPH_BREAK_GAP_RATIO = 2.2;

/** A visual line of a cell continues the one above only if it sits at most this many em (of its size) further below
 *  than the cell's own line pitch (`./cell-text.ts#nextWordDidNotFit`). STARTING VALUE TO CALIBRATE, between two
 *  populations measured on 15/12/2026: the wraps of the specimen cells (03 p4, 10 p7, 02 p13-14) sit at the cell's
 *  pitch, within 0.1 em; two entries separated by Word's space after a paragraph sit 0.55 em (06-sshrcs p66) and
 *  0.82 em (10-lpc p22) further. */
export const WRAP_PITCH_SPREAD_EM = 0.3;

/** A visual line of a cell continues the one above only if their sizes are at most this many points apart
 *  (`./cell-text.ts#nextWordDidNotFit`). STARTING VALUE TO CALIBRATE, between two populations measured on 15/12/2026:
 *  one sentence whose link is set a point smaller, « copied to » 12 pt over « lpc@lowpay.gov.uk, as an attachment. »
 *  11 pt (10-lpc p24), 1 pt; a rate over the list under it, « 32 % acceptance rate » 13 pt over « SSHRC invited 50
 *  experts » 11 pt (06-sshrcs p45), 2 pt. */
export const WRAP_SIZE_SPREAD_PT = 1;

/** A cell line ends deliberately when the next line's first word would have fitted with this much spare room (em of
 *  the line's size). Taken from `paragraphs/pdf-line-breaks.ts#DELIBERATE_BREAK_SPARE_EM` on 10/12/2026; now the
 *  tables' own. */
export const DELIBERATE_BREAK_SPARE_EM = 0.45;

/** A raised call is at most this share of its host's size. Taken from
 *  `layout/superscript.ts#SUPERSCRIPT_MAX_SIZE_RATIO`; now the tables' own. */
export const SUPERSCRIPT_MAX_SIZE_RATIO = 0.8;

/** A raised call rises at most this many em of its host. Taken from `superscript/rules.ts#SUPERSCRIPT_MAX_RISE_EM`;
 *  now the tables' own. */
export const SUPERSCRIPT_MAX_RISE_EM = 0.6;

/** A raised call rises more than this many em of its host. Taken from `superscript/rules.ts#SUPERSCRIPT_MIN_RISE_EM`;
 *  now the tables' own. */
export const SUPERSCRIPT_MIN_RISE_EM = 0.2;

/** A call that ENDS its host line in a cell (« m² », « 4² » alone in a cell) starts at or just after the host's right
 *  edge, not inside it, so it is reseated when it starts within this many em (x the host's size) past that edge
 *  (`./cell-text.ts` passes it to `superscript/reseat.ts#reseatSuperscripts`). The page flow keeps 0: there, a
 *  small raised value of the next column of a tight grid not rebuilt would join the line. Starting value to calibrate:
 *  the population of calls ending their line and that of unrelated raised small items just past a line's end are not
 *  measured yet. Was `layout/superscript.ts#TRAILING_CALL_GAP_EM` (now `superscript/`), used by the cells only; now the tables' own. */
export const TRAILING_CALL_GAP_EM = 0.3;

/** A note NUMBER that ends just before its line's left edge, within this many em, opens its note. Taken from
 *  `superscript/rules.ts#LEADING_CALL_GAP_EM` on 10/12/2026 (the cells read it through the reseating); now the tables'
 *  own. */
export const LEADING_CALL_GAP_EM = 0.2;

/** A lowered run is a subscript at most this share of its host's size, dropped at most this many em. Taken from
 *  `superscript/rules.ts#SUBSCRIPT_MAX_SIZE_RATIO` and `#SUBSCRIPT_MAX_DROP_EM` on 10/12/2026; now the tables' own. */
export const SUBSCRIPT_MAX_SIZE_RATIO = 0.8;
export const SUBSCRIPT_MAX_DROP_EM = 0.2;

/** The cells' reseating of raised and lowered runs, all from the copies above (`superscript/reseat.ts#ReseatRules`). */
export const CELL_RESEAT = {
  superscriptMaxSizeRatio: SUPERSCRIPT_MAX_SIZE_RATIO,
  superscriptMaxRiseEm: SUPERSCRIPT_MAX_RISE_EM,
  leadingCallGapEm: LEADING_CALL_GAP_EM,
  subscriptMaxSizeRatio: SUBSCRIPT_MAX_SIZE_RATIO,
  subscriptMaxDropEm: SUBSCRIPT_MAX_DROP_EM,
  trailingGapEm: TRAILING_CALL_GAP_EM,
  // The cells' trailing reach already holds an ordinal suffix past its number.
  ordinalTouchEm: 0,
  // The note-number families are the page flow's (`superscript/families/`): a cell keeps the general rule.
  noteNumberFamilies: false,
} as const;

/** The cells' reseating of a lone list marker onto its item (`lists/list-marker-reseat.ts#MarkerReseatRules`): copied,
 *  values unchanged, from the page flow's on 11/12/2026 (the seal audit: the page's list rules moved the cells). */
export const CELL_MARKER_RESEAT = { maxBaselineEm: 0.3, maxGapEm: 4 } as const;
