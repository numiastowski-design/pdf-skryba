/** Whether a page carries USABLE text, read on its runs. "No text" and "no usable text" differ: a font embedded as a
 *  subset WITHOUT a `/ToUnicode` CMap (ISO 32000-1 §9.10.2) may give its raw codes as control characters; such a page
 *  has runs, yet its text is unreadable, while its visual rendering is perfect.
 *  The criterion is a DEFINITION, not a threshold: a page without a single printable character has no text. The partial
 *  case — real text MIXED with noise — would require a threshold, and stays open.
 *  Read on the runs since 11/12/2026 (before: on the page's lines, `hasReadableText(linesFromItems(runs))`, which made the
 *  byte reading depend on the line family; grouping into lines moves no character. One case differs: the lines dropped a soft hyphen
 *  inside a line, so a page whose only printable character is such a hyphen among control codes read « no text » and now
 *  reads « text »; that is a page of unreadable codes either way, met on no document). Called by: `./pdf-source.ts`. Imports nothing. */

// eslint-disable-next-line sonarjs/duplicates-in-character-class -- the C0 and C1 control ranges are listed whole on purpose; they overlap \s
const READABLE = /[^\s\u0000-\u001F\u007F-\u009F]/;

/** Whether one run holds a printable character. */
export const hasReadableRuns = (runs: readonly { text: string }[]): boolean =>
  runs.some((run) => READABLE.test(run.text));
