/** The rules the paragraph files share. Copied, value unchanged, from `layout/tolerances.ts#SAME_LINE_PT` (also read as
 *  `extractor/pdf-lines.ts#SAME_LINE_TOLERANCE`) on 10/12/2026 when the paragraphs became a module: now theirs, to be
 *  tuned on paragraphs alone.
 *  Not here: a rule only one paragraph file uses (it stays beside its code, as `PARAGRAPH_BREAK_GAP_RATIO`).
 *  Imports nothing. */

/** Two baselines or left edges within this many PDF points are the same line / the same alignment. */
export const SAME_LINE_PT = 1;
